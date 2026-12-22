import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Ai } from '../ai/gemini.js';
import { isGrounded } from '../ai/grounding.js';
import { matchFacts, type Fact } from '../ask/facts.js';
import { breaksRules } from '../chat/rules.js';
import { formatOvers } from '../cricket/scoring.js';
import { ALL_NAMES } from '../cricket/teams.js';
import type { MatchState } from '../cricket/types.js';
import type { Db } from '../db/client.js';
import { inningsSummaries } from '../db/schema.js';

const TIMEOUT_MS = 20_000;
const HIGHLIGHTS = 3;
const MAX_LENGTH = 200;

const INSTRUCTIONS = `You write a short recap of a cricket innings that has just ended, using only the numbered facts in the input.
- headline: one lively sentence of at most 15 words that sums up the innings, or the match if it is over.
- highlights: exactly 3, each one sentence of at most 25 words, about three different things that decided the innings, such as the best batter, the best bowler and the biggest over.
- For the headline and for each highlight, list in factIds the ids of every fact you used.
- Copy numbers exactly, as digits. Never calculate, estimate or combine them. Give names as they appear.
- Don't invent anything: no shots, crowd, weather, feelings or history.
- Write for fans. Don't mention facts, ids or data.`;

const sentence = z.object({ text: z.string(), factIds: z.array(z.number().int()) });
const output = z.object({ headline: sentence, highlights: z.array(sentence) });

export interface InningsSummary {
  matchId: string;
  loop: number;
  innings: 1 | 2;
  team: string;
  score: string;
  headline: string;
  highlights: string[];
  writtenBy: 'ai' | 'rules';
}

export interface SummaryMessage {
  type: 'summary';
  summary: InningsSummary;
}

export class SummaryService {
  constructor(
    private db: Db,
    private ai: Ai,
    private options: { isWatched: () => boolean; publish: (message: SummaryMessage) => void },
  ) {}

  async latest(matchId: string): Promise<InningsSummary | null> {
    const [row] = await this.db
      .select()
      .from(inningsSummaries)
      .where(eq(inningsSummaries.matchId, matchId))
      .orderBy(desc(inningsSummaries.loop), desc(inningsSummaries.innings))
      .limit(1);
    if (!row) return null;
    const { createdAt, ...summary } = row;
    return summary;
  }

  /** Called once for every innings that ends. `state` is the match just after its last ball. */
  async write(matchId: string, loop: number, innings: 1 | 2, state: MatchState): Promise<InningsSummary> {
    const inn = state.innings[innings - 1]!;
    // Leaves out the innings that hasn't started and earlier matches.
    const ended = { ...state, innings: state.innings.slice(0, innings) };
    const facts = matchFacts(ended, { previous: null, results: [], recentBalls: [] }).filter(
      ({ topic }) => state.result !== null || (topic !== 'result' && topic !== 'chase' && topic !== 'atCrease'),
    );
    const plain = plainSummary(facts, inn.battingTeam);
    const words = this.options.isWatched() ? await this.askAi(facts, plain).catch(() => null) : null;
    const summary: InningsSummary = {
      matchId,
      loop,
      innings,
      team: inn.battingTeam,
      score: `${inn.runs}/${inn.wickets} in ${formatOvers(inn.balls)} overs`,
      ...(words ?? plain),
      writtenBy: words ? 'ai' : 'rules',
    };
    await this.db.insert(inningsSummaries).values(summary).onConflictDoNothing();
    this.options.publish({ type: 'summary', summary });
    return summary;
  }

  /** Any sentence that can't be backed by its facts is replaced with a plain one. */
  private async askAi(facts: Fact[], plain: { headline: string; highlights: string[] }) {
    const request = {
      instructions: INSTRUCTIONS,
      input: { facts: facts.map(({ text }, id) => ({ id, text })) },
      output,
      maxTokens: 600,
      timeoutMs: TIMEOUT_MS,
    };
    const reply = await this.ai
      .ask({ ...request, use: 'bulk' })
      .catch(() => this.ai.ask({ ...request, use: 'spare' }));
    const isUsable = ({ text, factIds }: z.infer<typeof sentence>) => {
      const cited = factIds.flatMap((id) => facts[id]?.text ?? []).join(' ');
      return text.length > 0 && text.length <= MAX_LENGTH && isGrounded(text, cited, ALL_NAMES) && !breaksRules(text);
    };
    const good = reply.highlights.filter(isUsable).map(({ text }) => text.trim());
    if (good.length === 0) return null;
    return {
      headline: isUsable(reply.headline) ? reply.headline.text.trim() : plain.headline,
      highlights: [...good, ...plain.highlights].slice(0, HIGHLIGHTS),
    };
  }
}

/** Always available: the main facts of the innings, as they are. */
function plainSummary(facts: Fact[], team: string) {
  const latest = (topic: Fact['topic']) =>
    facts
      .filter((fact) => fact.topic === topic && !fact.text.includes('both teams'))
      .at(-1)
      ?.text.replace(/^This match: /, '');
  const result = facts.find((fact) => fact.topic === 'result')?.text.replace('This match is over: ', '');
  const highlights = [latest('topScorer'), latest('bestBowler'), latest('bigOver'), latest('sixes'), latest('extras')];
  return {
    headline: result ?? latest('score') ?? `${team} have finished their innings.`,
    highlights: highlights.filter((text) => text !== undefined).slice(0, HIGHLIGHTS),
  };
}
