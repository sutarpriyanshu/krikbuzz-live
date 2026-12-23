import type { Fixture, Leader, LeagueDetail } from '@leagues/types';
import type { ReactNode } from 'react';
import { leagueLink, playerLink } from '../app/route';
import { leagueColours, usePageColours } from '../app/teams';
import { Tabs } from '../components/Tabs';
import { FixtureRow, LiveFixture, PageBody, PageHead, ResultRow, Waiting } from './parts';
import { useLoad } from './useLoad';

/** The tab last open in each season, for going back to it from a scorecard. */
const openTabs = new Map<string, string>();

export function LeaguePage({ id, season, team }: { id: string; season: string | null; team: string | null }) {
  const loaded = useLoad<LeagueDetail>(`/api/leagues/${encodeURIComponent(id)}${season ? `?season=${encodeURIComponent(season)}` : ''}`);
  usePageColours(leagueColours(id));
  if (!loaded.data) return <Waiting of="The league" loaded={loaded} />;
  const { league, seasons, teams, leaders, ...rest } = loaded.data;
  // A team from another season can't be chosen here.
  const chosen = team && teams.includes(team) ? team : '';
  const fixtures = rest.fixtures.filter((fixture) => !chosen || fixture.teams?.includes(chosen));
  const results = rest.results.filter((match) => !chosen || match.teams.some((side) => side.team === chosen));
  const live = fixtures.filter(({ phase }) => phase === 'live');
  const upcoming = fixtures.filter(({ phase }) => phase === 'upcoming');
  const awaited = fixtures.filter(({ phase }) => phase === 'awaited').reverse();

  const rows = (list: Fixture[]) => list.map((fixture) => <FixtureRow key={fixture.id} fixture={fixture} />);

  const tabKey = `${id} ${rest.season}`;
  const tabs = [
    ...(rest.fixtures.length > 0 ? [{ name: 'Schedule', content: <List empty="No more matches on the schedule.">{rows(upcoming)}</List> }] : []),
    {
      name: 'Results',
      content: <List empty="No scorecards yet. They arrive a day or two after a match.">{[...rows(awaited), ...results.map((match) => <ResultRow key={match.id} match={match} />)]}</List>,
    },
    { name: 'Top players', content: <Leaders leaders={leaders} team={chosen} /> },
  ];

  return (
    <>
      <PageHead back={{ href: '#/leagues', label: 'All leagues' }} title={league.name}>
        <div className="mt-4 flex gap-3">
          <Choice label="Season" value={rest.season} options={seasons} onChoose={(value) => (location.hash = leagueLink(id, { season: value, team: chosen }))} />
          <Choice label="Team" value={chosen} options={teams} all="All teams" onChoose={(value) => (location.hash = leagueLink(id, { season, team: value }))} />
        </div>
      </PageHead>
      <PageBody>
        {live.map((fixture) => (
          <LiveFixture key={fixture.id} fixture={fixture} watch={league.watch} />
        ))}
        <div className="bg-surface md:rounded-xl">
          <Tabs key={tabKey} label={league.name} tabs={tabs} startAt={openTabs.get(tabKey)} onOpen={(name) => openTabs.set(tabKey, name)} />
        </div>
      </PageBody>
    </>
  );
}

function Choice({ label, value, options, all, onChoose }: { label: string; value: string; options: string[]; all?: string; onChoose: (value: string) => void }) {
  return (
    <label className={`text-sm font-medium ${all ? 'min-w-0' : 'shrink-0'}`}>
      {label}
      <select
        value={value}
        onChange={(event) => onChoose(event.target.value)}
        className="mt-1 block min-h-11 max-w-full rounded-lg bg-white px-3 text-base font-semibold text-[#141518]"
      >
        {all && <option value="">{all}</option>}
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function List({ children, empty }: { children: ReactNode[]; empty: string }) {
  if (children.length === 0) return <p className="px-4 py-10 text-center text-muted">{empty}</p>;
  return <ul className="divide-y divide-line">{children}</ul>;
}

function Leaders({ leaders, team }: { leaders: LeagueDetail['leaders']; team: string }) {
  const boards: [string, Leader[]][] = [
    ['Most runs', leaders.runs],
    ['Most wickets', leaders.wickets],
    ['Most sixes', leaders.sixes],
  ];
  if (leaders.runs.length === 0) return <p className="px-4 py-10 text-center text-muted">Nobody has figures this season yet.</p>;
  return (
    <div className="grid md:grid-cols-3 md:gap-x-4 md:px-4">
      {team && <p className="px-4 pt-4 text-sm text-muted md:col-span-3 md:px-0">These lists cover all teams.</p>}
      {boards.map(([title, board]) => (
        <section key={title} aria-label={title} className="pt-4 pb-2">
          <h3 className="title px-4 pb-1 md:px-0">{title}</h3>
          <ol className="divide-y divide-line">
            {board.map((leader, i) => (
              <li key={leader.playerId}>
                <a href={playerLink(leader.playerId)} className="flex items-center gap-3 px-4 py-2 -outline-offset-3! hover:bg-page md:px-1">
                  <span className={`w-7 shrink-0 text-center font-display ${i === 0 ? 'text-3xl' : 'text-lg text-muted'}`}>{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{leader.name}</span>
                    <span className="block truncate text-sm text-muted">{leader.team}</span>
                  </span>
                  <span className="shrink-0 font-display text-2xl tabular-nums">{leader.value}</span>
                </a>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
