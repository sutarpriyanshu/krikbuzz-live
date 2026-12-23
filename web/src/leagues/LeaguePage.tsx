import { ALL_SEASONS, type Fixture, type LeagueDetail } from '@leagues/types';
import type { ReactNode } from 'react';
import { leagueLink, queryOf, type LeagueOptions } from '../app/route';
import { coloursOf, leagueColours, usePageColours } from '../app/teams';
import { Tabs } from '../components/Tabs';
import { Choice, FixtureRow, isInternational, LiveFixture, MISSING_NOTE, PageBody, PageHead, ResultRow, Waiting, WideTable } from './parts';
import { LeaderBoards } from './LeaderBoards';
import { RECORD_COLUMNS, recordCells, TeamName } from './TeamParts';
import { useLoad } from './useLoad';

/** The tab last open in each season, for going back to it from a scorecard. */
const openTabs = new Map<string, string>();

/** A league, a tournament, a format or a series. */
export function LeaguePage({ id, series, ...wanted }: { id: string } & LeagueOptions) {
  const loaded = useLoad<LeagueDetail>(`/api/leagues/${encodeURIComponent(id)}${queryOf({ series, season: wanted.season, team: wanted.team, format: wanted.format })}`);
  const detail = loaded.data ?? (loaded.error ? null : loaded.previous);
  usePageColours(detail?.team ? coloursOf(detail.team) : leagueColours(id, detail?.formats[0]));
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
          { name: 'Top players', content: <LeaderBoards leaders={detail.leaders} note={isInternational(detail.formats[0]!) && !detail.isWomens ? MISSING_NOTE : undefined} /> },
          ...(detail.standings.length > 2 ? [{ name: 'Teams', content: <Standings detail={detail} /> }] : []),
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
  return <ul className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-6 [&>li]:border-b [&>li]:border-line">{children}</ul>;
}

/** Wins and losses. Not a points table, because every league counts points in its own way. */
function Standings({ detail: { standings, isWomens, name } }: { detail: LeagueDetail }) {
  return (
    <div className="pt-4">
      <WideTable
        label={`Teams of ${name}`}
        columns={['Team', ...RECORD_COLUMNS]}
        groups={[
          {
            rows: standings.map(({ team, ...record }) => ({
              key: team,
              title: <TeamName team={team} isWomens={isWomens} />,
              cells: recordCells(record),
            })),
          },
        ]}
      />
      <p className="px-4 pb-4 text-sm text-muted">Counts every match with a scorecard here, with knockouts. A super over counts as a win.</p>
    </div>
  );
}
