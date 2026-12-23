import { BUCKETS, nextOver, POINTS_EXACT, POINTS_NEIGHBOUR } from '@cricket/predictions';
import type { MatchState } from '@cricket/types';
import { useId } from 'react';
import { plural } from '../feed/describe';
import { overName, summarise } from '../predictions/summary';
import { usePredictions } from '../predictions/usePredictions';
import type { Account } from './Account';

interface Props {
  matchId: string;
  loop: number;
  state: MatchState;
  account: Account;
  isOffline: boolean;
}

export function PredictionCard({ matchId, loop, state, account, isOffline }: Props) {
  const { predictions, find, predict, sending, error } = usePredictions(matchId, loop, account);
  const heading = useId();
  const over = nextOver(state);
  const chosen = over && find(over)?.bucket;
  const { points, news, inProgress } = summarise(state, predictions);

  return (
    <section aria-labelledby={heading} className="border-b border-line bg-surface px-4 py-3 md:mt-4 md:rounded-xl md:border-0">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={heading} className="font-semibold">
          {over ? `How many runs in ${overName(over)}?` : 'Last over of the match'}
        </h2>
        {predictions.length > 0 && <p className="shrink-0 text-sm font-medium tabular-nums">{plural(points, 'point')}</p>}
      </div>

      {over ? (
        <div role="group" aria-labelledby={heading} className="mt-2 grid grid-cols-3 gap-2">
          {BUCKETS.map((bucket) => (
            <button
              key={bucket}
              aria-pressed={chosen === bucket}
              disabled={Boolean(chosen) || sending !== null || isOffline}
              onClick={() => predict(over, bucket)}
              className="rounded-lg border border-line py-2 font-score text-2xl font-medium tabular-nums enabled:hover:border-ink disabled:text-muted aria-pressed:border-board aria-pressed:bg-board aria-pressed:text-board-ink"
            >
              {bucket}
              <span className="sr-only"> runs</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-sm">Predictions open again when the next match starts.</p>
      )}

      {/* Results are read out, but not the running total, which changes with every ball. */}
      <p aria-live={inProgress && !error ? 'off' : 'polite'} className="mt-2 min-h-10 text-sm text-muted">
        {isOffline ? (
          'Predictions need a connection.'
        ) : error ? (
          <span className="text-leather">{error}</span>
        ) : (
          (news ?? `${POINTS_EXACT} points for the right range, ${POINTS_NEIGHBOUR} for the one next to it. It locks when the over starts.`)
        )}
      </p>
    </section>
  );
}
