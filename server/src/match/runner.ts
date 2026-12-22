import type pg from 'pg';
import { DEMO_MATCH_ID, type MatchService } from './service.js';

const LEADER_LOCK = 727_002;
const RETRY_MS = 1000;

interface Logger {
  info(message: string): void;
  error(error: unknown, message: string): void;
}

/**
 * Keeps the demo match going. Every server runs this, but only the one holding the Postgres lock
 * bowls. If that server stops, its connection closes, the lock frees and another takes over.
 */
export function startDemo(options: { pool: pg.Pool; service: MatchService; intervalMs: number; log: Logger }) {
  const { pool, service, intervalMs, log } = options;
  const stopping = new AbortController();
  const stopped = () => stopping.signal.aborted;

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      if (stopped()) return resolve();
      const done = () => {
        clearTimeout(timer);
        stopping.signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      stopping.signal.addEventListener('abort', done);
    });

  async function lead(client: pg.PoolClient) {
    let lost = false;
    const onError = () => (lost = true);
    client.on('error', onError);
    try {
      const { rows } = await client.query<{ leader: boolean }>('select pg_try_advisory_lock($1) as leader', [LEADER_LOCK]);
      if (!rows[0]!.leader) return;
      log.info('This server is now bowling the demo match');
      let due = Date.now();
      while (!stopped() && !lost) {
        await service.bowl(DEMO_MATCH_ID);
        // Aim for fixed times, so slow writes don't add up. After a long stall, start afresh.
        due = Math.max(due + intervalMs, Date.now());
        await sleep(due - Date.now());
      }
    } finally {
      client.off('error', onError);
      // Closing the connection, rather than returning it to the pool, always frees the lock.
      client.release(true);
    }
  }

  const running = (async () => {
    while (!stopped()) {
      try {
        await lead(await pool.connect());
      } catch (error) {
        log.error(error, 'The demo match was interrupted and will resume');
      }
      await sleep(RETRY_MS);
    }
  })();

  return {
    async stop() {
      stopping.abort();
      await running;
    },
  };
}
