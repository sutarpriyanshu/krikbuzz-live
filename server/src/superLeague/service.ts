import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, max, sql } from 'drizzle-orm';
import { scoreOf } from '../cricket/scoring.js';
import type { Random } from '../cricket/simulator.js';
import { ALL_PLAYERS, TEAMS } from '../cricket/teams.js';
import { leagueVenue, venueOf } from '../cricket/venues.js';
import type { Innings, MatchState } from '../cricket/types.js';
import type { Db, Transaction } from '../db/client.js';
import {
  alertSubscriptions,
  balls,
  chatMessages,
  inningsSummaries,
  matches as matchRows,
  matchLoops,
  overResults,
  predictions,
  superMatches,
  type SuperMatch,
} from '../db/schema.js';
import type { MatchService } from '../match/service.js';
import { drawSeason } from './schedule.js';
import { standingsOf } from './standings.js';
import type { InningsLine, Standing, SuperFixture, SuperLeader, SuperLeagueView } from './types.js';

const NAMES = TEAMS.map(({ name }) => name);
const PLAYERS = new Set(ALL_PLAYERS);
/** Besides the demo match. Each one costs a database write for every ball. */
const MAX_LIVE = 3;
const QUALIFY = 4;
/** Between the final and the next season, counted in balls. */
const BREAK = 100;
/** A match this many balls late moves the rest of the schedule with it, so the times shown stay true. */
const LATE = 60;
/** Seasons whose scorecards, balls, chats and predictions are kept. Results are kept for good. */
const KEEP_SEASONS = 2;
const LEADERS = 5;
const CHAMPIONS = 10;
/** Every fan on the league page asks for the same thing. */
const VIEW_LASTS_MS = 1500;

const lineOf = ({ battingTeam: team, runs, wickets, balls }: Innings): InningsLine => ({ team, runs, wickets, balls });

const toFixture = ({ id, number, stage, home, away, startsAt }: SuperMatch): SuperFixture => ({
  id,
  number,
  stage,
  home,
  away,
  startsAt: startsAt.toISOString(),
  venue: venueOf(leagueVenue(stage, home)),
});

/** Runs an endless league of invented teams: draws each season, starts its matches and keeps its table. */
export class SuperLeague {
  private view: { at: number; value: Promise<SuperLeagueView> } | undefined;
  private leaders: { key: string; value: Promise<SuperLeagueView['leaders']> } | undefined;

  constructor(
    private db: Db,
    private matches: MatchService,
    /** Time between two balls of one match. Everything on the schedule follows from it. */
    private options: { ballMs: number; random?: Random },
  ) {}

  /** Starts what is due, and returns the ids of the matches that need their next ball. Only one server may call this. */
  async liveMatches(): Promise<string[]> {
    const now = Date.now();
    let season = await this.currentSeason();
    if (season.length === 0) season = await this.startSeason(1, now);
    else if (season.at(-1)!.endedAt) season = await this.startSeason(season[0]!.season + 1, now + BREAK * this.options.ballMs);

    const live = season.filter(({ startedAt, endedAt }) => startedAt && !endedAt);
    const waiting = season.filter(({ startedAt }) => !startedAt);
    const busy = new Set(live.flatMap(({ home, away }) => [home, away]));
    for (const match of waiting) {
      const isReady = match.home && match.away && !busy.has(match.home) && !busy.has(match.away);
      if (match.startsAt.getTime() > now || !isReady || live.length >= MAX_LIVE) continue;
      await this.start(match);
      busy.add(match.home).add(match.away);
      live.push(match);
    }
    const late = waiting.filter((match) => !live.includes(match)).map(({ startsAt }) => now - startsAt.getTime());
    if (Math.max(...late) > LATE * this.options.ballMs) await this.delay(season[0]!.season, Math.max(...late));
    return live.map(({ id }) => id);
  }

  /** Stores the result of a match that is over. */
  async settle(id: string) {
    const { state } = await this.matches.get(id);
    if (!state.result) return;
    await this.db.transaction(async (tx) => {
      const [match] = await tx.select().from(superMatches).where(eq(superMatches.id, id)).for('update');
      if (!match || match.endedAt) return;
      const table = await this.table(tx, match.season);
      await tx
        .update(superMatches)
        .set({ ...outcomeOf(match, state, table), innings: state.innings.map(lineOf), endedAt: sql`now()` })
        .where(eq(superMatches.id, id));
      await this.fillKnockouts(tx, match.season);
    });
    this.view = undefined;
  }

