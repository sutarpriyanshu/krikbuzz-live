import { setTimeout } from 'node:timers/promises';
import { and, eq, lte } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { news } from '../db/schema.js';
import { merge, readArticles } from './read.js';
import type { NewsOverview } from './types.js';

const TICK_MS = 60_000;
const TIMEOUT_MS = 20_000;
const GAP_MS = 30 * 60_000;
const GAP_AFTER_ERROR_MS = 5 * 60_000;
/** The service answers one request every 5 seconds from each address, and a free host shares its address with other apps. */
const TRIES = 5;
const PAUSE_MS = 9000;
const BUSY = 429;
const CACHE_MS = 60_000;
const MAX_BYTES = 1_000_000;
/** The service refuses a long query, so the choice of papers is made here. */
const QUERY = '(cricket OR cricketer OR t20 OR t20i OR odi OR wicket OR wickets OR batter) sourcelang:english';

/**
 * Headlines about real cricket, from GDELT (gdeltproject.org), which follows news sites around the
 * world and lets anyone show what it finds. Only the headline is kept, and it leads to the article
 * at its paper. A timer alone asks, once for all servers, so opening a page never causes a request.
 */
export class CricketNews {
  private cached: { at: number; value: NewsOverview } | undefined;
  private lastError: string | null = null;

  constructor(
    private db: Db,
    /** `off` asks for nothing. */
    private url: string,
    private options: { fetcher?: typeof fetch; now?: () => Date; pauseMs?: number } = {},
  ) {}

  /** Looks once a minute whether an update is due. */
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
    const timer = setInterval(tick, TICK_MS);
    return { close: () => clearInterval(timer) };
  }

  async tick() {
    const now = this.now();
    const inMs = (ms: number) => new Date(now.getTime() + ms);
    await this.db.insert(news).values({ items: [], nextAt: now }).onConflictDoNothing();
    // Of two servers, the first one gets through. The other then sees a later time.
    const [mine] = await this.db
      .update(news)
      .set({ nextAt: inMs(GAP_AFTER_ERROR_MS) })
      .where(and(eq(news.id, true), lte(news.nextAt, now)))
      .returning();
    if (!mine) return;
    const found = await this.askPatiently();
    if (!found) return;
    await this.db.update(news).set({ items: merge([...mine.items, ...found], now), updatedAt: now, nextAt: inMs(GAP_MS) });
    this.cached = undefined;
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

  private async askPatiently() {
    for (let tries = 1; ; tries++) {
      const { found, isBusy } = await this.ask();
      if (found || !isBusy || tries === TRIES) return found;
      await setTimeout(this.options.pauseMs ?? PAUSE_MS);
    }
  }

  private async ask() {
    const options = new URLSearchParams({ query: QUERY, mode: 'artlist', format: 'json', timespan: '3d', sort: 'datedesc', maxrecords: '250' });
    try {
      const response = await (this.options.fetcher ?? fetch)(`${this.url}/api/v2/doc/doc?${options}`, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
      const text = await response.text();
      const found = response.ok && text.length < MAX_BYTES ? readArticles(text, this.now()) : null;
      this.lastError = found ? null : `HTTP ${response.status}: ${text.slice(0, 100)}`;
      return { found, isBusy: response.status === BUSY };
    } catch (error) {
      this.lastError = (error as Error).name;
      return { found: null, isBusy: false };
    }
  }
}
