import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { realScores } from '../db/schema.js';

const API = 'https://api.cricapi.com/v1/currentMatches';
const TIMEOUT_MS = 8000;
const MINUTE = 60_000;
const GAP_MS = 5 * MINUTE;
/** The free plan allows 100 requests a day. A few are kept back in case its day starts at another time. */
const PER_DAY = 90;
/** Up to here, scores are fetched every five minutes. Then the rest are spread over what is left of the day. */
const RELAXED_AFTER = 60;
const MAX_MATCHES = 12;
const CACHE_MS = 20_000;

export interface RealMatch {
  id: string;
  name: string;
  /** Such as "T20", or null if unknown. */
  format: string | null;
  /** In the service's own words, such as "Hobart Hurricanes need 34 runs in 20 balls". */
  status: string;
  phase: 'live' | 'upcoming' | 'finished';
  venue: string | null;
  startsAt: string | null;
  teams: { name: string; short: string; scores: string[] }[];
}

export interface RealScores {
  matches: RealMatch[];
  updatedAt: string | null;
}

const optional = <T extends z.ZodType>(type: T) => type.nullish().catch(null);
const matchBody = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  teams: z.array(z.string()).min(2),
  matchType: optional(z.string()),
  venue: optional(z.string()),
  dateTimeGMT: optional(z.string()),
  matchStarted: optional(z.boolean()),
  matchEnded: optional(z.boolean()),
  teamInfo: optional(z.array(z.object({ name: z.string(), shortname: optional(z.string()) }))),
  score: optional(z.array(z.object({ r: z.number(), w: z.number(), o: z.number(), inning: z.string() }))),
});
const responseBody = z.object({ status: z.string(), reason: z.string().optional(), data: z.array(z.unknown()).optional() });

const ENDED = /\b(won|tied|tie|drawn?|no result|abandoned|cancelled)\b/i;
const ORDER = { live: 0, finished: 1, upcoming: 2 };

/** Reads what the service sent. A match in an unexpected shape is left out instead of failing the rest. */
export function readMatches(data: unknown[]): RealMatch[] {
  return data
    .flatMap((item) => matchBody.safeParse(item).data ?? [])
    .map((match): RealMatch => {
      const { id, name, status, teams, matchType, venue, dateTimeGMT, teamInfo } = match;
      const score = match.score ?? [];
      const hasStarted = match.matchStarted ?? score.length > 0;
      const hasEnded = match.matchEnded ?? ENDED.test(status);
      const starts = dateTimeGMT ? new Date(/Z$|[+-]\d\d:?\d\d$/.test(dateTimeGMT) ? dateTimeGMT : `${dateTimeGMT}Z`) : null;
      return {
        id,
        name,
        format: matchType ? (matchType.length <= 4 && matchType !== 'test' ? matchType.toUpperCase() : matchType[0]!.toUpperCase() + matchType.slice(1)) : null,
        status,
        phase: hasEnded ? 'finished' : hasStarted ? 'live' : 'upcoming',
        venue: venue ?? null,
        startsAt: starts && !Number.isNaN(starts.getTime()) ? starts.toISOString() : null,
        teams: teams.slice(0, 2).map((team) => ({
          name: team,
          short: teamInfo?.find((info) => info.name === team)?.shortname || team,
          scores: score.filter(({ inning }) => battedBy(inning, teams) === team).map(({ r, w, o }) => `${r}/${w} (${o})`),
        })),
      };
    })
    .sort((a, b) => ORDER[a.phase] - ORDER[b.phase])
    .slice(0, MAX_MATCHES);
}

/** "India Women Inning 1" belongs to India Women, not to India. */
function battedBy(inning: string, teams: string[]): string | undefined {
  const label = inning.toLowerCase();
  return teams.filter((team) => label.startsWith(team.toLowerCase())).sort((a, b) => b.length - a.length)[0];
}

/** How long to leave between two requests, given how many were made today. */
export function gapAfter(asked: number, now: Date): number {
  if (asked < RELAXED_AFTER) return GAP_MS;
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const left = midnight - now.getTime();
  return asked >= PER_DAY ? left : Math.max(GAP_MS, left / (PER_DAY - asked));
}

/**
 * Scores of real matches. They are fetched only when a fan's page asks, at most once for all fans and
 * all servers together, and kept in Postgres so that a restart doesn't use up the small daily limit.
 */
export class RealScoresService {
  private cached: { scores: RealScores; at: number } | null = null;
  private pending: Promise<RealScores> | null = null;
  lastError: string | null = null;

  constructor(
    private db: Db,
    private key: string | undefined,
    private fetcher: typeof fetch = fetch,
  ) {}

  status() {
    return { isOn: Boolean(this.key), lastError: this.lastError };
  }

  async latest(): Promise<RealScores> {
    if (!this.key) return { matches: [], updatedAt: null };
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.scores;
    this.pending ??= this.load().finally(() => (this.pending = null));
    return this.pending;
  }

  private async load(): Promise<RealScores> {
    let row = await this.read();
    if (await this.claim(row)) {
      await this.refresh();
      row = await this.read();
    }
    const scores = { matches: row?.matches ?? [], updatedAt: row?.updatedAt?.toISOString() ?? null };
    this.cached = { scores, at: Date.now() };
    return scores;
  }

  private async read() {
    const [row] = await this.db.select().from(realScores);
    return row;
  }

  /** True for the one server and request that should fetch now. */
  private async claim(row: typeof realScores.$inferSelect | undefined): Promise<boolean> {
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    if (!row) {
      return (await this.db.insert(realScores).values({ askedAt: now, day, asked: 1 }).onConflictDoNothing().returning()).length > 0;
    }
    const asked = row.day === day ? row.asked : 0;
    if (now.getTime() - row.askedAt.getTime() < gapAfter(asked, now)) return false;
    const claimed = await this.db
      .update(realScores)
      .set({ askedAt: now, day, asked: asked + 1 })
      .where(and(eq(realScores.id, true), eq(realScores.day, row.day), eq(realScores.asked, row.asked)))
      .returning({ id: realScores.id });
    return claimed.length > 0;
  }

  /** If this fails, fans keep the scores from before, with the time they arrived. */
  private async refresh() {
    try {
      const response = await this.fetcher(`${API}?${new URLSearchParams({ apikey: this.key!, offset: '0' })}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body = responseBody.safeParse(await response.json().catch(() => null)).data;
      if (!response.ok || body?.status !== 'success' || !body.data) {
        this.lastError = `HTTP ${response.status}`;
        return;
      }
      await this.db.update(realScores).set({ matches: readMatches(body.data), updatedAt: new Date() });
      this.lastError = null;
    } catch {
      // The error itself could hold the address, and with it the key.
      this.lastError = 'No answer';
    }
  }
}
