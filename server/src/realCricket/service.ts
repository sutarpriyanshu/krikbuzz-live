import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { realMatches, realTables, realUsage } from '../db/schema.js';
import { matchNotFound } from '../match/service.js';
import { dayOf, followed, interestOf, nextFinal, nextTable, PER_DAY, scoresDueAt, usageToday, type CardState, type Usage } from './plan.js';
import { isComplete, readCard, readMatches, readTable, withScoreOf } from './read.js';
import { completed, hasWholeCard, SmallScores } from './small.js';
import { isWithoutScore, type RealCard, type RealDetail, type RealMatch, type RealOverview } from './types.js';

const API = 'https://cricket.highlightly.net';
const TIMEOUT_MS = 8000;
const KEEP = sql`interval '5 days'`;
/** A match that the service no longer lists isn't waited for. */
const GONE_MS = 12 * 3_600_000;
const RECENT_MS = 36 * 3_600_000;
/** For so long a match without a score is still shown, so that fans know why there is none. */
const UNSCORED_MS = 8 * 3_600_000;
const CACHE_MS = 15_000;
const TICK_MS = 60_000;
const ORDER = { live: 0, finished: 1, upcoming: 2 };

type Row = typeof realMatches.$inferSelect;
type Purpose = keyof Usage['askedFor'];

/**
 * Live scores of real matches. A timer alone decides when the service is asked, once for all servers
 * together. Fans only read what is stored in Postgres, so opening a page never uses up a request.
 */
export class RealCricket {
  private cached: { at: number; value: RealOverview } | undefined;
  private lastError: string | null = null;
  private small: SmallScores;
  /** How many matches the service has for the day. It sends 100 at most. */
  private total: number | null = null;

  constructor(
    private db: Db,
    private key: string | undefined,
    private options: { fetcher?: typeof fetch; now?: () => Date; smallKey?: string } = {},
  ) {
    this.small = new SmallScores(db, options.smallKey, options);
  }

  /** Looks once a minute whether something is due. */
  start() {
    if (!this.key) return { close: () => {} };
    let isBusy = false;
    const tick = () => {
      if (isBusy) return;
      isBusy = true;
      this.tick()
        .catch((error) => console.error('Real scores failed', error))
        .finally(() => (isBusy = false));
    };
    tick();
    const timer = setInterval(tick, TICK_MS);
    return { close: () => clearInterval(timer) };
  }

  /** Makes the requests that are due: scores with the scorecards that belong to them, a final scorecard and a table. */
  async tick() {
    await this.updateScores();
    await this.updateFinal();
    await this.updateTable();
    if (await this.small.tick()) this.cached = undefined;
  }

  async status() {
    const { asked, askedFor } = usageToday(await this.usage(), this.now());
    return { isOn: Boolean(this.key), asked, askedFor, total: this.total, lastError: this.lastError, small: await this.small.status() };
  }

  async overview(): Promise<RealOverview> {
    if (!this.key) return { isOn: false, updatedAt: null, matches: [] };
    if (this.cached && this.now().getTime() - this.cached.at < CACHE_MS) return this.cached.value;
    const [rows, usage] = await Promise.all([this.db.select().from(realMatches), this.usage()]);
    const oldest = this.now().getTime() - RECENT_MS;
    const matches = rows
      .map((row) => ({ ...row, match: completed(row.match, row.small, this.now()) }))
      .filter(({ match, seenAt }) => (match.phase === 'finished' ? Date.parse(match.startsAt) > oldest || (match.isMultiDay && seenAt.getTime() > oldest) : seenAt.getTime() > this.now().getTime() - GONE_MS))
      .map(({ match }) => match)
      // Without a score or a result there is nothing to show later on.
      .filter((match) => match.phase !== 'finished' || match.report || match.teams.some(({ score }) => score) || (isWithoutScore(match) && Date.parse(match.startsAt) > this.now().getTime() - UNSCORED_MS))
      .sort(byInterest);
    const value = { isOn: true, updatedAt: [usage?.scoresAt?.toISOString(), ...rows.map(({ small }) => small?.at)].filter((at) => at !== undefined).sort().at(-1) ?? null, matches };
    this.cached = { at: this.now().getTime(), value };
    return value;
  }

  async detail(id: string): Promise<RealDetail> {
    const [row] = await this.db.select().from(realMatches).where(eq(realMatches.id, id));
    if (!row) throw matchNotFound();
    const match = completed(row.match, row.small, this.now());
    if (match !== row.match && row.small) {
      const { at } = row.small;
      const card = hasWholeCard(row.small) ? row.small.card : null;
      return { match, updatedAt: at, card, cardAt: card && at, table: null };
    }
    const { seenAt, cardAt } = row;
    // An older scorecard would contradict the score above it.
    const card = isInStep(row) ? row.card : null;
    const [table] = await this.db.select().from(realTables).where(tableOf(match));
    return { match, updatedAt: seenAt.toISOString(), card, cardAt: (card && cardAt?.toISOString()) ?? null, table: table?.groups.length ? table.groups : null };
  }

  private now() {
    return this.options.now?.() ?? new Date();
  }

  private async usage() {
    const [row] = await this.db.select().from(realUsage);
    return row;
  }

  /** Matches that the service still lists. */
  private current(now: Date): Promise<Row[]> {
    return this.db.select().from(realMatches).where(gt(realMatches.seenAt, new Date(now.getTime() - GONE_MS)));
  }

