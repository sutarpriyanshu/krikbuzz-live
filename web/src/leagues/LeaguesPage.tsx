import type { LeagueSummary, SearchResults, Section, SeriesSummary } from '@leagues/types';
import { useEffect, useState, type ReactNode } from 'react';
import { leagueLink, playerLink, seriesLink } from '../app/route';
import { usePageColours } from '../app/teams';
import { plural } from '../feed/describe';
import { fixtureDay, matchCount, timeOf } from './format';
import { LiveFixture, PageBody, PageHead, Panel, ResultRow, SeriesRow, Waiting } from './parts';
import { Avatar } from './PlayerPhoto';
import { NumberOnes } from './RankingsPage';
import { useLoad } from './useLoad';

const TYPING_PAUSE_MS = 250;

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
      <PageHead title="All cricket">
        <form role="search" onSubmit={(event) => event.preventDefault()} className="mt-3 max-w-2xl">
          <label htmlFor="league-search" className="font-medium">
            Search players, teams, series and leagues
          </label>
          <input
            id="league-search"
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Try Kohli, or India v Australia"
            className="mt-2 block min-h-14 w-full rounded-lg bg-white px-4 text-lg text-[#141518] placeholder:text-[#55585f]"
          />
        </form>
      </PageHead>
      <PageBody>{query.length >= 2 ? <Results query={query} /> : <Dashboard />}</PageBody>
    </>
  );
}

type Overview = { leagues: LeagueSummary[]; series: SeriesSummary[] };

const SECTIONS: { id: Section; title: string; short: string }[] = [
  { id: 'tournaments', title: 'ICC and Asia Cup tournaments', short: 'ICC tournaments' },
  { id: 'formats', title: 'Internationals by format', short: 'By format' },
  { id: 'leagues', title: 'Leagues', short: 'Leagues' },
  { id: 'domestic', title: 'Domestic cricket', short: 'Domestic' },
];

function Dashboard() {
  const loaded = useLoad<Overview>('/api/leagues');
  if (!loaded.data) return <Waiting of="The overview" loaded={loaded} />;
  const { leagues, series } = loaded.data;
  const live = [
    ...series.flatMap((item) => item.live.map((fixture) => ({ fixture, contest: item.name }))),
    ...leagues.flatMap((item) => item.live.map((fixture) => ({ fixture, contest: item.name }))),
  ];
  return (
    <>
      <nav aria-label="On this page" className="flex gap-2 overflow-x-auto py-1">
        {[{ id: 'rankings', short: 'ICC rankings' }, { id: 'series', short: 'Series' }, ...SECTIONS].map(({ id, short }) => (
          <button key={id} onClick={() => goTo(id)} className="min-h-11 shrink-0 rounded-lg border-2 border-edge bg-mustard px-4 font-score text-lg font-semibold text-[#1f1811] hover:brightness-95">
            {short}
          </button>
        ))}
      </nav>
      {live.map(({ fixture, contest }) => (
        <LiveFixture key={fixture.id} fixture={fixture} contest={contest} />
      ))}
      <NumberOnes />
      <Panel id="series" title="International series">
        <ul className="grid divide-y divide-line md:grid-cols-2 md:divide-y-0">
          {series.map((item) => (
            <SeriesRow key={`${item.name} ${item.season}`} series={item} />
          ))}
        </ul>
        <a href={seriesLink()} className="flex min-h-12 items-center border-t border-line px-4 font-semibold underline underline-offset-4 -outline-offset-3!">
          All series, men and women
        </a>
      </Panel>
      {SECTIONS.map(({ id, title }) => (
        <Panel key={id} id={id} title={title}>
          <ul className="grid divide-y divide-line md:grid-cols-2 md:divide-y-0">
            {leagues
              .filter(({ section }) => section === id)
              .map((league) => (
                <LeagueRow key={league.id} league={league} />
              ))}
          </ul>
        </Panel>
      ))}
    </>
  );
}

/** Not a link, because the part after the # already says which page is open. */
function goTo(id: string) {
  const section = document.getElementById(id);
  section?.scrollIntoView();
  section?.focus({ preventScroll: true });
}

function LeagueRow({ league: { id, name, section, season, phase, next, matches } }: { league: LeagueSummary }) {
  const isOngoing = phase === 'ongoing' && section !== 'formats';
  return (
    <li>
      <a href={leagueLink(id)} className="block h-full px-4 py-3 -outline-offset-3! hover:bg-page">
        <span className="flex flex-wrap items-center gap-x-2">
          <span className="font-display text-2xl leading-tight">{name}</span>
          {isOngoing && <span className="rounded bg-six px-1.5 py-0.5 text-sm font-semibold text-on-six">Ongoing</span>}
        </span>
        {next && (
          <span className="block text-sm">
            Next: {next.teams ? next.teams.join(' v ') : next.stage}, {fixtureDay(next)}
            {next.hasTime && `, ${timeOf(next.startsAt)}`}
          </span>
        )}
        <span className="block text-sm text-muted">
          {matches > 0 ? `${matches.toLocaleString()} ${matches === 1 ? 'scorecard' : 'scorecards'}` : hasSchedule(phase) ? 'Schedule only' : 'Scorecards are being added'}
          {!next && season && `, latest season ${season}`}
        </span>
      </a>
    </li>
  );
}

const hasSchedule = (phase: LeagueSummary['phase']) => phase !== 'finished';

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
  const { leagues, teams, series, players, matches } = loaded.data;
  const total = leagues.length + teams.length + series.length + players.length + matches.length;
  return (
    <>
      <p role="status" className={total ? 'sr-only' : 'px-4 py-10 text-center text-muted'}>
        {total ? `${plural(total, 'result')} for ${query}` : `Nothing found for “${query}”. Check the spelling, or try a surname.`}
      </p>
      {players.length > 0 && (
        <Panel title="Players">
          <ul className="divide-y divide-line">
            {players.map((player) => (
              <SearchRow key={player.id} href={playerLink(player.id)} title={player.name} picture={<Avatar name={player.name} src={player.photo} />} note={`${player.team}, ${matchCount(player.matches)}`} />
            ))}
          </ul>
        </Panel>
      )}
      {teams.length + leagues.length > 0 && (
        <Panel title="Teams and leagues">
          <ul className="divide-y divide-line">
            {leagues.map((league) => (
              <SearchRow key={league.id} href={leagueLink(league.id)} title={league.name} note="All seasons" />
            ))}
            {teams.map((team) => (
              <SearchRow key={`${team.leagueName} ${team.name}`} href={team.league ? leagueLink(team.league, { team: team.name }) : seriesLink({ team: team.name, women: team.isWomens })} title={team.name} note={team.leagueName} />
            ))}
          </ul>
        </Panel>
      )}
      {series.length > 0 && (
        <Panel title="Series">
          <ul className="divide-y divide-line">
            {series.map(({ name, season }) => (
              <SearchRow key={`${name} ${season}`} href={leagueLink('series', { series: name, season })} title={`${name} ${season}`} note="International series" />
            ))}
          </ul>
        </Panel>
      )}
      {matches.length > 0 && (
        <Panel title="Latest matches">
          <ul className="divide-y divide-line">
            {matches.map((match) => (
              <ResultRow key={match.id} match={match} withContest />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function SearchRow({ href, title, note, picture }: { href: string; title: string; note: string; picture?: ReactNode }) {
  return (
    <li>
      <a href={href} className="flex items-center gap-3 px-4 py-3 -outline-offset-3! hover:bg-page">
        {picture}
        <span className="min-w-0">
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-muted">{note}</span>
        </span>
      </a>
    </li>
  );
}
