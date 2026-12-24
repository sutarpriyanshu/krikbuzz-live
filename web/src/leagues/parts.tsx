import type { Fixture, Format, ResultSummary, SeriesSummary } from '@leagues/types';
import { useEffect, useRef, type ReactNode } from 'react';
import { leagueLink, matchLink } from '../app/route';
import { plural } from '../feed/describe';
import { dateOf, fixtureDay, fixtureTime, timeOf } from './format';
import type { Loaded } from './useLoad';

const BODY = 'mx-auto max-w-7xl space-y-4 px-3 pt-4 pb-10 md:space-y-6 md:px-8 md:pt-6';

/** The band at the top of every league page. */
export function PageHead({ back, title, aside, children }: { back?: { href: string; label: string }; title: string; aside?: ReactNode; children?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} | Krikbuzz Live`;
    // Tells screen readers that a new page is open, without scrolling.
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <div className="band">
      <div className="mx-auto max-w-7xl px-4 pt-3 pb-5 md:px-8 md:pt-5 md:pb-8">
        {back && (
          <a href={back.href} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            {back.label}
          </a>
        )}
        <div className={aside ? 'flex flex-col gap-5 pt-2 sm:flex-row md:gap-10' : ''}>
          {aside}
          <div className="min-w-0 flex-1">
            <h2 ref={heading} tabIndex={-1} className="font-display text-5xl leading-none text-balance outline-none! md:text-7xl md:leading-none">
              {title}
            </h2>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/** `note` takes the place of the credits for real matches. */
export function PageBody({ note, children }: { note?: string; children: ReactNode }) {
  if (note) {
    return (
      <div className={BODY}>
        {children}
        <p className="px-1 text-sm text-muted md:px-0">{note}</p>
      </div>
    );
  }
  return (
    <div className={BODY}>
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
      <h3 className="title px-4 pt-4 pb-2">{title}</h3>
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
      <div className="h-40 animate-pulse bg-surface" />
      <div className="mx-auto max-w-7xl space-y-3 px-3 py-6 md:px-8">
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
          <span className="rounded bg-on-accent px-1.5 text-accent">On now</span>
          {[contest, fixture.teams && fixture.stage, fixture.venue].filter(Boolean).join(', ')}
        </span>
        <span className="mt-1 block font-display text-2xl leading-tight md:text-3xl md:leading-tight">{sidesOf(fixture)}</span>
        <span className="mt-1 block text-sm">{fixture.day && `Day ${fixture.day}. `}Started {timeOf(fixture.startsAt)}, by the schedule</span>
      </span>
      {watch && (
        <span className="flex min-h-12 shrink-0 items-center justify-center rounded-lg bg-on-accent px-5 font-semibold text-ink">
          Watch live on {watch.name}
        </span>
      )}
    </>
  );
  const look = 'flex flex-col gap-4 bg-accent p-4 text-on-accent md:flex-row md:items-center md:p-6';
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
      <p className="w-20 shrink-0 text-base leading-snug font-semibold">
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
/** Goes under a list, to a page with more. */
export const MoreLink = ({ href, children }: { href: string; children: string }) => (
  <a href={href} className="flex min-h-12 items-center border-t border-line px-4 font-semibold underline underline-offset-4 -outline-offset-3!">
    {children}
  </a>
);

export const isInternational = (format: Format) => INTERNATIONAL.includes(format);

/** `withContest` names the league or series, for lists that mix several. */
export function ResultRow({ match, withContest }: { match: ResultSummary; withContest?: boolean }) {
  const { playedOn, contest, season, format, stage, venue, teams, result } = match;
  return (
    <li>
      <a href={matchLink(match.id)} className="block px-4 py-3 -outline-offset-3! hover:bg-raised">
        <span className="block text-sm text-muted">
          {[isInternational(format) && format, dateOf(playedOn), withContest && `${contest} ${season}`, stage, venue].filter(Boolean).join(', ')}
        </span>
        {teams.map(({ team, score }) => (
          <span key={team} className="flex justify-between gap-3 text-lg leading-snug font-semibold">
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
        className="mt-1 block min-h-11 max-w-44 border border-muted/60 bg-surface px-3 text-base font-semibold md:max-w-full"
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
      <a href={leagueLink('series', { series: name, season })} className="block h-full px-4 py-3 -outline-offset-3! hover:bg-raised">
        {live.length > 0 && <span className="mr-2 bg-accent px-1.5 text-sm font-bold text-on-accent">On now</span>}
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

interface TableRow {
  key: string;
  title: ReactNode;
  note?: string;
  cells: ReactNode[];
}

/** A table with more columns than a phone has room for. */
export function WideTable({ label, columns, groups }: { label: string; columns: string[]; groups: { title?: string; rows: TableRow[] }[] }) {
  const [first, ...others] = columns;
  return (
    // Focusable, so that the keyboard can scroll it on a narrow screen.
    <div className="overflow-x-auto pb-3 -outline-offset-2!" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full text-sm">
        <thead className="border-y border-line bg-page text-muted">
          <tr>
            <th scope="col" className="py-2 pl-4 text-left font-medium">
              {first}
            </th>
            {others.map((name) => (
              <th key={name} scope="col" className="px-2 py-2 text-right font-medium last:pr-4">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map(({ title, rows }, i) => (
          <tbody key={title ?? i} className="divide-y divide-line border-b border-line">
            {title && (
              <tr>
                <th scope="rowgroup" colSpan={columns.length} className="pt-4 pb-1 pl-4 text-left text-base font-semibold">
                  {title}
                </th>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row" className="min-w-36 py-2 pl-4 text-left font-medium">
                  {row.title}
                  {row.note && <span className="block font-normal text-muted">{row.note}</span>}
                </th>
                {row.cells.map((cell, column) => (
                  <td key={others[column]} className="px-2 py-2 text-right tabular-nums last:pr-4">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

export const TextLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} className="underline decoration-line underline-offset-4 hover:decoration-ink">
    {children}
  </a>
);
