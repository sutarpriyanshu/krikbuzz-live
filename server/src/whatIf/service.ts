import { z } from 'zod';
import type { Ai } from '../ai/gemini.js';
import { isGrounded } from '../ai/grounding.js';
import { breaksRules } from '../chat/rules.js';
import { outcomeOf, plural } from '../cricket/describe.js';
import { chanceForBattingFirst, percent, projectedTotal, situationOf } from '../cricket/forecast.js';
import { applyDelivery, formatOvers } from '../cricket/scoring.js';
import { ALL_NAMES, SIMULATED } from '../cricket/teams.js';
import { BALLS_PER_OVER, OVERS, type Delivery, type MatchState } from '../cricket/types.js';
import { changed, optionsFor, type WhatIf } from '../cricket/whatIf.js';
import { ApiError } from '../errors.js';
import type { MatchService } from '../match/service.js';

const TIMEOUT_MS = 9000;
const MAX_LENGTH = 260;
const KEPT = 500;
/** The fast models have a small free limit, which fan questions and the chat checks need too. */
const QUICK_PER_DAY = 150;
const DAY_MS = 86_400_000;

const INSTRUCTIONS = `You tell cricket fans how one ball could have changed a match, using only the facts in the input.
- Write one or two lively sentences, at most 40 words in all: what the other result would have done, and why it matters at that stage.
- Copy numbers exactly, as digits. Never calculate, estimate, round or combine them. Give names as they appear.
- The result in "instead" never happened, so write about it as something that would have been.
${SIMULATED}
- Don't invent anything: no shots, crowd, feelings, history or later balls.`;

const output = z.object({ text: z.string() });

/** The match straight after one version of a ball. Percentages are for the side that was batting. */
export interface Version {
  /** What happened on the ball. */
  outcome: string;
  score: string;
  chance: number;
  /** The likely first innings total, or null during a chase. */
  projected: number | null;
}

export interface WhatIfAnswer {
  team: string;
  opponent: string;
  over: string;
  actual: Version;
  instead: Version;
  explanation: string;
  writtenBy: 'ai' | 'rules';
}

export class WhatIfService {
  readonly counts = { byAi: 0, byRules: 0, rejected: 0 };
  private quick = { used: 0, since: Date.now() };
  /** Many fans ask about the same wicket, and the answer never changes. */
  private known = new Map<string, Promise<WhatIfAnswer>>();

  constructor(
    private matches: MatchService,
    private ai: Ai,
  ) {}

  ask(matchId: string, seq: number, event: WhatIf): Promise<WhatIfAnswer> {
    const key = `${matchId}:${seq}:${event}`;
    const known = this.known.get(key);
    if (known) return known;
    const answer = this.answer(matchId, seq, event);
    this.known.set(key, answer);
    if (this.known.size > KEPT) this.known.delete(this.known.keys().next().value!);
    const forget = () => this.known.delete(key);
    // Without AI the answer still holds, but the next fan may get a better one.
    answer.then(({ writtenBy }) => writtenBy === 'rules' && forget(), forget);
    return answer;
  }

  private async answer(matchId: string, seq: number, event: WhatIf): Promise<WhatIfAnswer> {
    const { ball, before } = await this.matches.momentBefore(matchId, seq);
    if (!optionsFor(ball).includes(event)) throw new ApiError(400, 'not_an_option', "That ball can't be changed to this result.");
    const inn = before.innings[ball.innings - 1]!;
    const other = changed(ball, event);
    const result = {
      team: inn.battingTeam,
      opponent: inn.bowlingTeam,
      over: `${ball.over}.${ball.ball}`,
      actual: versionOf(before, ball),
      instead: versionOf(before, other),
    };
    // With nothing to explain, the plain sentence says it all.
    const text = change(result) === 0 ? null : await this.askAi(factsOf(before, ball, result)).catch(() => null);
    this.counts[text ? 'byAi' : 'byRules'] += 1;
    return { ...result, explanation: text ?? plainText(result), writtenBy: text ? 'ai' : 'rules' };
  }

  private async askAi(facts: object): Promise<string | null> {
    const request = { instructions: INSTRUCTIONS, input: facts, output, maxTokens: 160, timeoutMs: TIMEOUT_MS };
    const { text } = await (this.mayUseQuick()
      ? this.ai.ask({ ...request, use: 'quick' }).catch(() => this.ai.ask({ ...request, use: 'bulk' }))
      : this.ai.ask({ ...request, use: 'bulk' }));
    const words = text.trim();
    const isUsable = words.length > 0 && words.length <= MAX_LENGTH && isGrounded(words, JSON.stringify(facts), ALL_NAMES) && !breaksRules(words);
    if (!isUsable) this.counts.rejected += 1;
    return isUsable ? words : null;
  }

  private mayUseQuick(): boolean {
    if (Date.now() - this.quick.since > DAY_MS) this.quick = { used: 0, since: Date.now() };
    return this.quick.used++ < QUICK_PER_DAY;
  }
}

function versionOf(before: MatchState, ball: Delivery): Version {
  const after = applyDelivery(before, ball);
  const inn = after.innings[ball.innings - 1]!;
  const situation = situationOf(after);
  const chance = chanceForBattingFirst(situation);
  return {
    outcome: outcomeOf(ball),
    score: `${inn.runs}/${inn.wickets} (${formatOvers(inn.balls)})`,
    chance: percent(ball.innings === 1 ? chance : 1 - chance),
    projected: projectedTotal(situation),
  };
}

type Result = Omit<WhatIfAnswer, 'explanation' | 'writtenBy'>;

const change = ({ actual, instead }: Result) => instead.chance - actual.chance;

function factsOf(before: MatchState, ball: Delivery, result: Result) {
  const { team, opponent, over, actual, instead } = result;
  const inn = before.innings[ball.innings - 1]!;
  const batter = inn.batting.find((b) => b.name === ball.striker)!;
  const difference = change(result);
  const ballsLeft = OVERS * BALLS_PER_OVER - inn.balls;
  return {
    beforeTheBall: [
      `${team} were ${inn.runs}/${inn.wickets} against ${opponent}, with ${plural(ballsLeft, 'ball')} left in the innings`,
      ...(inn.target === null ? ['It was the first innings'] : [`${team} needed ${inn.target - inn.runs} to win from ${plural(ballsLeft, 'ball')}`]),
      `${ball.striker} had ${batter.runs} from ${plural(batter.balls, 'ball')}`,
      `${ball.bowler} was bowling`,
    ],
    whatHappened: `Ball ${over}: ${actual.outcome}. ${team}'s win chance was ${actual.chance}% after it`,
    instead: `Ball ${over}: ${instead.outcome}. ${team}'s win chance would have been ${instead.chance}%`,
    effect:
      difference === 0
        ? `No real change to ${team}'s win chance`
        : `${team}'s win chance would have been ${Math.abs(difference)} points ${difference > 0 ? 'higher' : 'lower'}`,
  };
}

/** Always available, and always right. */
function plainText(result: Result): string {
  const { team, actual, instead } = result;
  const difference = change(result);
  if (difference === 0) return `It would hardly have mattered: ${team} would still be at ${instead.chance}%.`;
  return `${team} would have been at ${instead.chance}% instead of ${actual.chance}%, ${plural(Math.abs(difference), 'point')} ${difference > 0 ? 'better' : 'worse'} off.`;
}
