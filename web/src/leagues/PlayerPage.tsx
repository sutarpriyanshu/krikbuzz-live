import type { Figures, Player } from '@leagues/types';
import { leagueLink, matchLink } from '../app/route';
import { usePageColours } from '../app/teams';
import { battingAverage, best, bowlingAverage, dateOf, economy, highest, oversOf, strikeRate } from './format';
import { PageBody, PageHead, Panel, Waiting } from './parts';
import { useLoad } from './useLoad';

export function PlayerPage({ id }: { id: string }) {
  usePageColours();
  const loaded = useLoad<{ player: Player }>(`/api/players/${encodeURIComponent(id)}`);
  if (!loaded.data) return <Waiting of="The player" loaded={loaded} />;
  const { name, teams, total, leagues, recent } = loaded.data.player;
  const bats = total.innings > 0;
  const bowls = total.ballsBowled > 0;
  return (
    <>
      <PageHead back={{ href: '#/leagues', label: 'Search and leagues' }} title={name}>
        <p className="mt-1 text-muted">Has played for {teams.join(', ')}</p>
        <dl className="mt-5 grid grid-cols-3 gap-x-4 gap-y-4 md:grid-cols-6">
          <Stat name="Matches" value={total.matches} />
          {bats && <Stat name="Runs" value={total.runs} />}
          {bats && <Stat name="Highest" value={highest(total)} />}
          {bats && <Stat name="Strike rate" value={strikeRate(total)} />}
          {bowls && <Stat name="Wickets" value={total.wickets} />}
          {bowls && <Stat name="Economy" value={economy(total)} />}
          {!bowls && <Stat name="Catches" value={total.catches} />}
        </dl>
      </PageHead>
      <PageBody>
        {bats && (
          <Panel title="Batting">
            <LeagueTable
              label="Batting by league"
              columns={['Mat', 'Inns', 'Runs', 'HS', 'Avg', 'SR', '50s', '100s', '4s', '6s']}
              rows={[...leagues.filter((row) => row.innings > 0), ...totalOf(leagues, total)].map((row) => ({
                ...rowTitle(row),
                cells: [row.matches, row.innings, row.runs, highest(row), battingAverage(row), strikeRate(row), row.fifties, row.hundreds, row.fours, row.sixes],
              }))}
            />
          </Panel>
        )}
        {bowls && (
          <Panel title="Bowling">
            <LeagueTable
              label="Bowling by league"
              columns={['Mat', 'Overs', 'Runs', 'Wkts', 'Best', 'Avg', 'Econ']}
              rows={[...leagues.filter((row) => row.ballsBowled > 0), ...totalOf(leagues, total)].map((row) => ({
                ...rowTitle(row),
                cells: [row.matches, oversOf(row.ballsBowled), row.conceded, row.wickets, best(row), bowlingAverage(row), economy(row)],
              }))}
            />
          </Panel>
        )}
        <Panel title="Latest matches">
          <ul className="divide-y divide-line">
            {recent.map((match) => (
              <li key={match.matchId}>
                <a href={matchLink(match.matchId)} className="flex items-center justify-between gap-4 px-4 py-3 -outline-offset-3! hover:bg-page">
                  <span className="min-w-0">
                    <span className="block font-semibold">v {match.opponent}</span>
                    <span className="block text-sm text-muted">
                      {dateOf(match.playedOn)}, for {match.team}
                    </span>
                  </span>
                  <span className="shrink-0 text-right font-score text-lg leading-snug font-semibold tabular-nums">
                    {match.batting && (
                      <span className="block">
                        {match.batting.runs}
                        {!match.batting.isOut && '*'} ({match.batting.balls})
                      </span>
                    )}
                    {match.bowling && (
                      <span className="block">
                        {match.bowling.wickets}/{match.bowling.runs} ({oversOf(match.bowling.balls)} ov)
                      </span>
                    )}
                    {!match.batting && !match.bowling && <span className="text-base font-medium text-muted">Did not bat or bowl</span>}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Panel>
      </PageBody>
    </>
  );
}

type Row = Figures & Partial<Player['leagues'][number]>;

const totalOf = (leagues: Player['leagues'], total: Figures): Row[] => (leagues.length > 1 ? [total] : []);

function rowTitle({ league, leagueName, first, last }: Row) {
  if (!league) return { title: 'All leagues', href: null, note: '' };
  const [from, to] = [first!.slice(0, 4), last!.slice(0, 4)];
  return { title: leagueName!, href: leagueLink(league), note: from === to ? from : `${from} to ${to}` };
}

function Stat({ name, value }: { name: string; value: string | number }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-sm">{name}</dt>
      <dd className="font-display text-4xl tabular-nums">{value}</dd>
    </div>
  );
}

function LeagueTable({ label, columns, rows }: { label: string; columns: string[]; rows: { title: string; href: string | null; note: string; cells: (string | number)[] }[] }) {
  return (
    // Focusable, so that the keyboard can scroll it on a narrow screen.
    <div className="overflow-x-auto pb-3 -outline-offset-2!" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full text-sm">
        <thead className="border-y border-line bg-page text-muted">
          <tr>
            <th scope="col" className="py-2 pl-4 text-left font-medium">
              League
            </th>
            {columns.map((name) => (
              <th key={name} scope="col" className="px-2 py-2 text-right font-medium last:pr-4">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(({ title, href, note, cells }) => (
            <tr key={title} className={href ? '' : 'font-semibold'}>
              <th scope="row" className="min-w-36 py-2 pl-4 text-left font-medium">
                {href ? (
                  <a href={href} className="underline decoration-line underline-offset-4 hover:decoration-ink">
                    {title}
                  </a>
                ) : (
                  title
                )}
                {note && <span className="block font-normal text-muted">{note}</span>}
              </th>
              {cells.map((cell, i) => (
                <td key={i} className="px-2 py-2 text-right align-top tabular-nums last:pr-4">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
