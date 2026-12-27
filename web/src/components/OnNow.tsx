import { useEffect, useRef } from 'react';
import { liveLink, superLeagueLink } from '../app/route';
import type { MatchSummary } from '../feed/types';
import { useLoad } from '../leagues/useLoad';
import { Crest } from './Crest';

const REFRESH_MS = 8000;

/** Every simulated match that is on, for switching between them. */
export function OnNow({ current }: { current: string }) {
  const { data } = useLoad<{ matches: MatchSummary[] }>('/api/matches', REFRESH_MS);
  const row = useRef<HTMLUListElement>(null);
  const matches = data?.matches ?? [];
  const isLoaded = matches.length > 0;
  useEffect(() => {
    // Only sideways, because the fan may already have scrolled down the page.
    const item = row.current?.querySelector('[aria-current]')?.parentElement;
    if (item) row.current!.scrollTo({ left: item.offsetLeft - (row.current!.clientWidth - item.offsetWidth) / 2 });
  }, [isLoaded, current]);

  return (
    <nav aria-label="Matches on now" className="bg-page">
      {/* As tall as it will be once the matches arrive, so the score below doesn't jump. "relative" keeps hidden labels inside: they would widen the page, and phones then zoom out. */}
      <ul ref={row} className="relative mx-auto flex min-h-19 max-w-7xl gap-2 overflow-x-auto p-2 md:min-h-31 md:px-8 md:py-3">
        {matches.map(({ id, title, teams, innings, result, venue }) => (
          <li key={id} className="min-w-40 flex-1 shrink-0">
            <a
              href={liveLink(id)}
              aria-current={id === current ? 'page' : undefined}
              className="card block h-full border-2 border-transparent px-3 py-1.5 -outline-offset-3! hover:bg-raised aria-[current]:border-accent"
            >
              <span className="block truncate text-sm text-muted max-md:sr-only">{result ? 'Just finished' : title}</span>
              {teams.map(({ name, short }) => {
                const score = innings.find(({ battingTeam }) => battingTeam === name);
                return (
                  <span key={name} className="flex items-center gap-2 leading-snug font-bold">
                    <Crest team={name} className="size-5" />
                    <abbr title={name} className="no-underline">
                      {short}
                    </abbr>
                    <span className="ml-auto tabular-nums">
                      {score ? `${score.runs}/${score.wickets}` : ''}
                      {score && <span className="ml-1.5 text-sm font-medium text-muted">{score.overs}</span>}
                    </span>
                  </span>
                );
              })}
              {venue && <span className="block truncate text-sm text-muted max-md:sr-only">{venue.name}</span>}
            </a>
          </li>
        ))}
        {isLoaded && (
          <li className="shrink-0">
            <a href={superLeagueLink} className="card flex h-full w-32 items-center px-3 text-sm leading-snug font-bold md:text-base underline underline-offset-4 -outline-offset-3! hover:bg-raised">
              Points table and next matches
            </a>
          </li>
        )}
      </ul>
    </nav>
  );
}
