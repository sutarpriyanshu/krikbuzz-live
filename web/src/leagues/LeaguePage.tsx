import { ALL_SEASONS, type Fixture, type Leader, type LeagueDetail } from '@leagues/types';
import type { ReactNode } from 'react';
import { leagueLink, playerLink, queryOf, type LeagueOptions } from '../app/route';
import { leagueColours, usePageColours } from '../app/teams';
import { Tabs } from '../components/Tabs';
import { matchCount } from './format';
import { Choice, FixtureRow, isInternational, LiveFixture, MISSING_NOTE, PageBody, PageHead, ResultRow, Waiting } from './parts';
import { Avatar } from './PlayerPhoto';
import { useLoad } from './useLoad';

/** The tab last open in each season, for going back to it from a scorecard. */
const openTabs = new Map<string, string>();

/** A league, a tournament, a format or a series. */
export function LeaguePage({ id, series, ...wanted }: { id: string } & LeagueOptions) {
  const loaded = useLoad<LeagueDetail>(`/api/leagues/${encodeURIComponent(id)}${queryOf({ series, season: wanted.season, team: wanted.team, format: wanted.format })}`);
  const detail = loaded.data ?? (loaded.error ? null : loaded.previous);
  usePageColours(leagueColours(id, detail?.formats[0]));
  if (!detail) return <Waiting of="The page" loaded={loaded} />;
  const { name, isSeries, seasons, season, team, format, fixtures, results, matches } = detail;
  const live = fixtures.filter(({ phase }) => phase === 'live');
  const upcoming = fixtures.filter(({ phase }) => phase === 'upcoming');
  const awaited = fixtures.filter(({ phase }) => phase === 'awaited').reverse();
  const isAll = season === ALL_SEASONS;

  const rows = (list: Fixture[]) => list.map((fixture) => <FixtureRow key={fixture.id} fixture={fixture} withContest={!isSeries} />);
  const open = (chosen: Partial<LeagueOptions>) => (location.hash = leagueLink(id, { series, season, team, format, ...chosen }));

  const tabKey = `${id} ${series} ${season}`;
  const tabs = [
    ...(fixtures.length > 0 || !detail.hasCards ? [{ name: 'Schedule', content: <List empty="No more matches on the schedule.">{rows(upcoming)}</List> }] : []),
    ...(detail.hasCards
      ? [
          {
            name: 'Results',
            content: (
              <>
                {matches > results.length && (
                  <p className="px-4 pt-4 text-sm text-muted">
                    The latest {results.length} of {matches.toLocaleString()} matches. Choose a {isAll ? 'season or a team' : 'team'} to see others.
                  </p>
                )}
                <List empty="No scorecards yet. They arrive a day or two after a match.">
                  {[...rows(awaited), ...results.map((match) => <ResultRow key={match.id} match={match} withContest={isAll || match.contest !== name} />)]}
                </List>
              </>
            ),
          },
          { name: 'Top players', content: <Leaders detail={detail} /> },
        ]
      : []),
  ];

  return (
    <>
      <PageHead back={isSeries ? { href: '#/series', label: 'All series' } : { href: '#/leagues', label: 'All cricket' }} title={name}>
        <div className="mt-4 flex flex-wrap gap-3">
          <Choice label={isSeries || seasons.some((item) => item.includes('/')) ? 'Season' : 'Year'} value={season} options={seasons} all={[ALL_SEASONS, 'All']} onChoose={(value) => open({ season: value })} />
          {detail.formats.length > 1 && <Choice label="Format" value={format} options={detail.formats} all={['', 'All formats']} onChoose={(value) => open({ format: value })} />}
          <Choice label="Team" value={team} options={detail.teams} all={['', 'All teams']} onChoose={(value) => open({ team: value })} />
        </div>
      </PageHead>
      <PageBody>
        {live.map((fixture) => (
          <LiveFixture key={fixture.id} fixture={fixture} contest={isSeries ? null : fixture.series} />
        ))}
        {!detail.hasCards && <p className="px-1 text-muted md:px-0">Only the schedule is here. No free source publishes scorecards of the {name}.</p>}
        <div className="card">
          <Tabs key={tabKey} label={name} tabs={tabs} startAt={openTabs.get(tabKey)} onOpen={(tab) => openTabs.set(tabKey, tab)} />
        </div>
      </PageBody>
    </>
  );
}

function List({ children, empty }: { children: ReactNode[]; empty: string }) {
  if (children.length === 0) return <p className="px-4 py-10 text-center text-muted">{empty}</p>;
  return <ul className="divide-y divide-line">{children}</ul>;
}

function Leaders({ detail: { leaders, formats, results } }: { detail: LeagueDetail }) {
  const boards: [string, Leader[]][] = [
    ['Most runs', leaders.runs],
    ['Most wickets', leaders.wickets],
    ['Most hundreds', leaders.hundreds],
    ['Most sixes', leaders.sixes],
  ];
  if (leaders.runs.length === 0) return <p className="px-4 py-10 text-center text-muted">Nobody has figures here yet.</p>;
  const isMensInternational = isInternational(formats[0]!) && !results[0]?.isWomens;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 md:gap-x-6 md:px-4">
      {isMensInternational && <p className="px-4 pt-4 text-sm text-muted md:col-span-2 md:px-0">{MISSING_NOTE}</p>}
      {boards
        .filter(([, board]) => board.length > 0)
        .map(([title, board]) => (
        <section key={title} aria-label={title} className="pt-4 pb-2">
          <h3 className="title-striped px-4 pb-1 md:px-0">{title}</h3>
          <ol className="divide-y divide-line">
            {board.map((leader, i) => (
              <li key={leader.playerId}>
                <a href={playerLink(leader.playerId)} className="flex items-center gap-3 px-4 py-2 -outline-offset-3! hover:bg-page md:px-1">
                  <span className={`w-7 shrink-0 text-center font-display ${i === 0 ? 'text-3xl' : 'text-lg text-muted'}`}>{i + 1}</span>
                  <Avatar name={leader.name} src={leader.photo} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{leader.name}</span>
                    <span className="block truncate text-sm text-muted">
                      {leader.team}, {matchCount(leader.matches)}
                    </span>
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
