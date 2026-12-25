import type { Ball, LiveData } from '../feed/types';
import lines from './voice/lines.json';

export type Topic = keyof typeof lines;

export interface Call {
  topic: Topic;
  /** What the second commentator adds, if anything. */
  after: Topic | null;
  /** A call breaks off one of lower rank, and otherwise waits for nobody. */
  rank: 1 | 2 | 3;
}

/** The second commentator speaks up now and then. The ball's number decides, so it needs no memory. */
const AFTER: Partial<Record<Topic, { topic: Topic; every: number }>> = {
  six: { topic: 'afterSix', every: 2 },
  four: { topic: 'afterFour', every: 3 },
  fifty: { topic: 'afterFifty', every: 1 },
};
const WICKETS = ['bowled', 'caught', 'lbw', 'runOut', 'stumped'] as const;
const CLOSE_FINISH = 15;

/**
 * What the commentators react to as a ball is over, or null for the many balls they let pass. `balls`
 * ends with that ball, and the state is the one after it.
 */
export function callOf(balls: Ball[], { state }: Pick<LiveData, 'state'>): Call | null {
  const ball = balls.at(-1)!;
  const topic = topicOf(balls, state);
  if (!topic) return null;
  const isWicket = (WICKETS as readonly string[]).includes(topic);
  const extra = isWicket ? { topic: 'afterWicket' as const, every: 1 } : AFTER[topic];
  const after = extra && ball.seq % extra.every === 0 ? extra.topic : null;
  return { topic, after, rank: topic === 'four' || topic === 'freeHit' ? 1 : topic === 'six' || topic === 'again' ? 2 : 3 };
}

function topicOf(balls: Ball[], state: LiveData['state']): Topic | null {
  const ball = balls.at(-1)!;
  const { wicket, batRuns, striker, bowler, extra } = ball;
  const inn = state.innings[ball.innings - 1]!;
  if (state.result) return inn.target !== null && inn.runs >= inn.target ? 'chased' : inn.target !== null && inn.runs === inn.target - 1 ? 'tie' : 'defended';
  if (inn.closed) return 'inningsEnd';

  // The bowler's own balls, because another one bowls the overs between.
  const own = balls.filter((other) => other.innings === ball.innings && other.bowler === bowler);
  if (wicket && wicket.kind !== 'runOut') {
    const inRow = own.length - 1 - own.findLastIndex((other) => !other.wicket || other.wicket.kind === 'runOut');
    if (inRow >= 3) return 'hatTrick';
    if (inRow === 2) return 'twoInTwo';
  }
  if (wicket) return wicket.kind;

  const runs = inn.batting.find(({ name }) => name === striker)?.runs ?? 0;
  const passed = (mark: number) => runs >= mark && runs - batRuns < mark;
  if (passed(100)) return 'hundred';
  if (passed(50)) return 'fifty';
  if (batRuns >= 4) {
    const before = balls.at(-2);
    if (before && before.innings === ball.innings && before.striker === striker && before.batRuns >= 4) return 'again';
    return batRuns === 6 ? 'six' : 'four';
  }
  if (extra?.kind === 'noBall') return 'freeHit';
  const isLastOver = inn.balls === 114 && extra?.kind !== 'wide';
  return isLastOver && inn.target !== null && inn.target - inn.runs <= CLOSE_FINISH ? 'lastOver' : null;
}