  private async updateScores() {
    const now = this.now();
    const [stored, rows] = await Promise.all([this.usage(), this.current(now)]);
    const due = scoresDueAt(usageToday(stored, now), rows.map(stateOf), now);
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
    const known = new Map(rows.map((row) => [row.id, row]));
    const states = found.map((match) => {
      const row = known.get(match.id);
      return row ? { ...stateOf(row), match } : { match, askedAt: null, hasCard: false, isFinal: false };
    });
    const withCard = followed(usageToday(await this.usage(), now), states, now);
    const values = await Promise.all(
      found.map(async (match): Promise<typeof realMatches.$inferInsert> => {
        const row = known.get(match.id);
        const plain = { id: match.id, day, match, seenAt: now };
        // With the same score as before, the scorecard is still right.
        if (row && isInStep(row) && isSameScore(row.match, match)) return { ...plain, cardAt: now };
        if (!withCard.has(match.id) || !(await this.claim('cards'))) return plain;
        return { ...plain, cardAskedAt: now, ...(await this.askForCard(match)) };
      }),
    );
    if (values.length > 0) {
      // All at once, so that no page shows a new score with an old scorecard.
      await this.db
        .insert(realMatches)
        .values(values)
        .onConflictDoUpdate({
          target: realMatches.id,
          set: {
            day: sql`excluded.day`,
            match: sql`excluded.match`,
            seenAt: now,
            card: sql`coalesce(excluded.card, ${realMatches.card})`,
            cardAt: sql`coalesce(excluded.card_at, ${realMatches.cardAt})`,
            cardAskedAt: sql`coalesce(excluded.card_asked_at, ${realMatches.cardAskedAt})`,
          },
        });
    }
    await this.db.update(realUsage).set({ scoresAt: now });
    await this.db.delete(realMatches).where(lt(realMatches.seenAt, sql`${now.toISOString()}::timestamptz - ${KEEP}`));
    this.cached = undefined;
  }

  private async updateFinal() {
    const now = this.now();
    const [stored, rows] = await Promise.all([this.usage(), this.current(now)]);
    const next = nextFinal(usageToday(stored, now), rows.map(stateOf), now);
    if (!next) return;
    const { match, askedAt } = next;
    // Of two servers that pick the same match, the first one gets through.
    const isUnchanged = askedAt ? eq(realMatches.cardAskedAt, askedAt) : isNull(realMatches.cardAskedAt);
    const isThis = eq(realMatches.id, match.id);
    const first = await this.db.update(realMatches).set({ cardAskedAt: now }).where(and(isThis, isUnchanged)).returning({ id: realMatches.id });
    if (first.length === 0 || !(await this.claim('cards'))) return;
    const fresh = await this.askForCard(match);
    if (fresh) await this.db.update(realMatches).set({ ...fresh, seenAt: now }).where(isThis);
  }

  /** The answer has the score as well, so the two always belong together. */
  private async askForCard(match: RealMatch): Promise<{ match: RealMatch; card: RealCard; cardAt?: Date } | null> {
    const now = this.now();
    const body = await this.ask(`/matches/${encodeURIComponent(match.id)}`);
    const current = readMatches(Array.isArray(body) ? body : [body], now).find(({ id }) => id === match.id) ?? match;
    const isOver = current.phase === 'finished';
    const card = readCard(body, isOver);
    if (!card?.innings.length) return null;
    if (!isOver) return { match: withScoreOf(current, card), card, cardAt: now };
    // The last balls can still be missing. It is then asked for again, but not for ever.
    const isLate = now.getTime() - Date.parse(current.startsAt) > GONE_MS;
    return isComplete(current, card) || isLate ? { match: current, card, cardAt: now } : { match: current, card: { ...card, isFinal: false } };
  }

  private async updateTable() {
    const now = this.now();
    const [stored, rows, tables] = await Promise.all([this.usage(), this.current(now), this.db.select().from(realTables)]);
    const tableFor = ({ leagueId, season }: RealMatch) => tables.find((table) => table.leagueId === leagueId && table.season === season);
    const match = nextTable(usageToday(stored, now), rows.map((row) => row.match), (item) => tableFor(item)?.askedAt ?? null, now);
    if (!match) return;
    const { leagueId, season } = match;
    const known = tableFor(match);
    const first = known
      ? await this.db.update(realTables).set({ askedAt: now }).where(and(tableOf(match), eq(realTables.askedAt, known.askedAt))).returning()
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

  /** True for only one of the servers that try with the same count. */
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

const stateOf = ({ match, card, cardAskedAt }: Row): CardState => ({ match, askedAt: cardAskedAt, hasCard: card !== null, isFinal: card?.isFinal ?? false });

/** Whether the stored scorecard shows the same moment as the stored score. */
const isInStep = ({ card, cardAt, seenAt }: Row) => card !== null && (card.isFinal || (cardAt !== null && cardAt >= seenAt));

const isSameScore = (a: RealMatch, b: RealMatch) =>
  a.phase === b.phase && a.teams.every(({ score, info }, i) => score === b.teams[i]!.score && info === b.teams[i]!.info);

const tableOf = ({ leagueId, season }: RealMatch) => and(eq(realTables.leagueId, leagueId), eq(realTables.season, season));

function byInterest(a: RealMatch, b: RealMatch): number {
  const byTime = Date.parse(a.startsAt) - Date.parse(b.startsAt);
  // Play that has stopped for the night comes after play that goes on.
  const isResting = ({ status }: RealMatch) => Number(status === 'Stumps');
  return ORDER[a.phase] - ORDER[b.phase] || isResting(a) - isResting(b) || interestOf(b) - interestOf(a) || (a.phase === 'finished' ? -byTime : byTime);
}
