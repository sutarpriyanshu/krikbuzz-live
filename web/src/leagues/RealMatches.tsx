import type { Fixture, LeagueSummary, SeriesSummary } from '@leagues/types';
import type { RealMatch } from '@realCricket/types';
import { realLink } from '../app/route';
import { RealScores } from '../realCricket/RealScores';
import { inBattingOrder, liveOnes, useRealScores } from '../realCricket/scores';
import { fixtureDay, timeOf } from './format';
import { FixtureRow, LiveFixture, MoreLink, Panel, SeriesRow } from './parts';
import { useLoad } from './useLoad';

/** The clock alone decides when a match is on, so a slow refresh is enough. */
const REFRESH_MS = 60_000;
const NEXT = 4;
const SERIES = 6;

interface Overview {
  leagues: LeagueSummary[];
  series: SeriesSummary[];
}

export const useOverview = () => useLoad<Overview>('/api/leagues', REFRESH_MS);

const sidesOf = ({ teams, stage }: Fixture) => teams?.join(' v ') ?? stage;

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
        <Panel title="Next real matches">
          <ul className="grid divide-y divide-line md:grid-cols-2 md:divide-y-0">
            {next.map((fixture) => (
              <FixtureRow key={fixture.id} fixture={fixture} withContest />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

/** Under the simulated match: what is on in real cricket, and the current series. */
export function RealCricket() {
  const { data } = useOverview();
  if (!data) return null;
  const current = data.series.filter(({ live, next }) => live.length > 0 || next).slice(0, SERIES);
  return (
    <section aria-label="Real cricket" className="mx-auto max-w-7xl space-y-4 px-3 pb-10 md:space-y-6 md:px-8">
      <h2 className="px-1 pt-2 font-display text-4xl md:px-0">Real cricket</h2>
      <RealMatches overview={data} />
      {current.length > 0 && (
        <Panel title="Series on now and next">
          <ul className="grid divide-y divide-line md:grid-cols-2 md:divide-y-0 lg:grid-cols-3">
            {current.map((item) => (
              <SeriesRow key={`${item.name} ${item.season}`} series={item} />
            ))}
          </ul>
          <MoreLink href="#/leagues">All cricket: leagues, series and scorecards</MoreLink>
        </Panel>
      )}
    </section>
  );
}

/** One line under the switcher, so nobody has to scroll to learn that a real match is on. */
export function RealMatchBar() {
  const { data, error } = useOverview();
  const scored = liveOnes(useRealScores().data);
  // Holds its place while loading, so the score below doesn't jump.
  if (!data) return error ? null : <div className="min-h-15 bg-surface md:min-h-11" />;
  if (scored[0]) return <ScoredBar match={scored[0]} others={scored.length - 1} />;
  const { live, next } = realMatches(data);
  const fixture = live[0]?.fixture ?? next[0];
  if (!fixture) return null;
  const isLive = fixture.phase === 'live';
  const watch = isLive && live.length === 1 ? fixture.watch : null;
  return (
    <p className="bg-surface">
      <a
        href={watch?.url ?? '#/leagues'}
        {...(watch && { target: '_blank', rel: 'noreferrer' })}
        className="mx-auto flex min-h-15 max-w-7xl items-center gap-2.5 px-4 py-1.5 leading-snug -outline-offset-3! hover:bg-raised md:min-h-11 md:px-8"
      >
        {/* Two short lines on a phone and one on a laptop, whatever the teams are called. */}
        <span className="min-w-0 flex-1 md:flex md:items-center md:gap-2.5">
          <span className="flex items-center gap-2 text-sm md:text-base">
            <span className={`px-1.5 text-sm font-bold ${isLive ? 'bg-accent text-on-accent' : 'bg-raised'}`}>{isLive ? 'Real match on now' : 'Next real match'}</span>
            {!isLive && <span className="text-muted">{`${fixtureDay(fixture)}, ${timeOf(fixture.startsAt)}`}</span>}
            {live.length > 1 && <span className="text-muted">{`and ${live.length - 1} more`}</span>}
          </span>
          <span className="block truncate font-semibold">{sidesOf(fixture)}</span>
        </span>
        {watch && (
          <span className="shrink-0 font-bold underline underline-offset-4">
            Watch<span className="sr-only"> on {watch.name} (opens another site)</span>
          </span>
        )}
      </a>
    </p>
  );
}

function ScoredBar({ match, others }: { match: RealMatch; others: number }) {
  return (
    <p className="bg-surface">
      <a href={realLink(match.id)} className="mx-auto flex min-h-15 max-w-7xl items-center gap-2.5 px-4 py-1.5 leading-snug -outline-offset-3! hover:bg-raised md:min-h-11 md:px-8">
        <span className="min-w-0 flex-1 md:flex md:items-center md:gap-2.5">
          <span className="flex items-center gap-2 text-sm md:text-base">
            <span className="bg-accent px-1.5 text-sm font-bold text-on-accent">Real match on now</span>
            {others > 0 && <span className="text-muted">{`and ${others} more`}</span>}
          </span>
          <span className="block truncate font-semibold tabular-nums">
            {inBattingOrder(match)
              .map(({ short, score }) => [short, score].filter(Boolean).join(' '))
              .join(' v ')}
          </span>
        </span>
        <span className="shrink-0 font-bold underline underline-offset-4">Scorecard</span>
      </a>
    </p>
  );
}
