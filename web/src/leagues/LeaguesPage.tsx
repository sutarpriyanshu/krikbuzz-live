import type { LeagueSummary, SearchResults, Section } from '@leagues/types';
import { useEffect, useState, type ReactNode } from 'react';
import { leagueLink, playerLink, teamLink } from '../app/route';
import { Crest } from '../components/Crest';
import { Tabs } from '../components/Tabs';
import { plural } from '../feed/describe';
import { TopNews } from '../news/News';
import { fixtureDay, matchCount, timeOf } from './format';
import { PageBody, PageHead, Panel, ResultRow, Waiting } from './parts';
import { Avatar } from './PlayerPhoto';
import { RealMatches, useOverview } from './RealMatches';
import { useLoad } from './useLoad';

const TYPING_PAUSE_MS = 250;

/** Kept while the app is open, so going back from a result shows the same search. */
let lastSearch = '';

export function LeaguesPage() {
  const [text, setText] = useState(lastSearch);
  const [query, setQuery] = useState(lastSearch);
  useEffect(() => {
    lastSearch = text.trim();
    const timer = setTimeout(() => setQuery(text.trim()), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <>
      <PageHead title="World Cricket">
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
            className="field mt-2 block min-h-14 w-full bg-surface px-4 text-lg"
          />
        </form>
      </PageHead>
      <PageBody>{query.length >= 2 ? <Results query={query} /> : <Dashboard />}</PageBody>
    </>
  );
}

const SECTIONS: { id: Section; title: string }[] = [
  { id: 'leagues', title: 'Leagues' },
  { id: 'tournaments', title: 'ICC' },
  { id: 'domestic', title: 'Domestic' },
  { id: 'formats', title: 'By format' },
];

/** Kept for going back to it from a league. */
let lastSection: string | undefined;

/** Series, teams and rankings have their own place in the menu, so they aren't repeated here. */
function Dashboard() {
  const loaded = useOverview();
  if (!loaded.data) return <Waiting of="The overview" loaded={loaded} />;
  const { leagues } = loaded.data;
  return (
    <>
      <RealMatches overview={loaded.data} />
      <TopNews />
      <Panel title="Leagues and tournaments">
        <Tabs
          label="Leagues and tournaments"
          startAt={lastSection}
          onOpen={(name) => (lastSection = name)}
          tabs={SECTIONS.map(({ id, title }) => ({
            name: title,
            content: (
              <ul className="grid grid-cols-1 divide-y divide-line md:grid-cols-2 md:divide-y-0 lg:grid-cols-3">
                {leagues
                  .filter(({ section }) => section === id)
                  .map((league) => (
                    <LeagueRow key={league.id} league={league} />
                  ))}
              </ul>
            ),
          }))}
        />
      </Panel>
    </>
  );
}

function LeagueRow({ league: { id, name, section, season, phase, next, matches } }: { league: LeagueSummary }) {
  const isOngoing = phase === 'ongoing' && section !== 'formats';
  return (
    <li>
      <a href={leagueLink(id)} className="block h-full px-4 py-3 -outline-offset-3! hover:bg-raised">
        <span className="flex flex-wrap items-center gap-x-2">
          <span className="font-display text-2xl leading-tight">{name}</span>
          {isOngoing && <span className="rounded-full border border-accent px-2 text-sm font-semibold text-accent-text">Ongoing</span>}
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
        {total ? `${plural(total, 'result')} for ${query}` : `Nothing found for “${query}”. Check the spelling, or try a shortName.`}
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
              <SearchRow key={`${team.name} ${team.isWomens}`} href={teamLink(team.name, { women: team.isWomens })} title={team.name} picture={<Crest team={team.name} className="size-10" />} note={team.contests} />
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
      <a href={href} className="flex items-center gap-3 px-4 py-3 -outline-offset-3! hover:bg-raised">
        {picture}
        <span className="min-w-0">
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-muted">{note}</span>
        </span>
      </a>
    </li>
  );
}
