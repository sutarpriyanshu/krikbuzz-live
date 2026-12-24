import { BUCKETS, nextOver, POINTS_EXACT, POINTS_NEIGHBOUR } from '@cricket/predictions';
import type { MatchState } from '@cricket/types';
import { useId } from 'react';
import { superLeagueLink } from '../app/route';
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
  /** The match won't start again. */
  isOnce: boolean;
}

export function PredictionCard({ matchId, loop, state, account, isOffline, isOnce }: Props) {
  const { predictions, find, predict, sending, error } = usePredictions(matchId, loop, account);
  const heading = useId();
  const over = nextOver(state);
  const chosen = over && find(over)?.bucket;
  const { points, news, inProgress } = summarise(state, predictions);

  if (isOnce && state.result) {
    return (
      <section aria-labelledby={heading} className="card p-4 md:p-5">
        <h2 id={heading} className="title">
          This match is over
        </h2>
        <p className="mt-1">{predictions.length > 0 ? `You made ${plural(points, 'point')} from ${plural(predictions.length, 'prediction')}.` : 'Pick another match to predict its next over.'}</p>
        <a href={superLeagueLink} className="button mt-4">
          Points table and next matches
        </a>
      </section>
    );
  }

  return (
    <section aria-labelledby={heading} className="card p-4 md:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={heading} className="title">
          {over ? `How many runs in ${overName(over)}?` : 'Last over of the match'}
        </h2>
        {predictions.length > 0 && <p className="shrink-0 text-sm font-medium tabular-nums">{plural(points, 'point')}</p>}
      </div>

      {over ? (
        <div role="group" aria-labelledby={heading} className="mt-3 grid grid-cols-3 gap-2">
          {BUCKETS.map((bucket) => (
            <button
              key={bucket}
              aria-pressed={chosen === bucket}
              disabled={Boolean(chosen) || sending !== null || isOffline}
              onClick={() => predict(over, bucket)}
              className="min-h-14 rounded-lg bg-raised font-display text-2xl tabular-nums enabled:hover:brightness-125 disabled:text-muted aria-pressed:bg-accent aria-pressed:text-on-accent!"
            >
              {bucket}
              <span className="sr-only"> runs</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-sm">{isOnce ? 'Predictions for this match are closed.' : 'Predictions open again when the next match starts.'}</p>
      )}

      {/* Results are read out, but not the running total, which changes with every ball. */}
      <p aria-live={inProgress && !error ? 'off' : 'polite'} className="mt-2 min-h-10 text-sm text-muted">
        {isOffline ? (
          'Predictions need a connection.'
        ) : error ? (
          <span className="text-danger">{error}</span>
        ) : (
          (news ?? `${POINTS_EXACT} points for the right range, ${POINTS_NEIGHBOUR} for the one next to it. It locks when the over starts.`)
        )}
      </p>
    </section>
  );
}
