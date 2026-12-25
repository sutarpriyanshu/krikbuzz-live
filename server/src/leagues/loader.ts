import { setImmediate as breathe } from 'node:timers/promises';
import { buffer } from 'node:stream/consumers';
import { eq, getTableColumns, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type pg from 'pg';
import yauzl from 'yauzl';
import type { Db } from '../db/client.js';
import { leagueLoads, leagueMatches, leaguePerformances, leaguePlayers, playerNames } from '../db/schema.js';
import { SOURCES, leagueById, type Source } from './leagues.js';
import { loadPhotos } from './photos.js';
import { readMatch } from './scorecard.js';

const LOAD_LOCK = 727_003;
const HOUR = 3_600_000;
const START_AFTER_MS = 5000;
const LOOK_EVERY_MS = HOUR;
/** Cricsheet adds matches a day or two after they are played, so twice a day is plenty. */
const CHECK_AFTER_MS = 12 * HOUR;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const BATCH = 10;
/** The free disk holds about 430 MB, and the live match needs its share. */
const MAX_DATABASE_BYTES = 280 * 1024 * 1024;

interface Logger {
  info(message: string): void;
  error(error: unknown, message: string): void;
}

/** Keeps the stored league matches up to date. Of all servers, only the one holding the lock works. */
export function startLeagueLoads(options: { pool: pg.Pool; db: Db; url: string; log: Logger }) {
  const { pool, db, url, log } = options;
  if (url === 'off') return { stop: async () => {} };
  const stopping = new AbortController();
  let running: Promise<void> | null = null;

  async function loadAll() {
    const client = await pool.connect();
    const onError = () => {};
    client.on('error', onError);
    try {
      const { rows } = await client.query<{ mine: boolean }>('select pg_try_advisory_lock($1) as mine', [LOAD_LOCK]);
      if (!rows[0]!.mine) return;
      const { signal } = stopping;
      const jobs = [
        ...SOURCES.map((source) => ({ what: `matches from ${source.file}`, load: () => loadMatches(db, source, url, { signal }) })),
        { what: 'names of players', load: () => loadNames(db, url, { signal }) },
        { what: 'photos of players', load: () => loadPhotos(db, { url, signal }) },
      ];
      for (const { what, load } of jobs) {
        if (signal.aborted) return;
        try {
          const stored = await load();
          if (stored) log.info(`Stored ${stored} ${what}`);
        } catch (error) {
          if (!signal.aborted) log.error(error, `The ${what} were not updated`);
        }
      }
    } finally {
      client.off('error', onError);
      client.release(true);
    }
  }

  const look = () => {
    running ??= loadAll()
      .catch((error) => log.error(error, 'League matches were not updated'))
      .finally(() => (running = null));
  };
  const first = setTimeout(look, START_AFTER_MS);
  const timer = setInterval(look, LOOK_EVERY_MS);

  return {
    async stop() {
      clearTimeout(first);
      clearInterval(timer);
      stopping.abort();
      await running;
    },
  };
}

interface LoadOptions {
  signal?: AbortSignal;
  /** Asks even if the last time was recent. */
  force?: boolean;
}

/** Stores the matches of a file that are new or corrected, and returns how many. */
export function loadMatches(db: Db, source: Source, url: string, options: LoadOptions = {}): Promise<number> {
  return loadIfChanged(db, source.id, `${url}/downloads/${source.file}`, options, (zip) => storeMatches(db, source, zip, options.signal));
}

/** Stores the list of other ways to write names, and returns how many there are. */
export function loadNames(db: Db, url: string, options: LoadOptions = {}): Promise<number> {
  return loadIfChanged(db, 'names', `${url}/register/names.csv`, options, async (file) => {
    const names = file
      .toString('utf8')
      .split(/\r?\n/)
      .slice(1)
      .flatMap((row) => {
        const [, playerId, name] = /^([\w-]+),"?([^"]+)"?$/.exec(row) ?? [];
        return playerId && name ? [{ playerId, name }] : [];
      });
    if (names.length === 0) throw new Error('names.csv holds no names');
    await db.transaction(async (tx) => {
      await tx.delete(playerNames);
      for (let i = 0; i < names.length; i += 1000) await tx.execute(sql`${insertAll(playerNames, names.slice(i, i + 1000))} on conflict do nothing`);
    });
    return names.length;
  });
}

async function loadIfChanged(db: Db, key: string, url: string, { signal, force }: LoadOptions, store: (file: Buffer) => Promise<number>): Promise<number> {
  const [last] = await db.select().from(leagueLoads).where(eq(leagueLoads.source, key));
  if (last && !force && Date.now() - last.checkedAt.getTime() < CHECK_AFTER_MS) return 0;

  const response = await fetch(url, {
    headers: {
      ...(last?.etag && { 'if-none-match': last.etag }),
      ...(last?.lastModified && { 'if-modified-since': last.lastModified }),
    },
    signal: AbortSignal.any([AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS), ...(signal ? [signal] : [])]),
  });
  let stored = 0;
  if (response.status !== 304) {
    await checkSpace(db);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    if (Number(response.headers.get('content-length')) > MAX_DOWNLOAD_BYTES) throw new Error(`${url} is too large`);
    stored = await store(Buffer.from(await response.arrayBuffer()));
  }
  const seen = {
    etag: response.headers.get('etag') ?? (response.status === 304 ? last?.etag : null) ?? null,
    lastModified: response.headers.get('last-modified') ?? (response.status === 304 ? last?.lastModified : null) ?? null,
    checkedAt: new Date(),
  };
  await db.insert(leagueLoads).values({ source: key, ...seen }).onConflictDoUpdate({ target: leagueLoads.source, set: seen });
  return stored;
}

