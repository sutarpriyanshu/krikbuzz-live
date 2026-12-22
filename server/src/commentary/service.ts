import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Ai } from '../ai/gemini.js';
import { isGrounded } from '../ai/grounding.js';
import { breaksRules } from '../chat/rules.js';
import { outcomeOf } from '../cricket/describe.js';
import { momentsOf } from '../cricket/moments.js';
import { ALL_NAMES } from '../cricket/teams.js';
import type { MatchState } from '../cricket/types.js';
import type { Db } from '../db/client.js';
import { balls } from '../db/schema.js';
import type { BallMessage } from '../match/service.js';

/** Between requests. A line reaches fans a few seconds after its ball, and a day stays well inside the free limit. */
const GAP_MS = 6000;
const TIMEOUT_MS = 12_000;
const MAX_GROUP = 6;
const MAX_LENGTH = 160;
const MAX_TRIES = 2;

const INSTRUCTIONS = `You are a lively cricket commentator writing for a live text feed.
The input lists balls that were just bowled, with everything that is known about each one, and your recent lines.
Write one line for every ball, using its id. Each line is one sentence of 6 to 18 words.

Use only what is given for that ball:
- Never mention a number that isn't given for that ball.
- Never mention a player who isn't given for that ball.
- Don't invent speed, swing, spin, crowd noise, weather, fielding efforts, history or feelings.
- If the ball has "moments", work the most important one into the line.
Save the excitement for boundaries, wickets and big moments. Keep quiet balls short and dry.
Vary how lines start, and don't repeat your recent lines. Usually use surnames alone. No emojis or hashtags.`;

const output = z.object({ lines: z.array(z.object({ id: z.number().int(), text: z.string() })) });

export interface CommentaryMessage {
  type: 'commentary';
  matchId: string;
  lines: { seq: number; text: string }[];
}

interface Waiting {
  seq: number;
  matchId: string;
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
 * during a request, or too soon after one, share the next. Nothing is written while nobody watches.
 */
export class CommentaryService {
  private waiting: Waiting[] = [];
  private recentLines: string[] = [];
  private busy = false;
  private lastRequestAt = 0;
  private timer: NodeJS.Timeout | undefined;
  private written = 0;
  private rejected = 0;

  constructor(
    private db: Db,
    private ai: Ai,
    private options: { isWatched: () => boolean; publish: (message: CommentaryMessage) => void },
    private gapMs = GAP_MS,
  ) {}

  get counts() {
    return { written: this.written, rejected: this.rejected };
  }

  add(ball: BallMessage, before: MatchState, after: MatchState) {
    // The newest balls are kept even with nobody watching, ready for the first fan to arrive.
    this.queue([...this.waiting, { ...ball, facts: factsFor(ball, before, after), tries: 0 }]);
    this.schedule();
  }

  close() {
    clearTimeout(this.timer);
  }

  private queue(waiting: Waiting[]) {
    this.waiting = waiting.slice(-MAX_GROUP);
  }

  /** Gives balls that got no usable line one more chance, ahead of newer ones. */
  private retry(group: Waiting[]) {
    const again = group.filter(({ tries }) => tries < MAX_TRIES - 1).map((ball) => ({ ...ball, tries: ball.tries + 1 }));
    this.queue([...again, ...this.waiting]);
  }

  private schedule() {
    if (this.busy || this.waiting.length === 0 || !this.options.isWatched()) return;
    clearTimeout(this.timer);
    const wait = Math.max(0, this.lastRequestAt + this.gapMs - Date.now());
    this.timer = setTimeout(() => void this.write(), wait);
  }

  private async write() {
    const group = this.waiting.splice(0);
    this.busy = true;
    this.lastRequestAt = Date.now();
    try {
      const { lines } = await this.ai.ask({
        instructions: INSTRUCTIONS,
        input: { balls: group.map(({ facts }, id) => ({ id, ...facts })), recentLines: this.recentLines },
        output,
        maxTokens: 100 + 60 * group.length,
        timeoutMs: TIMEOUT_MS,
        use: 'bulk',
      });
      await this.save(group, lines);
    } catch {
      // The feed still shows what happened on every ball, only without the AI's words.
      this.retry(group);
    } finally {
      this.busy = false;
      this.schedule();
    }
  }

  private async save(group: Waiting[], lines: z.infer<typeof output>['lines']) {
    const written: CommentaryMessage['lines'] = [];
    const missing: Waiting[] = [];
    group.forEach((ball, id) => {
      const text = (lines.find((line) => line.id === id)?.text ?? '').replace(/\s+/g, ' ').trim();
      const isUsable =
        text.length > 0 &&
        text.length <= MAX_LENGTH &&
        !breaksRules(text) &&
        isGrounded(text, JSON.stringify(ball.facts), ALL_NAMES);
      if (isUsable) written.push({ seq: ball.seq, text });
      else missing.push(ball);
    });
    this.rejected += missing.length;
    this.retry(missing);
    if (written.length === 0) return;

    const { matchId } = group[0]!;
    const rows = sql.join(written.map(({ seq, text }) => sql`(${seq}::int, ${text}::text)`), sql`, `);
    await this.db
      .update(balls)
      .set({ commentary: sql`line.text` })
      .from(sql`(values ${rows}) as line(seq, text)`)
      .where(and(eq(balls.matchId, matchId), sql`${balls.seq} = line.seq`));
    this.written += written.length;
    this.recentLines = [...this.recentLines, ...written.map(({ text }) => text)].slice(-6);
    this.options.publish({ type: 'commentary', matchId, lines: written });
  }
}
