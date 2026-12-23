import type { LeagueSummary, SearchResults } from '@leagues/types';
import { useEffect, useState } from 'react';
import { leagueLink, playerLink } from '../app/route';
import { usePageColours } from '../app/teams';
import { plural } from '../feed/describe';
import { dayOf, timeOf } from './format';
import { LiveFixture, PageBody, PageHead, Panel, ResultRow, Waiting } from './parts';
import { useLoad } from './useLoad';

const TYPING_PAUSE_MS = 250;
const PHASES = { ongoing: 'Ongoing', upcoming: 'Coming up', finished: 'Season finished' };

/** Kept while the app is open, so going back from a result shows the same search. */
let lastSearch = '';

export function LeaguesPage() {
  usePageColours();
  const [text, setText] = useState(lastSearch);
  const [query, setQuery] = useState(lastSearch);
  useEffect(() => {
    lastSearch = text.trim();
    const timer = setTimeout(() => setQuery(text.trim()), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <>
      <PageHead title="Leagues">
        <form role="search" onSubmit={(event) => event.preventDefault()} className="mt-3 max-w-2xl">
          <label htmlFor="league-search" className="font-medium">
            Search players, teams, matches and leagues
          </label>
          <input
            id="league-search"
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Try Kohli, or Stars v Heat"
            className="mt-2 block min-h-14 w-full rounded-lg bg-white px-4 text-lg text-[#141518] placeholder:text-[#55585f]"
          />
        </form>
      </PageHead>
      <PageBody>{query.length >= 2 ? <Results query={query} /> : <Dashboard />}</PageBody>
    </>
  );
}

function Dashboard() {
  const loaded = useLoad<{ leagues: LeagueSummary[] }>('/api/leagues');
  if (!loaded.data) return <Waiting of="The leagues" loaded={loaded} />;
  const { leagues } = loaded.data;
  return (
    <>
      {leagues.flatMap((league) => league.live.map((fixture) => <LiveFixture key={fixture.id} fixture={fixture} watch={league.watch} league={league.name} />))}
      <ul className="grid gap-2 md:grid-cols-2 md:gap-4">
        {leagues.map((league) => (
          <li key={league.id} className={league.phase === 'ongoing' ? 'md:col-span-2' : ''}>
            <LeagueCard league={league} />
          </li>
        ))}
      </ul>
    </>
  );
}

function LeagueCard({ league }: { league: LeagueSummary }) {
  const { next, phase } = league;
  const isOngoing = phase === 'ongoing';
  return (
    <a href={leagueLink(league.id)} className="block h-full bg-surface p-4 -outline-offset-3! hover:brightness-95 md:rounded-xl md:p-6">
      <span className={`text-sm font-semibold ${isOngoing ? 'rounded bg-six px-1.5 py-0.5 text-on-six' : 'text-muted'}`}>{PHASES[phase]}</span>
      <span className={`mt-2 block font-display leading-tight ${isOngoing ? 'text-4xl md:text-5xl' : 'text-2xl'}`}>{league.name}</span>
      {next && (
        <span className="mt-2 block">
          <span className="font-semibold">
            Next: {next.teams ? next.teams.join(' v ') : next.stage}
          </span>
          <span className="block text-muted">
            {dayOf(next.startsAt)}, {timeOf(next.startsAt)}
          </span>
        </span>
      )}
      <span className="mt-2 block text-sm text-muted">
        {league.matches ? `${plural(league.matches, 'scorecard')} to look back on` : 'Scorecards are being added'}
      </span>
    </a>
  );
}

function Results({ query }: { query: string }) {
  const loaded = useLoad<SearchResults>(`/api/search?q=${encodeURIComponent(query)}`);
  if (!loaded.data) {
    return loaded.error ? (
      <Waiting of="The search" loaded={loaded} />
    ) : (
      <p role="status" className="px-4 py-10 text-center text-muted">
        Searching…
      </p>
    );
  }
  const { leagues, teams, players, matches } = loaded.data;
  const total = leagues.length + teams.length + players.length + matches.length;
  return (
    <>
      <p role="status" className={total ? 'sr-only' : 'px-4 py-10 text-center text-muted'}>
        {total ? `${plural(total, 'result')} for ${query}` : `Nothing found for “${query}”. Check the spelling, or try a surname.`}
      </p>
      {players.length > 0 && (
        <Panel title="Players">
          <ul className="divide-y divide-line">
            {players.map((player) => (
              <SearchRow key={player.id} href={playerLink(player.id)} title={player.name} note={`${player.team}, ${player.matches} ${player.matches === 1 ? 'match' : 'matches'}`} />
            ))}
          </ul>
        </Panel>
      )}
      {teams.length + leagues.length > 0 && (
        <Panel title="Teams and leagues">
          <ul className="divide-y divide-line">
            {leagues.map((league) => (
              <SearchRow key={league.id} href={leagueLink(league.id)} title={league.name} note="League" />
            ))}
            {teams.map((team) => (
              <SearchRow key={`${team.league} ${team.name}`} href={leagueLink(team.league, { team: team.name })} title={team.name} note={team.leagueName} />
            ))}
          </ul>
        </Panel>
      )}
      {matches.length > 0 && (
        <Panel title="Latest matches">
          <ul className="divide-y divide-line">
            {matches.map((match) => (
              <ResultRow key={match.id} match={match} />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function SearchRow({ href, title, note }: { href: string; title: string; note: string }) {
  return (
    <li>
      <a href={href} className="block px-4 py-3 -outline-offset-3! hover:bg-page">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{note}</span>
      </a>
    </li>
  );
}
