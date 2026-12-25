import { sql } from 'drizzle-orm';
import type { Db } from './client.js';

const MB = 1024 * 1024;

/** What takes up the small free disk, in megabytes. Contains sizes only, so it is safe to show publicly. */
export async function storageUsed(db: Db) {
  const [databases, tables, log] = await Promise.all([
    db.execute<{ size: string }>(sql`select sum(pg_database_size(oid)) as size from pg_database`),
    db.execute<{ name: string; size: string; dead: string }>(sql`
      select relname as name, pg_total_relation_size(relid) as size, n_dead_tup as dead
      from pg_stat_user_tables order by 2 desc limit 8`),
    // Only the owner of the server may read this.
    db.execute<{ size: string; most: string }>(sql`select sum(size) as size, current_setting('max_wal_size') as most from pg_ls_waldir()`).catch(() => null),
  ]);
  const mb = (size: string | undefined) => Math.round((Number(size) / MB) * 10) / 10;
  return {
    databases: mb(databases.rows[0]!.size),
    log: log && { now: mb(log.rows[0]!.size), most: log.rows[0]!.most },
    tables: Object.fromEntries(tables.rows.map(({ name, size, dead }) => [name, { size: mb(size), dead: Number(dead) }])),
  };
}
