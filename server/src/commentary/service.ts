import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Ai } from '../ai/gemini.js';
import { isGrounded } from '../ai/grounding.js';
import { breaksRules } from '../chat/rules.js';
import { outcomeOf } from '../cricket/describe.js';
import { momentsOf } from '../cricket/moments.js';
import { ALL_NAMES, SIMULATED } from '../cricket/teams.js';
import type { MatchState } from '../cricket/types.js';
import type { Db } from '../db/client.js';
import { balls } from '../db/schema.js';
import type { BallMessage } from '../match/service.js';
import { CommentaryLibrary } from './library.js';

/** Between requests. A line reaches fans a few seconds after its ball, and a day stays well inside the free limit. */
const GAP_MS = 6000;
/** With nobody watching there is no hurry, so more balls share a request. */
const UNWATCHED_GAP_MS = 18_000;
const TIMEOUT_MS = 8000;
const MAX_GROUP = 8;
/** About a minute of balls. A line that comes later than that is old news. */
const MAX_WAITING = 24;
/** A free model that is overloaded often answers a few seconds later. */
const MAX_TRIES = 4;
const MAX_LENGTH = 160;
/** How much of the quick models' small free limit commentary may use while its own models are down. */
const SPARE_GAP_MS = 20_000;
const SPARE_PER_DAY = 250;

const INSTRUCTIONS = `You are a lively cricket commentator writing for a live text feed.
The input lists balls that were just bowled, with everything that is known about each one, and your recent lines.
Write one line for every ball, using its id. Each line is one sentence of 6 to 18 words.

Use only what is given for that ball:
- Never mention a number that isn't given for that ball.
- Never mention a player who isn't given for that ball.
${SIMULATED}
- Don't invent speed, power, timing, swing, spin, crowd noise, weather, fielding efforts, history or feelings.
- If the ball has "moments", work the most important one into the line.
Save the excitement for boundaries, wickets and big moments. Keep quiet balls short and dry.
Vary how lines start, and don't repeat your recent lines. Usually use one name alone: the surname, or the first name of a Sharma, Singh, Yadav, Kumar, Khan, Patel, Pandya or Pathan. No emojis or hashtags.`;

const output = z.object({ lines: z.array(z.object({ id: z.number().int(), text: z.string() })) });

export interface CommentaryMessage {
  type: 'commentary';
  matchId: string;
  lines: { seq: number; text: string }[];
}

interface Waiting {
  ball: BallMessage;
  facts: object;
  tries: number;
}

/** Everything the AI is told about a ball. Fields with nothing to say are left out. */
function factsFor(ball: BallMessage, before: MatchState, after: MatchState): object {
  const { length, shot, area } = ball.detail ?? {};
  const moments = momentsOf(before, after, ball);
  return {
    bowler: ball.bowler,
    batter: ball.striker,
    result: outcomeOf(ball),
    ...(length && { bowled: length }),
    ...(shot && { shot }),
    ...(area && { where: area }),
    ...(ball.freeHit && { freeHit: true }),
    ...(moments.length > 0 && { moments }),
  };
}

/**
 * Writes commentary after each ball has gone out, so the feed never waits for it. Balls that arrive
 * during a request, or too soon after one, share the next. With nobody watching, balls
 * of a familiar kind take a line from the library at once, so only the others use up the free limit.
 * A ball that gets no usable line takes one from the library, or waits for another try.
 */
export class CommentaryService {
  private waiting: Waiting[] = [];
  private recentLines: string[] = [];
  private busy = false;
  private lastRequestAt = 0;
  private timer: NodeJS.Timeout | undefined;
  private written = 0;
  private rejected = 0;
  private reused = 0;
  private spareUses: number[] = [];
  private library: CommentaryLibrary;

  constructor(
    private db: Db,
    private ai: Ai,
    private options: {
      isWatched: () => boolean;
      publish: (message: CommentaryMessage) => void;
      onError: (error: unknown) => void;
    },
    private gapMs = GAP_MS,
    private unwatchedGapMs = UNWATCHED_GAP_MS,
  ) {
    this.library = new CommentaryLibrary(db);
  }

  get counts() {
    return { written: this.written, reused: this.reused, rejected: this.rejected };
  }

  add(ball: BallMessage, before: MatchState, after: MatchState) {
    this.waiting = [...this.waiting, { ball, facts: factsFor(ball, before, after), tries: 0 }].slice(-MAX_WAITING);
    this.schedule();
  }

