import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { realMatches, realTables, realUsage } from '../db/schema.js';
import { matchNotFound } from '../match/service.js';
import { dayOf, needsCard, needsTable, PER_DAY, scoresDueAt, usageToday, type Usage } from './plan.js';
import { readCard, readMatches, readTable } from './read.js';
import type { RealDetail, RealMatch, RealOverview } from './types.js';

const API = 'https://cricket.highlightly.net';
const TIMEOUT_MS = 8000;
const KEEP = sql`interval '5 days'`;
/** A match that the service no longer lists isn't waited for. */
const GONE_MS = 12 * 3_600_000;
const RECENT_MS = 36 * 3_600_000;
const CACHE_MS = 15_000;
/** Matches that most fans here look for come first. */
const FAVOURITES = /\b(indian premier league|women's premier league|big bash|sa20|world cup|asia cup|champions trophy|test championship)\b/i;
const isIndia = ({ teams }: RealMatch) => teams.some(({ name }) => /^india( women)?$/i.test(name));
const ORDER = { live: 0, finished: 1, upcoming: 2 };

type Row = typeof realMatches.$inferSelect;
type Purpose = keyof Usage['askedFor'];

/**
 * Live scores of real matches. The service is asked only while a fan has a page open, and once for all
 * fans and servers together. Everything it sends is kept in Postgres, so a restart uses up nothing.
 */
export class RealCricket {
  private cached: { at: number; value: RealOverview } | undefined;
  private refreshing: Promise<void> | undefined;
  private fetching = new Map<string, Promise<unknown>>();
  private checkedAt = 0;
  private lastError: string | null = null;
  /** How many matches the service has for the day. It sends 100 at most. */
  private total: number | null = null;

  constructor(
    private db: Db,
    private key: string | undefined,
    private options: { fetcher?: typeof fetch; now?: () => Date } = {},
  ) {}

  async status() {
    const { asked, askedFor } = usageToday(await this.usage(), this.now());
    return { isOn: Boolean(this.key), asked, askedFor, total: this.total, lastError: this.lastError };
  }

  async overview(): Promise<RealOverview> {
    if (!this.key) return { isOn: false, updatedAt: null, matches: [] };
    if (this.cached && this.now().getTime() - this.cached.at < CACHE_MS) return this.cached.value;
    await this.refreshScores();
    const [rows, usage] = await Promise.all([this.db.select().from(realMatches), this.usage()]);
    const oldest = this.now().getTime() - RECENT_MS;
    const matches = rows
      .filter(({ match, seenAt }) => (match.phase === 'finished' ? Date.parse(match.startsAt) > oldest || (match.isMultiDay && seenAt.getTime() > oldest) : seenAt.getTime() > this.now().getTime() - GONE_MS))
      .map(({ match }) => match)
      // Without a score or a result there is nothing to show.
      .filter(({ phase, report, teams }) => phase !== 'finished' || report || teams.some(({ score }) => score))
      .sort(byInterest);
    const value = { isOn: true, updatedAt: usage?.scoresAt?.toISOString() ?? null, matches };
    this.cached = { at: this.now().getTime(), value };
    return value;
  }

  async detail(id: string): Promise<RealDetail> {
    if (this.key) await this.refreshScores();
    let row = await this.row(id);
    if (!row) throw matchNotFound();
    if (this.key) {
      await this.refreshDetail(row);
      row = (await this.row(id)) ?? row;
    }
    const { match, seenAt, card, cardAt } = row;
    const [table] = await this.db.select().from(realTables).where(tableOf(match));
    return { match, updatedAt: seenAt.toISOString(), card, cardAt: cardAt?.toISOString() ?? null, table: table?.groups.length ? table.groups : null };
  }

  private now() {
    return this.options.now?.() ?? new Date();
  }

  private async usage() {
    const [row] = await this.db.select().from(realUsage);
    return row;
  }

  private async row(id: string): Promise<Row | undefined> {
    const [row] = await this.db.select().from(realMatches).where(eq(realMatches.id, id));
    return row;
  }

  /** Fans who ask at the same moment wait for the same request. */
  private refreshScores(): Promise<void> {
    if (!this.refreshing && Math.abs(this.now().getTime() - this.checkedAt) < CACHE_MS) return Promise.resolve();
    this.refreshing ??= this.updateScores().finally(() => (this.refreshing = undefined));
    return this.refreshing;
  }

  private async updateScores() {
    const now = this.now();
    this.checkedAt = now.getTime();
    const [stored, rows] = await Promise.all([
      this.usage(),
      this.db.select().from(realMatches).where(gt(realMatches.seenAt, new Date(now.getTime() - GONE_MS))),
    ]);
    const due = scoresDueAt(usageToday(stored, now), rows.map(({ match }) => match), now);
    if (now < due || !(await this.tryClaim('scores', stored))) return;

    // A match that began on an earlier date may be listed only there, so those dates take turns with today.
    const today = dayOf(now);
    const seen = new Map([[today, 0]]);
    for (const { day, match, seenAt } of rows) {
      if (day === today || match.phase === 'live') seen.set(day, Math.max(seen.get(day) ?? 0, seenAt.getTime()));
    }
    const [day] = [...seen].reduce((oldest, item) => (item[1] < oldest[1] ? item : oldest));
    const body = await this.ask(`/matches?${new URLSearchParams({ date: day, limit: '100' })}`);
    if (!body) return;
    const { data, pagination } = body as { data?: unknown; pagination?: { totalCount?: number } };
    this.total = pagination?.totalCount ?? null;
    const found = readMatches(data, now);
    if (found.length > 0) {
      await this.db
        .insert(realMatches)
        .values(found.map((match) => ({ id: match.id, day, match, seenAt: now })))
        .onConflictDoUpdate({ target: realMatches.id, set: { day: sql`excluded.day`, match: sql`excluded.match`, seenAt: now } });
    }
    await this.db.update(realUsage).set({ scoresAt: now });
    await this.db.delete(realMatches).where(lt(realMatches.seenAt, sql`${now.toISOString()}::timestamptz - ${KEEP}`));
    this.cached = undefined;
  }

  /** Fans who open a match while it is being fetched wait for the same answer. */
  private refreshDetail(row: Row): Promise<unknown> {
    const { id, match } = row;
    const pending = this.fetching.get(id) ?? Promise.all([this.refreshCard(row), this.refreshTable(match)]).finally(() => this.fetching.delete(id));
    this.fetching.set(id, pending);
    return pending;
  }

  private async refreshCard({ id, match, card, cardAskedAt }: Row) {
    const now = this.now();
    if (!needsCard(usageToday(await this.usage(), now), match, { askedAt: cardAskedAt, isFinal: card?.isFinal ?? false }, now)) return;
    // Of the fans who open a match at the same moment, the first one gets through.
    const isUnchanged = cardAskedAt ? eq(realMatches.cardAskedAt, cardAskedAt) : isNull(realMatches.cardAskedAt);
    const first = await this.db.update(realMatches).set({ cardAskedAt: now }).where(and(eq(realMatches.id, id), isUnchanged)).returning({ id: realMatches.id });
    if (first.length === 0 || !(await this.claim('cards'))) return;
    const fresh = readCard(await this.ask(`/matches/${encodeURIComponent(id)}`), match.phase === 'finished');
    if (fresh?.innings.length) await this.db.update(realMatches).set({ card: fresh, cardAt: now }).where(eq(realMatches.id, id));
  }

  private async refreshTable(match: RealMatch) {
    const now = this.now();
    const [stored] = await this.db.select().from(realTables).where(tableOf(match));
    if (!needsTable(usageToday(await this.usage(), now), match, stored?.askedAt ?? null, now)) return;
    const { leagueId, season } = match;
    const first = stored
      ? await this.db.update(realTables).set({ askedAt: now }).where(and(tableOf(match), eq(realTables.askedAt, stored.askedAt))).returning()
      : await this.db.insert(realTables).values({ leagueId, season, groups: [], askedAt: now }).onConflictDoNothing().returning();
    if (first.length === 0 || !(await this.claim('tables'))) return;
    const groups = readTable(await this.ask(`/standings?${new URLSearchParams({ leagueId, season: String(season) })}`));
    if (groups?.length) await this.db.update(realTables).set({ groups }).where(tableOf(match));
  }

  /** Counts a request that is about to be made. False if today's are used up. */
  private async claim(purpose: 'cards' | 'tables'): Promise<boolean> {
    for (let attempt = 0; attempt < 5; attempt++) {
      if (await this.tryClaim(purpose, await this.usage())) return true;
    }
    return false;
  }

  /** True for only one of the fans and servers that try with the same count. */
  private async tryClaim(purpose: Purpose, stored: typeof realUsage.$inferSelect | undefined): Promise<boolean> {
    const now = this.now();
    const { day, asked, askedFor, scoresAskedAt } = usageToday(stored, now);
    if (asked >= PER_DAY) return false;
    const next = { day, asked: asked + 1, askedFor: { ...askedFor, [purpose]: askedFor[purpose] + 1 }, scoresAskedAt: purpose === 'scores' ? now : scoresAskedAt };
    const claimed = stored
      ? await this.db.update(realUsage).set(next).where(and(eq(realUsage.day, stored.day), eq(realUsage.asked, stored.asked))).returning()
      : await this.db.insert(realUsage).values(next).onConflictDoNothing().returning();
    return claimed.length > 0;
  }

  /** Null if there is no usable answer. Fans then keep what is stored, with its time. */
  private async ask(path: string): Promise<unknown> {
    try {
      const response = await (this.options.fetcher ?? fetch)(API + path, {
        headers: { 'x-rapidapi-key': this.key! },
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // Its own count is the one that matters, if it is ahead of ours.
      const remaining = Number(response.headers.get('x-ratelimit-requests-remaining') ?? NaN);
      const used = response.status === 429 ? PER_DAY : Number.isNaN(remaining) ? 0 : PER_DAY - remaining;
      if (used > 0) await this.db.update(realUsage).set({ asked: sql`greatest(${realUsage.asked}, ${used})` });
      this.lastError = response.ok ? null : `HTTP ${response.status}`;
      return response.ok ? await response.json() : null;
    } catch (error) {
      this.lastError = (error as Error).name;
      return null;
    }
  }
}

const tableOf = ({ leagueId, season }: RealMatch) => and(eq(realTables.leagueId, leagueId), eq(realTables.season, season));

function byInterest(a: RealMatch, b: RealMatch): number {
  const isFavourite = (match: RealMatch) => Number(isIndia(match)) * 2 + Number(FAVOURITES.test(match.contest));
  const byTime = Date.parse(a.startsAt) - Date.parse(b.startsAt);
  // Play that has stopped for the night comes after play that goes on.
  const isResting = ({ status }: RealMatch) => Number(status === 'Stumps');
  return ORDER[a.phase] - ORDER[b.phase] || isResting(a) - isResting(b) || isFavourite(b) - isFavourite(a) || (a.phase === 'finished' ? -byTime : byTime);
}
