import type { LeagueSummary, SeriesSummary } from '@leagues/types';
import { RealScores } from '../realCricket/RealScores';
import { FixtureRow, LiveFixture, Panel } from './parts';
import { useLoad } from './useLoad';

/** The clock alone decides when a match is on, so a slow refresh is enough. */
const REFRESH_MS = 60_000;
const NEXT = 4;

interface Overview {
  leagues: LeagueSummary[];
  series: SeriesSummary[];
}

export const useOverview = () => useLoad<Overview>('/api/leagues', REFRESH_MS);

/** Real matches that are on, and the next one of each series and league with a known time, soonest first. */
export function realMatches({ leagues, series }: Overview) {
  // The formats list the same matches as the series.
  const contests = [...series, ...leagues.filter(({ section }) => section !== 'formats')];
  const live = contests.flatMap(({ name, live }) => live.map((fixture) => ({ fixture, contest: name })));
  const next = contests
    .flatMap(({ name, next }) => (next?.hasTime ? [{ ...next, series: name }] : []))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .slice(0, NEXT);
  return { live, next };
}

export function RealMatches({ overview }: { overview: Overview }) {
  const { live, next } = realMatches(overview);
  return (
    <>
      <RealScores />
      {live.map(({ fixture, contest }) => (
        <LiveFixture key={fixture.id} fixture={fixture} contest={contest} />
      ))}
      {next.length > 0 && (
        <Panel title="Next matches">
          <ul className="grid grid-cols-1 divide-y divide-line md:grid-cols-2 md:divide-y-0">
            {next.map((fixture) => (
              <FixtureRow key={fixture.id} fixture={fixture} withContest />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
