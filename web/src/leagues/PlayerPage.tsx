import type { CareerRow, Format, Photo, Player } from '@leagues/types';
import { Fragment } from 'react';
import { leagueLink, matchLink, teamLink } from '../app/route';
import { Crest } from '../components/Crest';
import { Figure } from '../components/Figure';
import { battingAverage, best, bowlingAverage, dateOf, economy, highest, lengthOf, oversOf, strikeRate } from './format';
import { isInternational, MISSING_NOTE, PageBody, PageHead, Panel, TextLink, Waiting, WideTable } from './parts';
import { PlayerPhoto } from './PlayerPhoto';
import { roleOf } from './RankingsPage';
import { useLoad } from './useLoad';

export function PlayerPage({ id }: { id: string }) {
  const loaded = useLoad<{ player: Player }>(`/api/players/${encodeURIComponent(id)}`);
  if (!loaded.data) return <Waiting of="The player" loaded={loaded} />;
  const { name, teams, total, career, recent, photo, rankings, isWomens } = loaded.data.player;
  const bats = total.innings > 0;
  const bowls = total.ballsBowled > 0;
  return (
    <>
      <PageHead back={{ href: '#/leagues', label: 'World Cricket' }} title={name} aside={<PlayerCard name={name} team={teams[0] ?? ''} photo={photo} />}>
        {rankings.length > 0 && (
          <ul aria-label="ICC rankings" className="mt-3 mb-3 flex flex-wrap gap-2">
            {rankings.map((ranking) => (
              <li key={roleOf(ranking)} className="pill">
                No. {ranking.rank} {roleOf(ranking)}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2">
          Has played for{' '}
          {teams.map((team, i) => (
            <Fragment key={team}>
              {i > 0 && ', '}
              <a href={teamLink(team, { women: isWomens })} className="whitespace-nowrap underline underline-offset-4">
                {team}
              </a>
            </Fragment>
          ))}
        </p>
        <dl className="card mt-4 grid max-w-2xl grid-cols-3 gap-4 p-4">
          <Figure name="Matches">
              {total.matches}
            </Figure>
          {bats && <Figure name="Runs">
              {total.runs}
            </Figure>}
          {bats && <Figure name="Highest">
              {highest(total)}
            </Figure>}
          {bats && <Figure name="Hundreds">
              {total.hundreds}
            </Figure>}
          {bowls && <Figure name="Wickets">
              {total.wickets}
            </Figure>}
          {bowls && <Figure name="Best bowling">
              {best(total)}
            </Figure>}
          {!bowls && <Figure name="Catches">
              {total.catches}
            </Figure>}
        </dl>
      </PageHead>
      <PageBody>
        {bats && (
          <Panel title="Batting">
            <CareerTable
              label="Batting by competition"
              columns={['Mat', 'Inns', 'Runs', 'HS', 'Avg', 'SR', '50s', '100s', '4s', '6s']}
              main={['Mat', 'Runs', 'Avg', 'SR']}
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
              main={['Mat', 'Wkts', 'Avg', 'Econ']}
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
                <a href={matchLink(match.matchId)} className="flex items-center justify-between gap-4 px-4 py-3 -outline-offset-3! hover:bg-raised">
                  <span className="min-w-0">
                    <span className="block font-semibold">v {match.opponent}</span>
                    <span className="block text-sm text-muted">
                      {[isInternational(match.format) && match.format, dateOf(match.playedOn), match.contest].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-base leading-snug font-semibold tabular-nums">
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

function PlayerCard({ name, team, photo }: { name: string; team: string; photo: Photo | null }) {
  // A wide photo is shown whole, because the player can stand anywhere in it.
  const isWide = photo !== null && photo.ratio > 1;
  return (
    <figure className={`shrink-0 ${isWide ? 'w-40 sm:w-64 md:w-80' : 'w-32 sm:w-44 md:w-60'}`}>
      <div className="overflow-hidden rounded-xl bg-accent text-on-accent">
        <PlayerPhoto name={name} src={photo?.url ?? null} ratio={isWide ? photo.ratio : 4 / 5} className="w-full" initialsSize="text-6xl sm:text-8xl" />
        <span className="flex items-center gap-2 p-2 sm:gap-2.5 sm:p-2.5">
          <Crest team={team} className="size-7" />
          <span className="min-w-0 truncate text-sm leading-tight font-bold sm:text-xl">{team}</span>
        </span>
      </div>
      {photo && (
        <figcaption className="mt-1.5 text-xs sm:text-sm">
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

interface CareerTableProps {
  label: string;
  columns: string[];
  main: string[];
  career: Player['career'];
  isShown: (row: CareerRow) => boolean;
  cellsOf: (row: CareerRow) => (string | number)[];
}

function CareerTable({ label, columns, main, career, isShown, cellsOf }: CareerTableProps) {
  const groups = career.map(({ title, rows }) => ({ title, rows: rows.filter(isShown) })).filter(({ rows }) => rows.length > 0);
  return (
    <WideTable
      label={label}
      columns={['Competition', ...columns]}
      main={main}
      groups={groups.map(({ title, rows }) => ({
        title,
        rows: rows.map((row) => ({
          key: row.name,
          title: row.league ? <TextLink href={leagueLink(row.league)}>{row.name}</TextLink> : row.name,
          note: yearsOf(row),
          cells: cellsOf(row),
        })),
      }))}
    />
  );
}
