import { and, eq, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { realMatches, smallUsage } from '../db/schema.js';
import { dayOf, hoursOf } from './plan.js';
import { WITHOUT_NEWS, type RealCard, type RealMatch, type RealSide, type SmallScore } from './types.js';

const API = 'https://api.cricapi.com/v1';
const TIMEOUT_MS = 15_000;
/** The free plan allows 100 requests a day. A scorecard counts as ten. */
export const SMALL_PER_DAY = 100;
const SPARE = 5;
const CARD_COST = 10;
const MAX_CARDS = 4;
/** Right after the end, the scorecard often still lacks an innings. */
const CARD_AFTER_MS = 30 * 60_000;
const MAX_TRIES = 2;
const PAGE = 25;
const MAX_PAGES = 3;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const SHORTEST_GAP = 5 * MINUTE;
const LONGEST_GAP = 45 * MINUTE;
/** Start times of the two services can differ a little. */
const SAME_START_MS = 3 * 60 * MINUTE;

const listOf = <T extends z.ZodType>(item: T) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((items) => items.flatMap((value): z.output<T>[] => {
      const parsed = item.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    }));
const amount = z.coerce.number().catch(0);
const inningsScore = z.object({ r: amount, w: amount, o: amount, inning: z.string() });
const gameBody = z.object({
  id: z.string(),
  matchType: z.string().nullish(),
  status: z.string(),
  dateTimeGMT: z.string(),
  teams: z.tuple([z.string(), z.string()]),
  score: listOf(inningsScore),
  matchStarted: z.boolean().catch(false),
  matchEnded: z.boolean().catch(false),
});
type Game = z.infer<typeof gameBody>;
const answerBody = z.object({ status: z.string(), data: z.unknown(), info: z.object({ hitsToday: amount, totalRows: amount }).partial().nullish() });
const person = z.object({ name: z.string() });
const cardBody = z.object({
  score: listOf(inningsScore),
  scorecard: listOf(
    z.object({
      inning: z.string(),
      batting: listOf(z.object({ batsman: person, 'dismissal-text': z.string().nullish(), r: amount, b: amount, '4s': amount, '6s': amount })),
      bowling: listOf(z.object({ bowler: person, o: amount, m: amount, r: amount, w: amount, eco: amount })),
    }),
  ),
});

export const readGames = (data: unknown) => listOf(gameBody).parse(data);

/** "Hyderabad (India)" and "Jammu & Kashmir" are written in other ways elsewhere. */
const plain = (name: string) => name.toLowerCase().replace(/\(.*?\)/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
/** An innings is named like "Thailand Inning 1", and by mistake sometimes "Thailand,Uzbekistan Inning 1". */
const isOf = (inning: string, team: string) => plain(inning).startsWith(plain(team));

export function gameOf(match: RealMatch, games: Game[]): Game | undefined {
  const names = match.teams.map(({ name }) => plain(name)).sort().join();
  return games.find(
    ({ teams, dateTimeGMT }) => teams.map(plain).sort().join() === names && Math.abs(Date.parse(`${dateTimeGMT}Z`) - Date.parse(match.startsAt)) <= SAME_START_MS,
  );
}

/** Null while there is no score and no result yet. */
export function scoreOf(match: RealMatch, game: Game, now: Date): SmallScore | null {
  const isOver = game.matchEnded || /\b(won|tied|drawn|no result|abandoned|cancelled)\b/i.test(game.status);
  if (!isOver && (!game.matchStarted || game.score.length === 0)) return null;
  const limit = /t20/i.test(match.format) ? 20 : /od/i.test(match.format) || /one-day/i.test(match.format) ? 50 : null;
  const target = game.score.length === 2 ? game.score[0]!.r + 1 : null;
  const teams = match.teams.map((side): RealSide => {
    const own = game.score.filter(({ inning }) => isOf(inning, side.name));
    const last = own.at(-1);
    const isLast = last !== undefined && last === game.score.at(-1);
    const isChasing = isLast && target !== null;
    const overs = last && isLast && (isChasing || !isOver) ? `${last.o}${!isOver && limit ? `/${limit}` : ''} ov${isChasing ? `, T:${target}` : ''}` : null;
    return { ...side, score: own.map(({ r, w }) => (w === 10 ? `${r}` : `${r}/${w}`)).join(' & ') || null, info: overs, isChasing };
  }) as [RealSide, RealSide];
  return { gameId: game.id, phase: isOver ? 'finished' : 'live', status: isOver ? 'Finished' : 'In play', report: game.status.replace(/\bwkts?\b/, (word) => (word === 'wkt' ? 'wicket' : 'wickets')), teams, at: now.toISOString(), card: null, cardTries: 0 };
}

/** Null for one that isn't complete yet. */
export function readSmallCard(data: unknown, match: RealMatch): RealCard | null {
  const parsed = cardBody.safeParse(data);
  if (!parsed.success || parsed.data.scorecard.length === 0) return null;
  const { score, scorecard } = parsed.data;
  const isBehind = ({ batting }: (typeof scorecard)[number], i: number) => i < scorecard.length - 1 && batting.some((item) => item['dismissal-text'] === 'batting');
  if (scorecard.length < score.length || scorecard.some(isBehind)) return null;
  return {
    isFinal: true,
    batters: [],
    bowlers: [],
    innings: scorecard.map(({ inning, batting, bowling }, i) => {
      const total = score.find((item) => item.inning === inning) ?? score[i];
      const runs = total?.r ?? 0;
      return {
        team: match.teams.find(({ name }) => isOf(inning, name))?.name ?? inning,
        runs,
        wickets: total?.w ?? 0,
        overs: total?.o ?? 0,
        extras: Math.max(0, runs - batting.reduce((sum, { r }) => sum + r, 0)),
        batting: batting.map((item) => ({ name: item.batsman.name, howOut: (item['dismissal-text'] ?? '').replace(/^batting$/, '') || 'not out', runs: item.r, balls: item.b, fours: item['4s'], sixes: item['6s'] })),
        bowling: bowling.map(({ bowler, o, m, r, w, eco }) => ({ name: bowler.name, overs: o, maidens: m, runs: r, wickets: w, economy: eco })),
        notBatted: [],
        fallOfWickets: [],
      };
    }),
  };
}

/** The first service lists the match, it has begun, and there is no score. */
export const isUncovered = ({ status, report, teams, startsAt }: RealMatch, now: Date) =>
  WITHOUT_NEWS.includes(status) && !report && !teams.some(({ score }) => score) && Date.parse(startsAt) <= now.getTime();

export const hasWholeCard = ({ card, teams }: SmallScore) => (card?.innings.length ?? 0) >= teams.filter(({ score }) => score).length;
const lacksCard = (small: SmallScore) => !hasWholeCard(small) && (small.cardTries ?? 0) < MAX_TRIES;

/** The match with what the second service knows, if the first one knows nothing. */
export function completed(match: RealMatch, small: SmallScore | null, now: Date): RealMatch {
  if (!isUncovered(match, now)) return match;
  if (!small) return { ...match, phase: 'finished' };
  const { phase, status, report, teams } = small;
  return { ...match, phase, status, report, teams };
}

/**
 * Scores for the small matches that the first service lists without any, from cricketdata.org. It
 * works like the first one: a timer asks, once for all servers, and only while such a match is on.
 */
export class SmallScores {
  private lastError: string | null = null;

  constructor(
    private db: Db,
    private key: string | undefined,
    private options: { fetcher?: typeof fetch; now?: () => Date } = {},
  ) {}

  async status() {
    const [row] = await this.db.select().from(smallUsage);
    const isToday = row?.day === dayOf(this.now());
    return { isOn: Boolean(this.key), asked: isToday ? row.asked : 0, nextAt: row?.nextAt.toISOString() ?? null, lastError: this.lastError };
  }

  /** True if there is something new to show. */
  async tick(): Promise<boolean> {
    if (!this.key) return false;
    const now = this.now();
    const rows = await this.db.select().from(realMatches);
    const missing = rows.filter(({ match, small }) => !match.isMultiDay && isUncovered(match, now) && now.getTime() - Date.parse(match.startsAt) < 2 * hoursOf(match) && small?.phase !== 'finished');
    const ended = rows
      .filter(({ match, small }) => small?.phase === 'finished' && lacksCard(small) && now.getTime() - Date.parse(small.at) >= CARD_AFTER_MS && isUncovered(match, now))
      .sort((a, b) => Number(b.match.isBilateral) - Number(a.match.isBilateral));
    if (missing.length === 0 && ended.length === 0) return false;

    // Of two servers, the first one gets through. The other then sees a later time.
    const day = dayOf(now);
    await this.db.insert(smallUsage).values({ day, asked: 0, cards: 0, nextAt: now }).onConflictDoNothing();
    const [mine] = await this.db
      .update(smallUsage)
      .set({
        day,
        asked: sql`case when ${smallUsage.day} = ${day} then ${smallUsage.asked} else 0 end`,
        cards: sql`case when ${smallUsage.day} = ${day} then ${smallUsage.cards} else 0 end`,
        nextAt: new Date(now.getTime() + SHORTEST_GAP),
      })
      .where(and(eq(smallUsage.id, true), lte(smallUsage.nextAt, now)))
      .returning();
    if (!mine) return false;

    let { asked, cards } = mine;
    const spend = async (cost: number) => {
      asked += cost;
      if (cost === CARD_COST) cards += 1;
      await this.db.update(smallUsage).set({ asked, cards });
    };
    const save = (id: string, small: SmallScore) => this.db.update(realMatches).set({ small }).where(eq(realMatches.id, id));

    let isNew = false;
    let pages = 0;
    const over = new Set<string>();
    const waiting = new Map(missing.map((row) => [row.id, row]));
    for (let more = true; more && waiting.size > 0 && pages < MAX_PAGES && asked < SMALL_PER_DAY - SPARE; pages++) {
      await spend(1);
      const answer = await this.ask(`currentMatches?offset=${pages * PAGE}`);
      if (!answer) break;
      const { hitsToday, totalRows } = answer.info ?? {};
      // Its own count is the one that matters.
      if (hitsToday && hitsToday > asked) await spend(hitsToday - asked);
      const games = readGames(answer.data);
      for (const row of [...waiting.values()]) {
        const game = gameOf(row.match, games);
        if (!game) continue;
        waiting.delete(row.id);
        const small = scoreOf(row.match, game, now);
        if (!small) continue;
        await save(row.id, small);
        if (small.phase === 'finished') over.add(row.id);
        isNew = true;
      }
      more = (totalRows ?? 0) > (pages + 1) * PAGE;
    }

    for (const { id, match, small } of ended) {
      if (cards >= MAX_CARDS || asked + CARD_COST > SMALL_PER_DAY - SPARE) break;
      await spend(CARD_COST);
      const answer = await this.ask(`match_scorecard?id=${encodeURIComponent(small!.gameId)}`);
      await save(id, { ...small!, cardTries: (small!.cardTries ?? 0) + 1, card: answer && readSmallCard(answer.data, match) });
      isNew = true;
    }

    // What is left is spread over the play that is left, with some held back for final scorecards.
    const open = missing.filter(({ id }) => !over.has(id));
    const midnight = Math.floor(now.getTime() / DAY) * DAY + DAY;
    const ends = Math.min(midnight, Math.max(now.getTime(), ...open.map(({ match }) => Date.parse(match.startsAt) + hoursOf(match))));
    const held = CARD_COST * Math.min(open.length + over.size, MAX_CARDS - cards);
    const left = SMALL_PER_DAY - SPARE - asked - held;
    const isFound = waiting.size < missing.length;
    const gap = left > 0 && isFound ? ((ends - now.getTime()) * Math.max(1, pages)) / left : LONGEST_GAP;
    await this.db.update(smallUsage).set({ nextAt: new Date(now.getTime() + Math.min(LONGEST_GAP, Math.max(SHORTEST_GAP, gap))) });
    return isNew;
  }

  private now() {
    return this.options.now?.() ?? new Date();
  }

  private async ask(path: string) {
    try {
      // This service takes the key only in the address, so the address must never be logged.
      const response = await (this.options.fetcher ?? fetch)(`${API}/${path}&apikey=${encodeURIComponent(this.key!)}`, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
      const answer = response.ok ? answerBody.safeParse(await response.json()) : null;
      const isGood = answer?.success && answer.data.status === 'success';
      this.lastError = isGood ? null : `HTTP ${response.status}`;
      return isGood ? answer.data : null;
    } catch (error) {
      this.lastError = (error as Error).name;
      return null;
    }
  }
}
