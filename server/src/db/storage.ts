import { sql } from 'drizzle-orm';
import type { Db } from './client.js';

const MB = 1024 * 1024;

/** What takes up the small free disk, in megabytes. Contains sizes only, so it is safe to show publicly. */
export async function storageUsed(db: Db) {
  const [databases, tables, log, folders, rows, settings] = await Promise.all([
    db.execute<{ size: string }>(sql`select sum(pg_database_size(oid)) as size from pg_database`),
    db.execute<{ name: string; size: string; dead: string }>(sql`
      select relname as name, pg_total_relation_size(relid) as size, n_dead_tup as dead
      from pg_stat_user_tables order by 2 desc limit 8`),
    // Only the owner of the server may read this.
    db.execute<{ size: string; most: string }>(sql`select sum(size) as size, current_setting('max_wal_size') as most from pg_ls_waldir()`).catch(() => null),
    db.execute<{ folder: string; size: string; files: string }>(sql`
      with recursive found(path, folder) as (
        select name, name from pg_ls_dir('.') as name
        union all
        select found.path || '/' || inner_name, found.folder from found, lateral pg_ls_dir(found.path, true, false) as inner_name
        where (pg_stat_file(found.path, true)).isdir
      )
      select folder, sum((pg_stat_file(path, true)).size) as size, count(*) as files from found group by folder order by 2 desc nulls last limit 6`).catch((error) => ({ rows: [{ folder: String(error.cause ?? error), size: '0', files: '0' }] })),
    db.execute(sql`select match_id = 'demo' as demo, count(*) as rows, sum(pg_column_size(balls.*)) as bytes, count(distinct (match_id, loop)) as matches, pg_relation_size('balls') as heap, pg_indexes_size('balls') as indexes from balls group by 1`),
    db.execute(sql`select name, setting from pg_settings where name in ('min_wal_size','max_wal_size','checkpoint_timeout','wal_keep_size','archive_mode','wal_level','logging_collector','shared_buffers','data_directory')`),
  ]);
  const mb = (size: string | undefined) => Math.round((Number(size) / MB) * 10) / 10;
  const odd = await db.execute(sql`
    with files as (select d.name as folder, f.name as file, (pg_stat_file('base/' || d.name || '/' || f.name, true)).size as size
      from pg_ls_dir('base') as d(name), lateral pg_ls_dir('base/' || d.name, true, false) as f(name))
    select folder, (select datname from pg_database where oid::text = folder) as db, sum(size) as size,
      sum(size) filter (where folder = (select oid::text from pg_database where datname = current_database()) and split_part(split_part(file, '.', 1), '_', 1) not in (select pg_relation_filenode(oid)::text from pg_class where pg_relation_filenode(oid) is not null)) as unknown
    from files group by folder`);
  return {
    odd: odd.rows, folders: folders.rows, rows: rows.rows, settings: settings.rows,
    databases: mb(databases.rows[0]!.size),
    log: log && { now: mb(log.rows[0]!.size), most: log.rows[0]!.most },
    tables: Object.fromEntries(tables.rows.map(({ name, size, dead }) => [name, { size: mb(size), dead: Number(dead) }])),
  };
}
