import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { createGunzip } from 'node:zlib';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { news } from '../db/schema.js';
import { merge, readArticle } from './read.js';
import type { NewsItem, NewsOverview } from './types.js';

const MINUTE = 60_000;
const TIMEOUT_MS = 30_000;
const CACHE_MS = MINUTE;
/** The files come in groups, one to three of them in the first minutes of each quarter of an hour. */
const QUARTER = 15 * MINUTE;
const FILE_MINUTES = [0, 1, 2, 3, 4];
/** They appear up to 10 minutes after the time in their name. */
const DELAY = 18 * MINUTE;
const FIRST_LOOK_BACK = 24 * 60 * MINUTE;
/** After a pause of the server, it catches up a little at a time. */
const QUARTERS_AT_ONCE = 8;
const MISSING = 404;

/**
 * Headlines about real cricket, from the article lists of GDELT (gdeltproject.org), which follows
 * news sites around the world and lets anyone show what it finds. Only the headline is kept, and it
 * leads to the article at its paper. A timer alone reads the lists, once for all servers.
 */
export class CricketNews {
  private cached: { at: number; value: NewsOverview } | undefined;
  private lastError: string | null = null;

  constructor(
    private db: Db,
    /** `off` reads nothing. */
    private url: string,
    private options: { fetcher?: typeof fetch; now?: () => Date } = {},
  ) {}

  /** Looks once a minute whether there is something to read. */
  start() {
    if (this.url === 'off') return { close: () => {} };
    let isBusy = false;
    const tick = () => {
      if (isBusy) return;
      isBusy = true;
      this.tick()
        .catch((error) => console.error('Cricket news failed', error))
        .finally(() => (isBusy = false));
    };
    tick();
    const timer = setInterval(tick, MINUTE);
    return { close: () => clearInterval(timer) };
  }

  async tick() {
    const now = this.now();
    const quarter = (time: number) => Math.floor(time / QUARTER) * QUARTER;
    await this.db
      .insert(news)
      .values({ items: [], nextAt: new Date(quarter(now.getTime() - FIRST_LOOK_BACK)) })
      .onConflictDoNothing();
    const [row] = await this.db.select({ nextAt: news.nextAt }).from(news);
    const from = Math.max(row!.nextAt.getTime(), quarter(now.getTime() - FIRST_LOOK_BACK));
    const quarters = Array.from({ length: QUARTERS_AT_ONCE }, (_, i) => from + i * QUARTER).filter((time) => time <= now.getTime() - DELAY);
    if (quarters.length === 0) return;

    // Of two servers, only the first one still finds the time it has read.
    const next = new Date(quarters.at(-1)! + QUARTER);
    const claimed = await this.db.update(news).set({ nextAt: next }).where(eq(news.nextAt, row!.nextAt)).returning({ id: news.id });
    if (claimed.length === 0) return;
    try {
      const found: NewsItem[] = [];
      for (const time of quarters) {
        for (const minute of FILE_MINUTES) found.push(...(await this.read(new Date(time + minute * MINUTE), now)));
      }
      await this.db.transaction(async (tx) => {
        const [kept] = await tx.select({ items: news.items }).from(news).for('update');
        await tx.update(news).set({ items: merge([...kept!.items, ...found], now), updatedAt: sql`greatest(${news.updatedAt}, ${now.toISOString()}::timestamptz)` });
      });
      this.lastError = null;
      this.cached = undefined;
    } catch (error) {
      this.lastError = (error as Error).message.slice(0, 100);
      // To be read again at the next look.
      await this.db.update(news).set({ nextAt: row!.nextAt }).where(eq(news.nextAt, next));
    }
  }

  async overview(): Promise<NewsOverview> {
    if (this.cached && this.now().getTime() - this.cached.at < CACHE_MS) return this.cached.value;
    const [row] = await this.db.select().from(news);
    const value = { updatedAt: row?.updatedAt?.toISOString() ?? null, items: row?.items ?? [] };
    this.cached = { at: this.now().getTime(), value };
    return value;
  }

  async status() {
    const { updatedAt, items } = await this.overview();
    return { isOn: this.url !== 'off', updatedAt, items: items.length, lastError: this.lastError };
  }

  private now() {
    return this.options.now?.() ?? new Date();
  }

  /** Reads one file line by line, so that the balls of the live matches never wait for it. */
  private async read(time: Date, now: Date): Promise<NewsItem[]> {
    const name = time.toISOString().slice(0, 19).replace(/\D/g, '');
    const response = await (this.options.fetcher ?? fetch)(`${this.url}/gdeltv3/gal/${name}.gal.json.gz`, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status === MISSING) {
      await response.body?.cancel();
      return [];
    }
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const file = Readable.fromWeb(response.body as ReadableStream);
    const text = createGunzip();
    file.on('error', (error) => text.destroy(error));
    const found: NewsItem[] = [];
    for await (const line of createInterface({ input: file.pipe(text), crlfDelay: Infinity })) {
      const item = readArticle(line, now);
      if (item) found.push(item);
    }
    if (text.errored) throw text.errored;
    return found;
  }
}