  /** For the league matches: a line the AI wrote for a ball of the same kind, so they cost nothing from the free limit. */
  reuse(ball: BallMessage) {
    this.library
      .find(ball)
      .then((text) => (text ? this.store(ball.matchId, [{ seq: ball.seq, text }]) : undefined))
      .catch(this.options.onError);
  }

  close() {
    clearTimeout(this.timer);
  }

  private schedule() {
    if (this.busy || this.waiting.length === 0) return;
    clearTimeout(this.timer);
    const wait = Math.max(0, this.lastRequestAt + (this.options.isWatched() ? this.gapMs : this.unwatchedGapMs) - Date.now());
    this.timer = setTimeout(() => void this.write(), wait);
  }

  private async write() {
    // Newest first, because those are the balls that fans are looking at.
    const group = this.waiting.splice(-MAX_GROUP);
    this.busy = true;
    this.lastRequestAt = Date.now();
    try {
      const familiar = this.options.isWatched() ? [] : await this.findFamiliar(group);
      if (familiar.length > 0) await this.save(familiar, familiar.map(() => null));
      const others = group.filter((ball) => !familiar.includes(ball));
      if (others.length > 0) await this.save(others, await this.askAi(others));
    } catch (error) {
      this.options.onError(error);
    } finally {
      this.busy = false;
      this.schedule();
    }
  }

  /** Balls the library has a line for. A ball with a big moment deserves its own. */
  private async findFamiliar(group: Waiting[]): Promise<Waiting[]> {
    const hasLine = await Promise.all(group.map(async ({ ball, facts }) => !('moments' in facts) && (await this.library.find(ball)) !== null));
    return group.filter((_, i) => hasLine[i]);
  }

  /** One line for each ball, or nothing where the AI gave none that can be used. */
  private async askAi(group: Waiting[]): Promise<(string | null)[]> {
    const ask = (use: 'bulk' | 'spare') =>
      this.ai.ask({
        instructions: INSTRUCTIONS,
        input: { balls: group.map(({ facts }, id) => ({ id, ...facts })), recentLines: this.recentLines },
        output,
        maxTokens: 100 + 60 * group.length,
        timeoutMs: TIMEOUT_MS,
        use,
      });
    try {
      const { lines } = await ask('bulk').catch((error) => {
        if (!this.options.isWatched() || !this.maySpare()) throw error;
        return ask('spare');
      });
      return group.map(({ facts }, id) => {
        const text = (lines.find((line) => line.id === id)?.text ?? '').replace(/\s+/g, ' ').trim();
        const isUsable =
          text.length > 0 && text.length <= MAX_LENGTH && !breaksRules(text) && isGrounded(text, JSON.stringify(facts), ALL_NAMES);
        if (!isUsable) this.rejected += 1;
        return isUsable ? text : null;
      });
    } catch {
      return group.map(() => null);
    }
  }

  private maySpare(): boolean {
    const now = Date.now();
    this.spareUses = this.spareUses.filter((at) => now - at < 86_400_000);
    if (this.spareUses.length >= SPARE_PER_DAY || now - (this.spareUses.at(-1) ?? 0) < SPARE_GAP_MS) return false;
    this.spareUses.push(now);
    return true;
  }

  private async save(group: Waiting[], texts: (string | null)[]) {
    const lines: CommentaryMessage['lines'] = [];
    const again: Waiting[] = [];
    for (const [i, { ball, facts, tries }] of group.entries()) {
      const fresh = texts[i];
      if (fresh) {
        this.written += 1;
        this.recentLines = [...this.recentLines, fresh].slice(-6);
        if (!('moments' in facts)) await this.library.keep(ball, fresh);
      }
      const text = fresh ?? (await this.library.find(ball));
      if (!text) {
        if (tries + 1 < MAX_TRIES) again.push({ ball, facts, tries: tries + 1 });
        continue;
      }
      if (!fresh) this.reused += 1;
      lines.push({ seq: ball.seq, text });
    }
    this.waiting = [...again, ...this.waiting].sort((a, b) => a.ball.seq - b.ball.seq).slice(-MAX_WAITING);
    if (lines.length === 0) return;

    await this.store(group[0]!.ball.matchId, lines);
  }

  private async store(matchId: string, lines: CommentaryMessage['lines']) {
    const rows = sql.join(lines.map(({ seq, text }) => sql`(${seq}::int, ${text}::text)`), sql`, `);
    await this.db
      .update(balls)
      .set({ commentary: sql`line.text` })
      .from(sql`(values ${rows}) as line(seq, text)`)
      .where(and(eq(balls.matchId, matchId), sql`${balls.seq} = line.seq`));
    this.options.publish({ type: 'commentary', matchId, lines });
  }
}
