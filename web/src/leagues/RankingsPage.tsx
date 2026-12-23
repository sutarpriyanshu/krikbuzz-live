import type { RankingBoard, RankingKind, RankingRow, Rankings } from '@leagues/types';
import { playerLink, rankingsLink, teamLink } from '../app/route';
import { leagueColours, usePageColours } from '../app/teams';
import { Crest } from '../components/Crest';
import { dateOf } from './format';
import { Choice, MoreLink, PageBody, PageHead, Panel, Waiting } from './parts';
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
        <div className="grid items-start gap-4 md:grid-cols-2 md:gap-6">
          {ofGender
            .filter((board) => board.format === chosen)
            .map((board) => (
              <Panel key={board.kind} title={TITLES[board.kind]}>
                <ol className="divide-y divide-line">
                  {board.rows.map((row) => (
                    <Ranked key={row.name} row={row} isWomens={women} />
                  ))}
                </ol>
              </Panel>
            ))}
        </div>
      </PageBody>
    </>
  );
}

function Ranked({ row: { rank, name, rating, player }, isWomens }: { row: RankingRow; isWomens: boolean }) {
  const isFirst = rank === 1;
  const content = (
    <>
      <span className={`w-7 shrink-0 text-center font-display ${isFirst ? 'text-4xl' : 'text-xl text-muted'}`}>{rank}</span>
      {!player && <Crest team={name} className={isFirst ? 'h-16 w-15' : 'h-11 w-10'} />}
      {player && isFirst && <PlayerPhoto name={name} src={player.photo} className="size-20 rounded-xl" initialsSize="text-3xl" />}
      {player && !isFirst && <Avatar name={name} src={player.photo} />}
      <span className="min-w-0 flex-1">
        <span className={`block ${isFirst ? 'font-display text-2xl leading-tight' : 'truncate font-semibold'}`}>{name}</span>
        {player && <span className="block text-sm text-muted">{player.country}</span>}
      </span>
      <span className="shrink-0 font-display text-2xl tabular-nums">{rating}</span>
    </>
  );
  const look = 'flex items-center gap-3 px-4 py-2.5';
  const href = player ? player.id && playerLink(player.id) : teamLink(name, { women: isWomens });
  return (
    <li>
      {href ? (
        <a href={href} className={`${look} -outline-offset-3! hover:bg-page`}>
          {content}
        </a>
      ) : (
        <div className={look}>{content}</div>
      )}
    </li>
  );
}

/** The best batters and bowlers in the world. */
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
              className="block h-full overflow-hidden rounded-xl bg-page hover:outline-2 hover:outline-ink"
            >
              <PlayerPhoto name={row.name} src={player.photo} className="h-36 w-full" initialsSize="text-6xl" />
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
      <MoreLink href={rankingsLink()}>All ICC rankings, teams and players</MoreLink>
    </Panel>
  );
}
