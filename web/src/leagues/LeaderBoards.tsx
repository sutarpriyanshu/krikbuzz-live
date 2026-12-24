import type { Leader, Leaders } from '@leagues/types';
import { playerLink } from '../app/route';
import { matchCount } from './format';
import { Avatar } from './PlayerPhoto';

/** The players with the most runs, wickets, hundreds and sixes. */
export function LeaderBoards({ leaders, note }: { leaders: Leaders; note?: string }) {
  const boards: [string, Leader[]][] = [
    ['Most runs', leaders.runs],
    ['Most wickets', leaders.wickets],
    ['Most hundreds', leaders.hundreds],
    ['Most sixes', leaders.sixes],
  ];
  if (leaders.runs.length === 0) return <p className="px-4 py-10 text-center text-muted">Nobody has figures here yet.</p>;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 md:gap-x-6 md:px-4">
      {note && <p className="px-4 pt-4 text-sm text-muted md:col-span-2 md:px-0">{note}</p>}
      {boards
        .filter(([, board]) => board.length > 0)
        .map(([title, board]) => (
          <section key={title} aria-label={title} className="pt-4 pb-2">
            <h3 className="title px-4 pb-1 md:px-0">{title}</h3>
            <ol className="divide-y divide-line">
              {board.map((leader, i) => (
                <li key={leader.playerId}>
                  <a href={playerLink(leader.playerId)} className="flex items-center gap-3 px-4 py-2 -outline-offset-3! hover:bg-raised md:px-1">
                    <span className={`w-7 shrink-0 text-center font-display ${i === 0 ? 'text-3xl' : 'text-xl text-muted'}`}>{i + 1}</span>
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
