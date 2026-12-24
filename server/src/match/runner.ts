import type pg from 'pg';
import { ApiError } from '../errors.js';
import type { SuperLeague } from '../superLeague/service.js';
import { DEMO_MATCH_ID, type MatchService } from './service.js';

const LEADER_LOCK = 727_002;
const RETRY_MS = 1000;

interface Logger {
  info(message: string): void;
  error(error: unknown, message: string): void;
}

interface League {
  service: SuperLeague;
  /** Between two balls of the same match. */
  intervalMs: number;
}

/**
 * Keeps the demo match and the Super League going. Every server runs this, but only the one holding
 * the Postgres lock bowls. If that server stops, its connection closes, the lock frees and another
 * takes over.
 */
export function startBowling(options: { pool: pg.Pool; service: MatchService; intervalMs: number; league?: League; log: Logger }) {
  const { pool, service, intervalMs, league, log } = options;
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

  /** Repeats a step at fixed times, so slow writes don't add up. After a long stall, starts afresh. */
  async function pace(isLeader: () => boolean, step: () => Promise<number>) {
    let due = Date.now();
    while (!stopped() && isLeader()) {
      const wait = await step();
      due = Math.max(due + wait, Date.now());
      await sleep(due - Date.now());
    }
  }

  const bowlDemo = async () => {
    await service.bowl(DEMO_MATCH_ID);
    return intervalMs;
  };

  /** Takes one ball in each live match in turn, spread evenly, so they never all write at once. */
  function bowlLeague({ service: superLeague, intervalMs }: League) {
    let round: string[] = [];
    let gap = intervalMs;
    return async () => {
      try {
        if (round.length === 0) {
          round = await superLeague.liveMatches();
          if (round.length === 0) return intervalMs;
          gap = intervalMs / round.length;
        }
        const id = round.shift()!;
        await service.bowl(id).catch((error) => {
          if (error instanceof ApiError && error.code === 'match_over') return superLeague.settle(id);
          throw error;
        });
        return gap;
      } catch (error) {
        // The demo match must go on, whatever happens here.
        log.error(error, 'The Super League was interrupted and will resume');
        round = [];
        return RETRY_MS;
      }
    };
  }

  async function lead(client: pg.PoolClient) {
    let lost = false;
    const onError = () => (lost = true);
    client.on('error', onError);
    try {
      const { rows } = await client.query<{ leader: boolean }>('select pg_try_advisory_lock($1) as leader', [LEADER_LOCK]);
      if (!rows[0]!.leader) return;
      log.info('This server is now bowling');
      const isLeader = () => !lost;
      const extra = league && pace(isLeader, bowlLeague(league));
      try {
        await pace(isLeader, bowlDemo);
      } finally {
        // The lock may only be freed once this server has stopped bowling everywhere.
        lost = true;
        await extra;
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
