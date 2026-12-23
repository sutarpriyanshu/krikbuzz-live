import { useCallback, useEffect, useState } from 'react';
import { request } from '../api';
import { plural } from '../feed/describe';
import type { Leaderboard } from '../feed/types';

type Scope = 'match' | 'all';
const SCOPES: { scope: Scope; label: string }[] = [
  { scope: 'match', label: 'This match' },
  { scope: 'all', label: 'All matches' },
];

interface Props {
  matchId: string;
  loop: number;
  /** The latest leaderboard for this match, sent by the server after every over. */
  pushed: Leaderboard | null;
  userId: string | undefined;
}

export function LeaderboardPanel({ matchId, loop, pushed, userId }: Props) {
  const [scope, setScope] = useState<Scope>('match');
  return (
    <div>
      <div role="group" aria-label="Which matches to count" className="flex gap-2 px-4 pt-3">
        {SCOPES.map(({ scope: option, label }) => (
          <button
            key={option}
            aria-pressed={scope === option}
            onClick={() => setScope(option)}
            className="button-quiet aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-page"
          >
            {label}
          </button>
        ))}
      </div>
      <Table key={scope} {...{ matchId, loop, pushed, userId, scope }} />
    </div>
  );
}

function Table({ matchId, loop, pushed, userId, scope }: Props & { scope: Scope }) {
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setBoard(await request<Leaderboard>(`/api/matches/${matchId}/leaderboard?scope=${scope}`));
    } catch (err) {
      setError((err as Error).message);
    }
  }, [matchId, scope]);

  useEffect(() => void load(), [load, userId]);

  useEffect(() => {
    if (!pushed) return;
    // Everyone is sent the same top 100 for this match. Fans who want more ask for it, spread out so
    // that they don't all ask at once.
    const hasEverything = scope === 'match' && (!userId || pushed.leaderboard.some((e) => e.userId === userId));
    if (hasEverything) return setBoard(pushed);
    const timer = setTimeout(load, Math.random() * 2000);
    return () => clearTimeout(timer);
  }, [pushed, scope, userId, load]);

  if (!board && error) {
    return (
      <div role="alert" className="px-4 py-8 text-center">
        <p className="text-muted">{error}</p>
        <button onClick={load} className="button-quiet mt-3">
          Try again
        </button>
      </div>
    );
  }
  if (!board) return <p role="status" className="px-4 py-8 text-center text-muted">Loading the leaderboard…</p>;

  const entries = scope === 'match' && board.loop !== loop ? [] : board.leaderboard;
  if (entries.length === 0) {
    return <p className="px-4 py-8 text-center text-muted">Nobody has predicted an over yet. Be the first.</p>;
  }
  return (
    <ol className="divide-y divide-line pt-2">
      {entries.map((entry) => (
        <li
          key={entry.userId}
          className={`flex items-center gap-3 px-4 py-3 ${entry.userId === userId ? 'on-team bg-team font-semibold text-ink' : ''}`}
        >
          <span className={`w-10 shrink-0 text-center font-display tabular-nums ${entry.rank <= 3 ? 'text-4xl' : 'text-xl text-muted'}`}>{entry.rank}</span>
          <span className="min-w-0 flex-1 truncate">
            {entry.name}
            {entry.userId === userId && ' (you)'}
            <span className="block text-sm font-normal text-muted">{entry.exact} exactly right</span>
          </span>
          <span className="shrink-0 font-score text-xl font-semibold tabular-nums">{plural(entry.points, 'point')}</span>
        </li>
      ))}
    </ol>
  );
}
