import type { RankingBoard, RankingKind, RankingRow, Rankings } from '@leagues/types';
import { playerLink, rankingsLink } from '../app/route';
import { leagueColours, usePageColours } from '../app/teams';
import { dateOf } from './format';
import { Choice, PageBody, PageHead, Panel, Waiting } from './parts';
import { Avatar, PlayerPhoto } from './PlayerPhoto';
import { useLoad } from './useLoad';

const TITLES: Record<RankingKind, string> = { teams: 'Teams', batters: 'Batters', bowlers: 'Bowlers', allRounders: 'All-rounders' };
const ROLES: Record<RankingKind, string> = { teams: 'team', batters: 'batter', bowlers: 'bowler', allRounders: 'all-rounder' };

/** Such as "ODI batter". */
export const roleOf = ({ kind, format }: Pick<RankingBoard, 'kind' | 'format'>) => `${format} ${ROLES[kind]}`;

/** The first five of every ICC ranking. */
export function RankingsPage({ women, format }: { women: boolean; format: string | null }) {
  usePageColours(leagueColours(undefined, 'Test'));
  const loaded = useLoad<Rankings>('/api/rankings');
  if (!loaded.data) return <Waiting of="The rankings" loaded={loaded} />;
  const { asOf, url, boards } = loaded.data;
  const ofGender = boards.filter((board) => board.isWomens === women);
  // The ICC has no women's Test rankings.
  const formats = [...new Set(ofGender.map((board) => board.format))];
  const chosen = formats.find((name) => name === format) ?? formats[0]!;
  return (
    <>
      <PageHead back={{ href: '#/leagues', label: 'All cricket' }} title="ICC rankings">
        <div className="mt-4 flex flex-wrap gap-3">
          <Choice
            label="Cricket"
            value={women ? 'Women' : 'Men'}
            options={['Men', 'Women']}
            onChoose={(value) => (location.hash = rankingsLink({ women: value === 'Women', format: chosen }))}
          />
          <Choice label="Format" value={chosen} options={formats} onChoose={(value) => (location.hash = rankingsLink({ women, format: value }))} />
        </div>
      </PageHead>
      <PageBody>
        <p className="px-1 text-muted md:px-0">
          The first five as of {dateOf(asOf)}. The{' '}
          <a href={url} target="_blank" rel="noreferrer" className="text-ink underline underline-offset-4">
            ICC's own page
          </a>{' '}
          has the full lists, and changes them once a week.
        </p>
        <div className="grid items-start gap-6 md:grid-cols-2">
          {ofGender
            .filter((board) => board.format === chosen)
            .map((board) => (
              <Panel key={board.kind} title={TITLES[board.kind]}>
                <ol className="divide-y divide-line">
                  {board.rows.map((row) => (
                    <Ranked key={row.name} row={row} />
                  ))}
                </ol>
              </Panel>
            ))}
        </div>
      </PageBody>
    </>
  );
}

function Ranked({ row: { rank, name, rating, player } }: { row: RankingRow }) {
  const isFirst = rank === 1;
  const content = (
    <>
      <span className={`w-7 shrink-0 text-center font-display ${isFirst ? 'text-4xl' : 'text-xl text-muted'}`}>{rank}</span>
      {!player && <TeamCode name={name} />}
      {player && isFirst && <PlayerPhoto name={name} src={player.photo} className="size-20 rounded-lg border-2 border-edge" initialsSize="text-3xl" />}
      {player && !isFirst && <Avatar name={name} src={player.photo} />}
      <span className="min-w-0 flex-1">
        <span className={`block ${isFirst ? 'font-display text-2xl leading-tight' : 'truncate font-semibold'}`}>{name}</span>
        {player && <span className="block text-sm text-muted">{player.country}</span>}
      </span>
      <span className="shrink-0 font-display text-2xl tabular-nums">{rating}</span>
    </>
  );
  const look = 'flex items-center gap-3 px-4 py-2.5';
  return (
    <li>
      {player?.id ? (
        <a href={playerLink(player.id)} className={`${look} -outline-offset-3! hover:bg-page`}>
          {content}
        </a>
      ) : (
        <div className={look}>{content}</div>
      )}
    </li>
  );
}

/** Such as IND or NZ. */
function TeamCode({ name }: { name: string }) {
  const words = name.split(' ');
  const code = words.length > 1 ? words.map((word) => word[0]).join('') : name.slice(0, 3);
  return (
    <span
      aria-hidden="true"
      className="flex size-12 shrink-0 items-center justify-center rounded-lg border-2 border-edge bg-mustard font-score text-lg font-semibold text-[#1f1811] uppercase"
    >
      {code}
    </span>
  );
}

/** Trading cards of the best batters and bowlers in the world. */
export function NumberOnes() {
  const { data } = useLoad<Rankings>('/api/rankings');
  if (!data) return null;
  const cards = data.boards.flatMap((board) => {
    const row = board.rows[0]!;
    return (board.kind === 'batters' || board.kind === 'bowlers') && row.player ? [{ board, row, player: row.player }] : [];
  });
  // Photos first, because the row is wider than the screen.
  cards.sort((a, b) => Number(Boolean(b.player.photo)) - Number(Boolean(a.player.photo)));
  return (
    <Panel id="rankings" title="World number ones">
      <ul className="flex gap-4 overflow-x-auto px-4 pt-1 pb-4">
        {cards.map(({ board, row, player }) => (
          <li key={`${roleOf(board)} ${board.isWomens}`} className="w-36 shrink-0">
            <a
              href={player.id ? playerLink(player.id) : rankingsLink({ women: board.isWomens, format: board.format })}
              className="block h-full overflow-hidden rounded-lg border-2 border-edge bg-page hover:brightness-95"
            >
              <PlayerPhoto name={row.name} src={player.photo} className="h-36 w-full border-b-2 border-edge" initialsSize="text-6xl" />
              <span className="block px-2.5 py-2">
                <span className="block font-display text-lg leading-tight">{row.name}</span>
                <span className="mt-1 block text-sm leading-snug text-muted">
                  {board.isWomens ? "Women's" : "Men's"} {roleOf(board)}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <a href={rankingsLink()} className="flex min-h-12 items-center border-t border-line px-4 font-semibold underline underline-offset-4 -outline-offset-3!">
        All ICC rankings, teams and players
      </a>
    </Panel>
  );
}
