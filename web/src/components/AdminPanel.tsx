import type { ForcedEvent } from '@cricket/simulator';
import { useState } from 'react';
import { request } from '../api';
import { plural } from '../feed/describe';

const EVENTS: Record<ForcedEvent, string> = {
  dot: 'Dot ball',
  single: '1 run',
  four: 'Four',
  six: 'Six',
  wicket: 'Wicket',
  wide: 'Wide',
  noBall: 'No-ball',
};

const buttonStyle = 'rounded-lg border border-line px-3 py-2 text-sm font-medium hover:border-ink aria-disabled:opacity-60';

/** For showing the app to someone: bowls a chosen ball, and clears the accounts left by live tests. */
export function AdminPanel({ matchId }: { matchId: string }) {
  const [status, setStatus] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [found, setFound] = useState<number | null>(null);

  async function run(action: () => Promise<string>) {
    if (isBusy) return;
    setIsBusy(true);
    try {
      setStatus(await action());
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setIsBusy(false);
    }
  }

  const bowl = (event: ForcedEvent) =>
    run(async () => {
      await request(`/api/matches/${matchId}/simulate`, { event });
      return `Bowled: ${EVENTS[event].toLowerCase()}.`;
    });
  const find = () =>
    run(async () => {
      const { count } = await request<{ count: number }>('/api/admin/test-accounts');
      setFound(count || null);
      return count ? '' : 'There are no test accounts.';
    });
  const remove = () =>
    run(async () => {
      const { deleted } = await request<{ deleted: number }>('/api/admin/test-accounts/delete', {});
      setFound(null);
      return `Deleted ${plural(deleted, 'test account')}.`;
    });

  return (
    <div className="space-y-6 p-4">
      <section aria-labelledby="bowl-heading">
        <h2 id="bowl-heading" className="font-semibold">
          Bowl a ball now
        </h2>
        <p className="mt-1 text-sm text-muted">Every fan sees it at once. A wicket also sends the alerts.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(EVENTS).map(([event, name]) => (
            <button key={event} onClick={() => bowl(event as ForcedEvent)} aria-disabled={isBusy} className={buttonStyle}>
              {name}
            </button>
          ))}
        </div>
      </section>
      <section aria-labelledby="test-heading">
        <h2 id="test-heading" className="font-semibold">
          Test accounts
        </h2>
        <p className="mt-1 text-sm text-muted">
          Live test runs leave accounts named "Test Fan" at example.com. Only those over an hour old are deleted, never a real fan.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {found === null ? (
            <button onClick={find} aria-disabled={isBusy} className={buttonStyle}>
              Look for test accounts
            </button>
          ) : (
            <>
              <button onClick={remove} aria-disabled={isBusy} className={`${buttonStyle} border-leather text-leather`}>
                Delete {plural(found, 'account')}, with their predictions and messages
              </button>
              <button onClick={() => setFound(null)} className={buttonStyle}>
                Keep them
              </button>
            </>
          )}
        </div>
      </section>
      <p role="status" className="min-h-5 text-sm">
        {status}
      </p>
    </div>
  );
}
