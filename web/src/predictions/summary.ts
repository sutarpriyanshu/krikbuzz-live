import { finishedOverRuns, hasStarted, pointsFor, type Bucket, type OverRef } from '@cricket/predictions';
import type { MatchState } from '@cricket/types';
import { plural } from '../feed/describe';

export interface Prediction extends OverRef {
  loop: number;
  bucket: Bucket;
}

export const isSameOver = (a: OverRef, b: OverRef) => a.innings === b.innings && a.over === b.over;

/** How a range is written in a sentence. */
export const bucketText = (bucket: Bucket) => (bucket === '11+' ? '11 or more' : bucket.replace('-', ' to '));

/** Overs count from 0 in the data and from 1 on screen. */
export const overName = ({ over }: OverRef) => `over ${over + 1}`;

/** The fan's points and the news about their latest predicted over for this match, worked out from the balls already on screen. */
export function summarise(state: MatchState, predictions: Prediction[]): { points: number; news: string | null; inProgress: boolean } {
  let points = 0;
  let news: string | null = null;
  let inProgress = false;
  for (const prediction of predictions) {
    if (!hasStarted(state, prediction)) continue;
    const runs = finishedOverRuns(state, prediction);
    const name = overName(prediction);
    const guess = bucketText(prediction.bucket);
    inProgress = false;
    if (runs !== null) {
      const earned = pointsFor(prediction.bucket, runs);
      points += earned;
      news = `${capital(name)} went for ${plural(runs, 'run')}. You said ${guess}: ${earned ? `+${earned} points` : 'no points'}.`;
      continue;
    }
    const soFar = state.innings[prediction.innings - 1]?.overRuns[prediction.over];
    // An innings can end before a predicted over is bowled.
    if (soFar === undefined) {
      news = `${capital(name)} was never bowled, so your prediction doesn't count.`;
    } else {
      news = `${capital(name)} is on ${plural(soFar, 'run')}. You said ${guess}.`;
      inProgress = true;
    }
  }
  return { points, news, inProgress };
}

const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
