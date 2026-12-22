import { currentInnings } from './scoring.js';
import { OVERS, type MatchState } from './types.js';

/** Ranges of runs a fan can pick for an over, lowest first. */
export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const POINTS_EXACT = 10;
export const POINTS_NEIGHBOUR = 3;

/** `over` counts from 0, as it does on a ball. */
export interface OverRef {
  innings: 1 | 2;
  over: number;
}

export const bucketFor = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

/** 10 for the right range, 3 for a range next to it, otherwise nothing. */
export function pointsFor(guess: Bucket, runs: number): number {
  const distance = Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(bucketFor(runs)));
  if (distance === 0) return POINTS_EXACT;
  return distance === 1 ? POINTS_NEIGHBOUR : 0;
}

/** An over starts with its first delivery, even a wide. From then on, nobody can predict it. */
export function hasStarted(state: MatchState, { innings, over }: OverRef): boolean {
  const current = currentInnings(state);
  return innings < current.number || (innings === current.number && over < current.overRuns.length);
}

/** Runs in an over that has ended, or null. An innings can end partway through its last over. */
export function finishedOverRuns(state: MatchState, { innings, over }: OverRef): number | null {
  const inn = state.innings[innings - 1];
  const runs = inn?.overRuns[over];
  if (!inn || runs === undefined) return null;
  const isInProgress = over === inn.overRuns.length - 1 && inn.bowler !== null && !inn.closed;
  return isInProgress ? null : runs;
}

/** The next over to predict, or null during the last over of the match and once it is over. */
export function nextOver(state: MatchState): OverRef | null {
  if (state.result) return null;
  const { number, overRuns } = currentInnings(state);
  if (overRuns.length < OVERS) return { innings: number, over: overRuns.length };
  return number === 1 ? { innings: 2, over: 0 } : null;
}
