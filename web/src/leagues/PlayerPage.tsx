import type { CareerRow, Format, Photo, Player } from '@leagues/types';
import { leagueLink, matchLink } from '../app/route';
import { usePageColours } from '../app/teams';
import { battingAverage, best, bowlingAverage, dateOf, economy, highest, lengthOf, oversOf, strikeRate } from './format';
import { isInternational, MISSING_NOTE, PageBody, PageHead, Panel, Waiting } from './parts';
import { PlayerPhoto } from './PlayerPhoto';
import { roleOf } from './RankingsPage';
import { useLoad } from './useLoad';

export function PlayerPage({ id }: { id: string }) {
  usePageColours();
  const loaded = useLoad<{ player: Player }>(`/api/players/${encodeURIComponent(id)}`);
  if (!loaded.data) return <Waiting of="The player" loaded={loaded} />;
  const { name, teams, total, career, recent, photo, rankings } = loaded.data.player;
  const bats = total.innings > 0;
  const bowls = total.ballsBowled > 0;
  return (
    <>
      <PageHead back={{ href: '#/leagues', label: 'All cricket' }} title={name} aside={<PlayerCard name={name} team={teams[0] ?? ''} photo={photo} />}>
        {rankings.length > 0 && (
          <ul aria-label="ICC rankings" className="mt-3 mb-3 flex flex-wrap gap-2">
            {rankings.map((ranking) => (
              <li key={roleOf(ranking)} className="rounded-md bg-mustard px-2.5 py-1 font-score text-lg font-semibold text-[#1f1811]">
                No. {ranking.rank} {roleOf(ranking)}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-muted">Has played for {teams.join(', ')}</p>
        <dl className="mt-5 grid grid-cols-3 gap-x-4 gap-y-4">
          <Stat name="Matches" value={total.matches} />
          {bats && <Stat name="Runs" value={total.runs} />}
          {bats && <Stat name="Highest" value={highest(total)} />}
          {bats && <Stat name="Hundreds" value={total.hundreds} />}
          {bowls && <Stat name="Wickets" value={total.wickets} />}
          {bowls && <Stat name="Best bowling" value={best(total)} />}
          {!bowls && <Stat name="Catches" value={total.catches} />}
        </dl>
      </PageHead>
      <PageBody>
        {bats && (
          <Panel title="Batting">
            <CareerTable
              label="Batting by competition"
              columns={['Mat', 'Inns', 'Runs', 'HS', 'Avg', 'SR', '50s', '100s', '4s', '6s']}
              career={career}
              isShown={(row) => row.innings > 0}
              cellsOf={(row) => [row.matches, row.innings, row.runs, highest(row), battingAverage(row), strikeRate(row), row.fifties, row.hundreds, row.fours, row.sixes]}
            />
          </Panel>
        )}
        {bowls && (
          <Panel title="Bowling">
            <CareerTable
              label="Bowling by competition"
              columns={['Mat', 'Overs', 'Runs', 'Wkts', 'Best', 'Avg', 'Econ', '5w']}
              career={career}
              isShown={(row) => row.ballsBowled > 0}
              cellsOf={(row) => [row.matches, oversOf(row.ballsBowled), row.conceded, row.wickets, best(row), bowlingAverage(row), economy(row), row.fiveWickets]}
            />
          </Panel>
        )}
        {career[0]?.title === 'International' && (
          <p className="px-4 text-sm text-muted md:px-0">Tournament matches also count in the international figures. {MISSING_NOTE}</p>
        )}
        <Panel title="Latest matches">
          <ul className="divide-y divide-line">
            {recent.map((match) => (
              <li key={match.matchId}>
                <a href={matchLink(match.matchId)} className="flex items-center justify-between gap-4 px-4 py-3 -outline-offset-3! hover:bg-page">
                  <span className="min-w-0">
                    <span className="block font-semibold">v {match.opponent}</span>
                    <span className="block text-sm text-muted">
                      {[isInternational(match.format) && match.format, dateOf(match.playedOn), match.contest].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-right font-score text-lg leading-snug font-semibold tabular-nums">
                    {match.batting.length > 0 && (
                      <span className="block">{match.batting.map(({ runs, balls, isOut }) => `${runs}${isOut ? '' : '*'} (${balls})`).join(' & ')}</span>
                    )}
                    {match.bowling.length > 0 && (
                      <span className="block">{match.bowling.map(({ wickets, runs, balls }) => `${wickets}/${runs} (${bowled(balls, match.format)})`).join(' & ')}</span>
                    )}
                    {match.batting.length + match.bowling.length === 0 && <span className="text-base font-medium text-muted">Did not bat or bowl</span>}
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

/** Looks like an old trading card. */
function PlayerCard({ name, team, photo }: { name: string; team: string; photo: Photo | null }) {
  // A wide photo is shown whole, because the player can stand anywhere in it.
  const isWide = photo !== null && photo.ratio > 1;
  return (
    <figure className={`mx-auto shrink-0 sm:mx-0 ${isWide ? 'w-64 md:w-80' : 'w-48 md:w-60'}`}>
      <div className="-rotate-2 rounded-xl border-2 border-[#1f1811] bg-[#fffaf0] p-2.5 text-[#1f1811] shadow-[5px_5px_0_#1f1811]">
        <PlayerPhoto
          name={name}
          src={photo?.url ?? null}
          ratio={isWide ? photo.ratio : 4 / 5}
          className="w-full rounded-md border-2 border-[#1f1811]"
          initialsSize="text-8xl"
        />
        <span className="block truncate pt-2 text-center font-score text-xl leading-tight font-semibold uppercase">{team}</span>
      </div>
      {photo && (
        <figcaption className="mt-4 text-sm text-muted">
          Photo:{' '}
          <a href={photo.page} target="_blank" rel="noreferrer" className="break-words underline underline-offset-2">
            {photo.author}
          </a>
          ,{' '}
          {photo.licenceUrl ? (
            <a href={photo.licenceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              {photo.licence}
            </a>
          ) : (
            photo.licence
          )}
        </figcaption>
      )}
    </figure>
  );
}

const bowled = (balls: number, format: Format) => (format === 'The Hundred' ? lengthOf(balls, 5) : `${oversOf(balls)} ov`);

const yearsOf = ({ first, last }: CareerRow) => {
  const [from, to] = [first.slice(0, 4), last.slice(0, 4)];
  return from === to ? from : `${from} to ${to}`;
};

function Stat({ name, value }: { name: string; value: string | number }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-sm">{name}</dt>
      <dd className="font-display text-4xl tabular-nums">{value}</dd>
    </div>
  );
}

interface CareerTableProps {
  label: string;
  columns: string[];
  career: Player['career'];
  isShown: (row: CareerRow) => boolean;
  cellsOf: (row: CareerRow) => (string | number)[];
}

function CareerTable({ label, columns, career, isShown, cellsOf }: CareerTableProps) {
  const groups = career.map(({ title, rows }) => ({ title, rows: rows.filter(isShown) })).filter(({ rows }) => rows.length > 0);
  return (
    // Focusable, so that the keyboard can scroll it on a narrow screen.
    <div className="overflow-x-auto pb-3 -outline-offset-2!" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full text-sm">
        <thead className="border-y border-line bg-page text-muted">
          <tr>
            <th scope="col" className="py-2 pl-4 text-left font-medium">
              Competition
            </th>
            {columns.map((name) => (
              <th key={name} scope="col" className="px-2 py-2 text-right font-medium last:pr-4">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map(({ title, rows }) => (
          <tbody key={title} className="divide-y divide-line border-b border-line">
            <tr>
              <th scope="rowgroup" colSpan={columns.length + 1} className="pt-4 pb-1 pl-4 text-left font-score text-lg font-semibold">
                {title}
              </th>
            </tr>
            {rows.map((row) => (
              <tr key={row.name}>
                <th scope="row" className="min-w-36 py-2 pl-4 text-left font-medium">
                  {row.league ? (
                    <a href={leagueLink(row.league)} className="underline decoration-line underline-offset-4 hover:decoration-ink">
                      {row.name}
                    </a>
                  ) : (
                    row.name
                  )}
                  <span className="block font-normal text-muted">{yearsOf(row)}</span>
                </th>
                {cellsOf(row).map((cell, i) => (
                  <td key={columns[i]} className="px-2 py-2 text-right align-top tabular-nums last:pr-4">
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