  read(): Promise<SuperLeagueView> {
    if (!this.view || Date.now() - this.view.at > VIEW_LASTS_MS) {
      const value = this.load();
      this.view = { at: Date.now(), value };
      value.catch(() => (this.view = undefined));
    }
    return this.view.value;
  }

  private async load(): Promise<SuperLeagueView> {
    const season = await this.currentSeason();
    const results = season.filter(({ endedAt }) => endedAt);
    const live = season.filter(({ startedAt, endedAt }) => startedAt && !endedAt);
    const states = await Promise.all(live.map(({ id }) => this.matches.get(id)));
    const number = season[0]?.season ?? 1;
    const key = `${number} ${results.length}`;
    if (this.leaders?.key !== key) this.leaders = { key, value: this.loadLeaders(results.map(({ id }) => id)) };
    const leaders = await this.leaders.value.catch((error) => {
      this.leaders = undefined;
      throw error;
    });
    const finals = await this.db
      .select()
      .from(superMatches)
      .where(and(eq(superMatches.stage, 'Final'), isNotNull(superMatches.winner)))
      .orderBy(desc(superMatches.season))
      .limit(CHAMPIONS);
    return {
      season: number,
      qualify: QUALIFY,
      standings: standingsOf(NAMES, leagueResults(season)),
      live: live.map((match, i) => {
        const { innings } = states[i]!.state;
        return { ...toFixture(match), innings: innings.map(lineOf), target: innings.at(-1)!.target };
      }),
      upcoming: season.filter(({ startedAt }) => !startedAt).map(toFixture),
      results: results
        .sort((a, b) => b.endedAt!.getTime() - a.endedAt!.getTime())
        .map((match) => ({ ...toFixture(match), innings: match.innings!, winner: match.winner, result: match.result! })),
      leaders,
      champions: finals.map(({ season, winner, home, away }) => ({ season, team: winner!, runnerUp: (winner === home ? away : home)! })),
    };
  }

  /** In the order of the schedule. */
  private async currentSeason(): Promise<SuperMatch[]> {
    const latest = this.db.select({ season: max(superMatches.season) }).from(superMatches);
    return this.db.select().from(superMatches).where(eq(superMatches.season, sql`(${latest})`)).orderBy(asc(superMatches.number));
  }

  private startSeason(season: number, startsAt: number): Promise<SuperMatch[]> {
    const { ballMs, random = Math.random } = this.options;
    const rows = drawSeason(NAMES, random).map(({ stage, home, away, startsAfter }, i) => ({
      id: `super-${season}-${String(i + 1).padStart(2, '0')}`,
      season,
      number: i + 1,
      stage,
      home,
      away,
      startsAt: new Date(startsAt + startsAfter * ballMs),
    }));
    return this.db.transaction(async (tx) => {
      await forget(tx, season - KEEP_SEASONS);
      return tx.insert(superMatches).values(rows).returning();
    });
  }

  private async start({ id, stage, number, home, away }: SuperMatch) {
    const sides = [home, away].map((name) => TEAMS.find((team) => team.name === name)!);
    const isHomeFirst = (this.options.random ?? Math.random)() < 0.5;
    const [battingFirst, bowlingFirst] = (isHomeFirst ? sides : sides.toReversed()) as [(typeof TEAMS)[number], (typeof TEAMS)[number]];
    const title = `Super League, ${stage === 'League' ? `match ${number}` : stage.toLowerCase()}`;
    await this.db.transaction(async (tx) => {
      await this.matches.create(tx, { id, title, fixture: { battingFirst, bowlingFirst, venue: leagueVenue(stage, home) } });
      await tx.update(superMatches).set({ startedAt: sql`now()` }).where(eq(superMatches.id, id));
    });
    this.view = undefined;
  }

  private async delay(season: number, ms: number) {
    await this.db
      .update(superMatches)
      .set({ startsAt: sql`${superMatches.startsAt} + ${ms} * interval '1 millisecond'` })
      .where(and(eq(superMatches.season, season), isNull(superMatches.startedAt)));
  }