async function checkSpace(db: Db) {
  const { rows } = await db.execute<{ size: string }>(sql`select pg_database_size(current_database()) as size`);
  if (Number(rows[0]!.size) > MAX_DATABASE_BYTES) throw new Error('The database is too full for more league matches');
}

/**
 * Inserts any number of rows with one and the same statement. Postgres remembers the text of every
 * different statement in a file, and one text for each number of rows once filled 56 MB of the disk.
 */
function insertAll<T extends PgTable>(table: T, rows: T['$inferInsert'][]) {
  const columns = Object.entries(getTableColumns(table));
  const named = rows.map((row) => Object.fromEntries(columns.map(([key, column]) => [column.name, (row as Record<string, unknown>)[key]])));
  return sql`insert into ${table} select * from jsonb_populate_recordset(null::${table}, ${JSON.stringify(named)}::jsonb)`;
}

type NewMatch = typeof leagueMatches.$inferInsert;
type NewPerformance = typeof leaguePerformances.$inferInsert;

async function storeMatches(db: Db, source: Source, zip: Buffer, signal?: AbortSignal): Promise<number> {
  const known = await db.select({ id: leagueMatches.id, checksum: leagueMatches.checksum }).from(leagueMatches).where(eq(leagueMatches.source, source.id));
  const checksums = new Map(known.map(({ id, checksum }) => [id, checksum]));
  let batch: { match: NewMatch; performances: NewPerformance[]; names: [string, string][] }[] = [];
  let stored = 0;

  const save = async () => {
    if (batch.length === 0) return;
    await db.transaction(async (tx) => {
      await tx
        .insert(leagueMatches)
        .values(batch.map(({ match }) => match))
        .onConflictDoUpdate({
          target: leagueMatches.id,
          set: Object.fromEntries(
            (['league', 'event', 'season', 'format', 'isWomens', 'playedOn', 'stage', 'teams', 'venue', 'result', 'card', 'checksum'] as const).map((key) => [
              key,
              sql.raw(`excluded.${leagueMatches[key].name}`),
            ]),
          ),
        });
      for (const { match } of batch) {
        if (checksums.has(match.id)) await tx.delete(leaguePerformances).where(eq(leaguePerformances.matchId, match.id));
      }
      // A player can be in several matches of the batch, but be stored only once.
      const names = new Map(batch.flatMap((item) => item.names));
      if (names.size > 0) {
        const players = [...names].map(([id, name]) => ({ id, name }));
        // Most of them are known already, and writing them again would only leave dead rows.
        await tx.execute(sql`${insertAll(leaguePlayers, players)} on conflict (id) do update set name = excluded.name where league_players.name <> excluded.name`);
      }
      const performances = batch.flatMap((item) => item.performances);
      if (performances.length > 0) await tx.execute(sql`${insertAll(leaguePerformances, performances)} on conflict do nothing`);
    });
    stored += batch.length;
    batch = [];
  };

  const file = await yauzl.fromBufferPromise(zip);
  for await (const entry of file.eachEntry()) {
    signal?.throwIfAborted();
    const id = /^([\w-]+)\.json$/.exec(entry.fileName)?.[1];
    if (!id || checksums.get(id) === entry.crc32) continue;
    if (entry.uncompressedSize > MAX_FILE_BYTES) throw new Error(`${entry.fileName} is too large`);
    const text = (await buffer(await file.openReadStreamPromise(entry))).toString('utf8');
    // Reading takes a few milliseconds a match. Balls go out in between.
    await breathe();
    const read = tryToRead(text, entry.fileName);
    if (!read) continue;
    const { performances, ...match } = read;
    const league = source.leagueOf(match);
    batch.push({
      match: { id, source: source.id, league, checksum: entry.crc32, ...match, season: leagueById(league)?.isNamedByYear ? match.playedOn.slice(0, 4) : match.season },
      names: performances.map(({ playerId, name }) => [playerId, name]),
      performances: performances.map(({ playerId, side, turn, batting, bowling, catches }) => ({
        matchId: id,
        playerId,
        turn,
        side,
        runs: batting?.runs,
        ballsFaced: batting?.balls,
        fours: batting?.fours,
        sixes: batting?.sixes,
        isOut: batting?.isOut,
        ballsBowled: bowling?.balls,
        conceded: bowling?.runs,
        wickets: bowling?.wickets,
        catches,
      })),
    });
    if (batch.length === BATCH) await save();
  }
  await save();
  return stored;
}

/** One odd file shouldn't keep a whole league out. */
function tryToRead(text: string, name: string) {
  try {
    return readMatch(JSON.parse(text));
  } catch (error) {
    console.error(`Skipped ${name}:`, error instanceof Error ? error.message.slice(0, 300) : error);
    return null;
  }
}
