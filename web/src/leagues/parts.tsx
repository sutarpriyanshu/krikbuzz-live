import type { Fixture, ResultSummary, Watch } from '@leagues/types';
import { useEffect, useRef, type ReactNode } from 'react';
import { matchLink } from '../app/route';
import { dateOf, dayOf, timeOf } from './format';
import type { Loaded } from './useLoad';

/** The band at the top of every league page. */
export function PageHead({ back, title, children }: { back?: { href: string; label: string }; title: string; children?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} | Krikbuzz Live`;
    // Tells screen readers that a new page is open, without scrolling.
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <div className="on-team bg-team text-ink">
      <div className="mx-auto max-w-5xl px-4 pt-4 pb-6 md:px-8 md:pt-8 md:pb-9">
        {back && (
          <a href={back.href} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            {back.label}
          </a>
        )}
        <h2 ref={heading} tabIndex={-1} className="font-display text-4xl leading-tight text-balance uppercase outline-none! md:text-6xl md:leading-tight">
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl space-y-5 pt-3 pb-10 md:px-8 md:pt-6">
      {children}
      <p className="px-4 text-sm text-muted md:px-0">
        Results and figures contain information from{' '}
        <a href="https://cricsheet.org" target="_blank" rel="noreferrer" className="underline underline-offset-4">
          Cricsheet
        </a>
        , made available under the{' '}
        <a href="https://opendatacommons.org/licenses/by/1-0/" target="_blank" rel="noreferrer" className="underline underline-offset-4">
          ODC Attribution License
        </a>
        . They arrive a day or two after a match. Schedules can change, and streaming services are the ones for India.
      </p>
    </div>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="bg-surface md:rounded-xl">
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
      <div className="h-44 animate-pulse bg-team" />
      <div className="mx-auto max-w-5xl space-y-3 px-4 py-6 md:px-8">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-lg bg-surface" />
        ))}
      </div>
    </div>
  );
}

const sidesOf = ({ teams, stage }: Fixture) => (teams ? teams.join(' v ') : (stage ?? 'Teams to be decided'));

/** A match that is on now. Krikbuzz doesn't follow it, so the whole card opens the service that shows it. */
export function LiveFixture({ fixture, watch, league }: { fixture: Fixture; watch: Watch | null; league?: string }) {
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
          <span className="rounded bg-white px-1.5 text-wicket">On now</span>
          {[league, fixture.teams && fixture.stage, fixture.venue].filter(Boolean).join(', ')}
        </span>
        <span className="mt-1 block font-display text-2xl leading-tight md:text-3xl md:leading-tight">{sidesOf(fixture)}</span>
        <span className="mt-1 block text-sm">Started {timeOf(fixture.startsAt)}, by the schedule</span>
      </span>
      {watch && (
        <span className="flex min-h-12 shrink-0 items-center justify-center rounded-lg bg-white px-5 font-semibold text-[#141518]">
          Watch live on {watch.name}
        </span>
      )}
    </>
  );
  const look = 'flex flex-col gap-4 bg-wicket p-4 text-white md:flex-row md:items-center md:rounded-xl md:p-6';
  if (!watch) return <div className={look}>{content}</div>;
  return (
    <a href={watch.url} target="_blank" rel="noreferrer" className={`${look} hover:brightness-110`}>
      {content}
      <span className="sr-only"> (opens another site)</span>
    </a>
  );
}

export function FixtureRow({ fixture }: { fixture: Fixture }) {
  return (
    <li className="flex gap-4 px-4 py-3">
      <p className="w-20 shrink-0 font-score text-lg leading-snug font-semibold">
        {dayOf(fixture.startsAt)}
        <span className="block text-base font-medium text-muted">{timeOf(fixture.startsAt)}</span>
      </p>
      <p className="min-w-0 flex-1 font-semibold">
        {sidesOf(fixture)}
        <span className="block text-sm font-normal text-muted">
          {[fixture.teams ? fixture.stage : 'Teams to be decided', fixture.teams && fixture.venue].filter(Boolean).join(', ')}
        </span>
        {fixture.phase === 'awaited' && <span className="block text-sm font-normal text-muted">Finished. The scorecard is on its way.</span>}
      </p>
    </li>
  );
}

export function ResultRow({ match, league }: { match: ResultSummary; league?: string }) {
  return (
    <li>
      <a href={matchLink(match.id)} className="block px-4 py-3 -outline-offset-3! hover:bg-page">
        <span className="block text-sm text-muted">{[dateOf(match.playedOn), league && `${league} ${match.season}`, match.stage, match.venue].filter(Boolean).join(', ')}</span>
        {match.teams.map(({ team, score }) => (
          <span key={team} className="flex justify-between gap-3 font-score text-xl leading-snug font-semibold">
            <span className="min-w-0 truncate">{team}</span>
            <span className="shrink-0 tabular-nums">{score ?? ''}</span>
          </span>
        ))}
        <span className="mt-0.5 block text-sm">{match.result}</span>
      </a>
    </li>
  );
}