  private async table(tx: Transaction, season: number): Promise<Standing[]> {
    return standingsOf(NAMES, leagueResults(await tx.select().from(superMatches).where(eq(superMatches.season, season))));
  }

  /** First plays fourth and second plays third. The winners meet in the final. */
  private async fillKnockouts(tx: Transaction, season: number) {
    const rows = await tx.select().from(superMatches).where(eq(superMatches.season, season));
    if (rows.some(({ stage, endedAt }) => stage === 'League' && !endedAt)) return;
    const set = (stage: SuperMatch['stage'], home: string, away: string) =>
      tx.update(superMatches).set({ home, away }).where(and(eq(superMatches.season, season), eq(superMatches.stage, stage), isNull(superMatches.home)));
    const [first, second, third, fourth] = (await this.table(tx, season)).map(({ team }) => team) as [string, string, string, string];
    await set('Semi-final 1', first, fourth);
    await set('Semi-final 2', second, third);
    const [one, two] = (['Semi-final 1', 'Semi-final 2'] as const).map((stage) => rows.find((row) => row.stage === stage)!.winner);
    if (one && two) await set('Final', one, two);
  }

  private async loadLeaders(ids: string[]): Promise<SuperLeagueView['leaders']> {
    if (ids.length === 0) return { runs: [], wickets: [] };
    const cards = await this.db.select({ state: matchLoops.finalState }).from(matchLoops).where(inArray(matchLoops.matchId, ids));
    const totals = { runs: new Map<string, SuperLeader>(), wickets: new Map<string, SuperLeader>() };
    const add = (board: keyof typeof totals, name: string, team: string, value: number) => {
      // A season can hold matches from before a squad changed.
      if (!PLAYERS.has(name)) return;
      const row = totals[board].get(name) ?? { name, team, value: 0, matches: 0 };
      totals[board].set(name, { ...row, value: row.value + value, matches: row.matches + 1 });
    };
    for (const inn of cards.flatMap(({ state }) => state?.innings ?? [])) {
      for (const { name, status, runs } of inn.batting) if (status !== 'yetToBat') add('runs', name, inn.battingTeam, runs);
      for (const { name, wickets } of inn.bowling) add('wickets', name, inn.bowlingTeam, wickets);
    }
    const top = (board: Map<string, SuperLeader>) =>
      [...board.values()]
        .filter(({ value }) => value > 0)
        .sort((a, b) => b.value - a.value || a.matches - b.matches || a.name.localeCompare(b.name))
        .slice(0, LEADERS);
    return { runs: top(totals.runs), wickets: top(totals.wickets) };
  }
}

const leagueResults = (season: SuperMatch[]) =>
  season
    .filter(({ stage, endedAt }) => stage === 'League' && endedAt)
    .sort((a, b) => a.endedAt!.getTime() - b.endedAt!.getTime())
    .map(({ winner, innings }) => ({ winner, innings: innings! }));

/** A tie in a knockout match goes to the team that finished higher in the table. */
export function outcomeOf({ stage }: Pick<SuperMatch, 'stage'>, { innings, result }: MatchState, table: Pick<Standing, 'team'>[]): { winner: string | null; result: string } {
  const [first, second] = innings.map(scoreOf) as [ReturnType<typeof scoreOf>, ReturnType<typeof scoreOf>];
  if (first.runs !== second.runs) return { winner: (first.runs > second.runs ? first : second).battingTeam, result: result! };
  if (stage === 'League') return { winner: null, result: result! };
  const winner = table.find(({ team }) => team === first.battingTeam || team === second.battingTeam)!.team;
  return { winner, result: `Match tied. ${winner} ${stage === 'Final' ? 'win the title' : 'go through'}, because they finished higher in the table` };
}

/** Deletes everything about the matches of old seasons except their results. The disk is small. */
async function forget(tx: Transaction, season: number) {
  const old = tx.select({ id: superMatches.id }).from(superMatches).where(lte(superMatches.season, season));
  for (const table of [predictions, overResults, chatMessages, inningsSummaries, alertSubscriptions, balls, matchLoops]) {
    await tx.delete(table).where(inArray(table.matchId, old));
  }
  await tx.delete(matchRows).where(inArray(matchRows.id, old));
}
