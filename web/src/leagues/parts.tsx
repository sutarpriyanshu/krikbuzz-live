import type { Fixture, Format, ResultSummary, SeriesSummary } from '@leagues/types';
import { useEffect, useRef, type ReactNode } from 'react';
import { leagueLink, matchLink } from '../app/route';
import { plural } from '../feed/describe';
import { dateOf, fixtureDay, fixtureTime, timeOf } from './format';
import type { Loaded } from './useLoad';

/** The band at the top of every league page. */
export function PageHead({ back, title, aside, children }: { back?: { href: string; label: string }; title: string; aside?: ReactNode; children?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} | Krikbuzz Live`;
    // Tells screen readers that a new page is open, without scrolling.
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <div className="on-team rays bg-team text-ink">
      <div className="mx-auto max-w-5xl px-4 pt-4 pb-6 md:px-8 md:pt-8 md:pb-9">
        {back && (
          <a href={back.href} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            {back.label}
          </a>
        )}
        <div className={aside ? 'flex flex-col gap-6 pt-2 sm:flex-row md:gap-10' : ''}>
          {aside}
          <div className="min-w-0 flex-1">
            <h2
              ref={heading}
              tabIndex={-1}
              className="font-display text-4xl leading-tight text-balance uppercase outline-none! [text-shadow:3px_3px_0_var(--team-deep)] md:text-6xl md:leading-tight"
            >
              {title}
            </h2>
            {children}
          </div>
        </div>
      </div>
      <div className="stripes" />
    </div>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-3 pt-5 pb-10 md:px-8 md:pt-8">
      {children}
      <p className="px-1 text-sm text-muted md:px-0">
        Results and figures contain information from{' '}
        <a href="https://cricsheet.org" target="_blank" rel="noreferrer" className="underline underline-offset-4">
          Cricsheet
        </a>
        , made available under the{' '}
        <a href="https://opendatacommons.org/licenses/by/1-0/" target="_blank" rel="noreferrer" className="underline underline-offset-4">
          ODC Attribution License
        </a>
        . They arrive a day or two after a match. Schedules can change, and streaming services are the ones for India. Photos are from{' '}
        <a href="https://commons.wikimedia.org" target="_blank" rel="noreferrer" className="underline underline-offset-4">
          Wikimedia Commons
        </a>
        , and each player's page names the photographer.
      </p>
    </div>
  );
}

export function Panel({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} tabIndex={id ? -1 : undefined} aria-label={title} className="card scroll-mt-3 outline-none!">
      <h3 className="title-striped px-4 pt-4 pb-2">{title}</h3>
      {children}
    </section>
  );
}

/** Shown while a page has no data: either still loading, or failed with a way to try again. */
export function Waiting({ of, loaded }: { of: string; loaded: Loaded<unknown> }) {
  if (loaded.error) {
    return (
      <div role="alert" className="px-4 py-16 text-center">
        <h2 className="text-lg font-semibold">{of} didn't load</h2>
        <p className="mt-1 text-muted">{loaded.error}</p>
        <button onClick={loaded.retry} className="button mt-4">
          Try again
        </button>
      </div>
    );
  }
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <div className="h-44 animate-pulse bg-team" />
      <div className="mx-auto max-w-5xl space-y-3 px-3 py-6 md:px-8">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-lg bg-surface" />
        ))}
      </div>
    </div>
  );
}

const sidesOf = ({ teams, stage }: Fixture) => (teams ? teams.join(' v ') : (stage ?? 'Teams to be decided'));

/** A match that is on now. Krikbuzz doesn't follow it, so the whole card opens the service that shows it. */
export function LiveFixture({ fixture, contest }: { fixture: Fixture; contest: string | null }) {
  const { watch } = fixture;
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
          <span className="rounded bg-white px-1.5 text-wicket">On now</span>
          {[contest, fixture.teams && fixture.stage, fixture.venue].filter(Boolean).join(', ')}
        </span>
        <span className="mt-1 block font-display text-2xl leading-tight md:text-3xl md:leading-tight">{sidesOf(fixture)}</span>
        <span className="mt-1 block text-sm">{fixture.day && `Day ${fixture.day}. `}Started {timeOf(fixture.startsAt)}, by the schedule</span>
      </span>
      {watch && (
        <span className="flex min-h-12 shrink-0 items-center justify-center rounded-lg bg-white px-5 font-semibold text-[#141518]">
          Watch live on {watch.name}
        </span>
      )}
    </>
  );
  const look = 'flex flex-col gap-4 rounded-xl border-2 border-edge bg-wicket p-4 text-white shadow-[4px_4px_0_var(--edge)] md:flex-row md:items-center md:p-6';
  if (!watch) return <div className={look}>{content}</div>;
  return (
    <a href={watch.url} target="_blank" rel="noreferrer" className={`${look} hover:brightness-110`}>
      {content}
      <span className="sr-only"> (opens another site)</span>
    </a>
  );
}

/** `withContest` names the series, for lists that mix several. */
export function FixtureRow({ fixture, withContest }: { fixture: Fixture; withContest?: boolean }) {
  const { teams, stage, venue, phase, day, series } = fixture;
  return (
    <li className="flex gap-4 px-4 py-3">
      <p className="w-20 shrink-0 font-score text-lg leading-snug font-semibold">
        {fixtureDay(fixture)}
        <span className="block text-base leading-tight font-medium text-muted">{fixtureTime(fixture)}</span>
      </p>
      <p className="min-w-0 flex-1 font-semibold">
        {sidesOf(fixture)}
        <span className="block text-sm font-normal text-muted">
          {[teams ? stage : 'Teams to be decided', phase === 'upcoming' && day && day > 1 && `day ${day}`, venue].filter(Boolean).join(', ')}
        </span>
        {withContest && series && <span className="block text-sm font-normal text-muted">{series}</span>}
        {phase === 'awaited' && <span className="block text-sm font-normal text-muted">Finished. The scorecard arrives in a day or two.</span>}
      </p>
    </li>
  );
}

const INTERNATIONAL: Format[] = ['Test', 'ODI', 'T20I'];
export const isInternational = (format: Format) => INTERNATIONAL.includes(format);

/** `withContest` names the league or series, for lists that mix several. */
export function ResultRow({ match, withContest }: { match: ResultSummary; withContest?: boolean }) {
  const { playedOn, contest, season, format, stage, venue, teams, result } = match;
  return (
    <li>
      <a href={matchLink(match.id)} className="block px-4 py-3 -outline-offset-3! hover:bg-page">
        <span className="block text-sm text-muted">
          {[isInternational(format) && format, dateOf(playedOn), withContest && `${contest} ${season}`, stage, venue].filter(Boolean).join(', ')}
        </span>
        {teams.map(({ team, score }) => (
          <span key={team} className="flex justify-between gap-3 font-score text-xl leading-snug font-semibold">
            <span className="min-w-0 truncate">{team}</span>
            <span className="shrink-0 tabular-nums">{score ?? ''}</span>
          </span>
        ))}
        <span className="mt-0.5 block text-sm">{result}</span>
      </a>
    </li>
  );
}

export function Choice({ label, value, options, all, onChoose }: { label: string; value: string; options: string[]; all?: [value: string, name: string]; onChoose: (value: string) => void }) {
  return (
    <label className="min-w-0 text-sm font-medium">
      {label}
      <select
        value={value}
        onChange={(event) => onChoose(event.target.value)}
        className="mt-1 block min-h-11 max-w-full rounded-lg bg-white px-3 text-base font-semibold text-[#141518]"
      >
        {all && <option value={all[0]}>{all[1]}</option>}
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

/** Why sums can differ from the ones on television. */
export const MISSING_NOTE =
  "Cricsheet leaves out all men's matches of Afghanistan, and some older matches are missing. So men's international figures can be lower than the official ones.";

export function SeriesRow({ series }: { series: SeriesSummary }) {
  const { name, season, formats, live, next, last, matches } = series;
  return (
    <li>
      <a href={leagueLink('series', { series: name, season })} className="block h-full px-4 py-3 -outline-offset-3! hover:bg-page">
        {live.length > 0 && <span className="mr-2 rounded bg-wicket px-1.5 text-sm font-semibold text-white">On now</span>}
        <span className="font-semibold">
          {name} {season}
        </span>
        <span className="block text-sm text-muted">
          {[formats.map((format) => `${format}s`).join(', '), matches > 0 && plural(matches, 'scorecard')].filter(Boolean).join(' · ')}
        </span>
        <span className="block text-sm text-muted">
          {next ? `Next: ${next.stage}, ${fixtureDay(next)}${next.hasTime ? `, ${timeOf(next.startsAt)}` : ''}` : last && `Last match on ${dateOf(last)}`}
        </span>
      </a>
    </li>
  );
}
