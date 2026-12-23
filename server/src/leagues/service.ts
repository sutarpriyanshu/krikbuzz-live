import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { leagueLoads, leagueMatches, leaguePerformances as line, playerNames } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { leagueById, LEAGUES, type League } from './leagues.js';
import { openFixtures, scheduledTeams, seasonAhead } from './schedule.js';
import { scoreText } from './scorecard.js';
import type { Card, Figures, Fixture, Leader, LeagueDetail, LeagueMatch, LeagueSummary, Player, ResultSummary, SearchResults } from './types.js';

/** New results arrive at most every few hours, so a short memory saves nearly all the work. */
const KEEP_MS = 60_000;
const MAX_KEPT = 300;
const TOP = 10;
const RECENT = 10;
/** A season with no schedule here counts as ongoing until this long after its last result. */
const ONGOING_MS = 6 * 86_400_000;

type MatchRow = Pick<typeof leagueMatches.$inferSelect, 'id' | 'league' | 'season' | 'playedOn' | 'stage' | 'teams' | 'venue' | 'result'> & { totals: Total[] };
type Total = { team: string; runs: number; wickets: number; balls: number };
interface SearchIndex {
  teams: SearchResults['teams'];
  players: (SearchResults['players'][number] & { names: string[][] })[];
}

const matchColumns = {
  id: leagueMatches.id,
  league: leagueMatches.league,
  season: leagueMatches.season,
  playedOn: leagueMatches.playedOn,
  stage: leagueMatches.stage,
  teams: leagueMatches.teams,
  venue: leagueMatches.venue,
  result: leagueMatches.result,
  // Only the totals, because the whole cards of a season are about a megabyte.
  totals: sql<Total[]>`(select coalesce(jsonb_agg(jsonb_build_object('team', i->'team', 'runs', i->'runs', 'wickets', i->'wickets', 'balls', i->'balls') order by n), '[]')
    from jsonb_array_elements(${leagueMatches.card}->'innings') with ordinality as innings(i, n))`,
};

/** Runs by a bowler for each wicket decide between equal hauls, so 4 for 10 beats 4 for 30. */
const bestHaul = (part: SQL) => sql<number | null>`(array_agg(${part} order by ${line.wickets} desc, ${line.conceded}) filter (where ${line.ballsBowled} > 0 or ${line.wickets} > 0))[1]`;
const sum = (column: SQL | typeof line.runs) => sql<number>`coalesce(sum(${column}), 0)::int`;
const countWhere = (condition: SQL) => sql<number>`(count(*) filter (where ${condition}))::int`;

const figureColumns = {
  matches: sql<number>`count(*)::int`,
  innings: sql<number>`count(${line.runs})::int`,
  runs: sum(line.runs),
  ballsFaced: sum(sql`${line.ballsFaced}`),
  fours: sum(sql`${line.fours}`),
  sixes: sum(sql`${line.sixes}`),
  highest: sql<number | null>`max(${line.runs})`,
  highestNotOut: sql<boolean>`coalesce((array_agg(not ${line.isOut} order by ${line.runs} desc, ${line.isOut}) filter (where ${line.runs} is not null))[1], false)`,
  outs: countWhere(sql`${line.isOut}`),
  fifties: countWhere(sql`${line.runs} between 50 and 99`),
  hundreds: countWhere(sql`${line.runs} >= 100`),
  ballsBowled: sum(sql`${line.ballsBowled}`),
  conceded: sum(sql`${line.conceded}`),
  wickets: sum(sql`${line.wickets}`),
  bestWickets: bestHaul(sql`${line.wickets}`),
  bestRuns: bestHaul(sql`${line.conceded}`),
  catches: sum(sql`${line.catches}`),
};

/** Schedules, results, scorecards and player figures of real leagues. */
export class LeagueService {
  private kept = new Map<string, { value: Promise<unknown>; until: number }>();

  constructor(
    private db: Db,
    private now: () => Date = () => new Date(),
  ) {}

  async status() {
    const loads = await this.db.select({ league: leagueLoads.league, checkedAt: leagueLoads.checkedAt }).from(leagueLoads);
    return { checked: Object.fromEntries(loads.map(({ league, checkedAt }) => [league, checkedAt.toISOString()])) };
  }

  list(): Promise<LeagueSummary[]> {
    return this.keep('list', async () => {
      const order = { ongoing: 0, upcoming: 1, finished: 2 };
      const summaries = await Promise.all(LEAGUES.map((league) => this.summary(league)));
      return summaries.sort((a, b) => order[a.phase] - order[b.phase]);
    });
  }

  detail(id: string, wantedSeason?: string): Promise<LeagueDetail> {
    const league = this.find(id);
    return this.keep(`detail ${id} ${wantedSeason}`, async () => {
      const [summary, seasons] = await Promise.all([this.summary(league), this.seasons(id)]);
      if (wantedSeason && !seasons.includes(wantedSeason)) throw new ApiError(404, 'season_not_found', 'There is no such season.');
      const season = wantedSeason ?? seasons[0] ?? '';
      const [results, runs, wickets, sixes] = await Promise.all([
        this.results(id, season),
        this.leaders(id, season, line.runs),
        this.leaders(id, season, line.wickets),
        this.leaders(id, season, line.sixes),
      ]);
      const isAhead = season === seasonAhead(id);
      const teams = new Set([...results.flatMap((match) => match.teams), ...(isAhead ? scheduledTeams(id) : [])]);
      return {
        league: summary,
        seasons,
        season,
        teams: [...teams].sort(),
        fixtures: isAhead ? openFixtures(id, results, this.now()) : [],
        results: results.map(toResult),
        leaders: { runs, wickets, sixes },
      };
    });
  }

  async match(id: string): Promise<LeagueMatch> {
    const [match] = await this.db.select({ ...matchColumns, card: leagueMatches.card }).from(leagueMatches).where(eq(leagueMatches.id, id));
    if (!match) throw new ApiError(404, 'match_not_found', 'There is no such match.');
    return { ...toResult(match), leagueName: leagueName(match.league), card: match.card satisfies Card };
  }

  async player(id: string): Promise<Player> {
    const ofPlayer = eq(line.playerId, id);
    const played = this.db.select().from(line).innerJoin(leagueMatches, eq(line.matchId, leagueMatches.id)).where(ofPlayer);
    const [[total], leagues, teams, recent, names] = await Promise.all([
      this.db.select(figureColumns).from(line).where(ofPlayer),
      this.db
        .select({ league: leagueMatches.league, first: sql<string>`min(${leagueMatches.playedOn})::text`, last: sql<string>`max(${leagueMatches.playedOn})::text`, ...figureColumns })
        .from(line)
        .innerJoin(leagueMatches, eq(line.matchId, leagueMatches.id))
        .where(ofPlayer)
        .groupBy(leagueMatches.league)
        .orderBy(desc(sql`count(*)`)),
      this.db
        .select({ team: line.team })
        .from(line)
        .innerJoin(leagueMatches, eq(line.matchId, leagueMatches.id))
        .where(ofPlayer)
        .groupBy(line.team)
        .orderBy(desc(sql`max(${leagueMatches.playedOn})`)),
      played.orderBy(desc(leagueMatches.playedOn), desc(leagueMatches.id)).limit(RECENT),
      this.db.select({ name: playerNames.name }).from(playerNames).where(eq(playerNames.playerId, id)),
    ]);
    if (!total || !recent[0]) throw new ApiError(404, 'player_not_found', 'There is no such player.');
    return {
      id,
      name: fullName(recent[0].league_performances.name, names.map(({ name }) => name)),
      teams: teams.map(({ team }) => team),
      total: total satisfies Figures,
      leagues: leagues.map((row) => ({ ...row, leagueName: leagueName(row.league) })),
      recent: recent.map(({ league_performances: p, league_matches: m }) => ({
        matchId: m.id,
        league: m.league,
        playedOn: m.playedOn,
        team: p.team,
        opponent: m.teams.find((team) => team !== p.team) ?? '',
        batting: p.runs === null ? null : { runs: p.runs, balls: p.ballsFaced ?? 0, isOut: p.isOut ?? false },
        bowling: p.ballsBowled === null ? null : { balls: p.ballsBowled, runs: p.conceded ?? 0, wickets: p.wickets ?? 0 },
      })),
    };
  }

  /** Finds leagues, teams and players, and the matches between the teams that were named. */
  async search(query: string): Promise<SearchResults> {
    const words = wordsOf(query);
    if (words.length === 0) return { leagues: [], teams: [], players: [], matches: [] };
    const { teams, players } = await this.keep('index', () => this.searchIndex());

    const leagues = LEAGUES.filter(({ name, short }) => allMatch(words, wordsOf(`${name} ${short}`))).map(({ id, name }) => ({ id, name }));
    // "Stars v Heat" asks for the matches between two teams.
    const sides = query.split(/\s+(?:v|vs|versus)\.?\s+/i).map(wordsOf);
    const named = sides.map((side) => new Set(side.length ? teams.filter(({ name }) => allMatch(side, teamWords(name))).map(({ name }) => name) : []));
    const foundTeams = teams.filter(({ name }) => named.some((names) => names.has(name)));
    return {
      leagues,
      teams: foundTeams.slice(0, 8),
      players: players
        .filter((player) => player.names.some((name) => isNamed(name, words)))
        .slice(0, 12)
        .map(({ names: _, ...player }) => player),
      matches: named.every((names) => names.size > 0) ? await this.matchesOf(named.slice(0, 2).map((names) => [...names])) : [],
    };
  }

  private find(id: string): League {
    const league = leagueById(id);
    if (!league) throw new ApiError(404, 'league_not_found', 'There is no such league.');
    return league;
  }

  private async summary({ id, name, watch }: League): Promise<LeagueSummary> {
    const [[counts], seasons, [last]] = await Promise.all([
      this.db
        .select({ matches: sql<number>`count(*)::int`, last: sql<string | null>`max(${leagueMatches.playedOn})::text` })
        .from(leagueMatches)
        .where(eq(leagueMatches.league, id)),
      this.seasons(id),
      this.db.select({ stage: leagueMatches.stage }).from(leagueMatches).where(eq(leagueMatches.league, id)).orderBy(desc(leagueMatches.playedOn)).limit(1),
    ]);
    const season = seasons[0] ?? '';
    const now = this.now();
    const isAhead = season === seasonAhead(id);
    const played = isAhead ? await this.db.select(matchColumns).from(leagueMatches).where(inSeason(id, season)) : [];
    const fixtures: Fixture[] = isAhead ? openFixtures(id, played, now) : [];
    const next = fixtures.find(({ phase }) => phase === 'upcoming') ?? null;
    const live = fixtures.filter(({ phase }) => phase === 'live');
    const hasBegun = played.length > 0 || fixtures.some(({ phase }) => phase !== 'upcoming');
    const isRecent = counts!.last !== null && last?.stage !== 'Final' && now.getTime() - Date.parse(counts!.last) < ONGOING_MS;
    const isOngoing = isAhead ? hasBegun && (next !== null || live.length > 0) : isRecent;
    return {
      id,
      name,
      season,
      phase: isOngoing ? 'ongoing' : next ? 'upcoming' : 'finished',
      matches: counts!.matches,
      watch,
      live,
      next,
    };
  }

  /** Newest first, with the season whose schedule is out even before its first result. */
  private async seasons(league: string): Promise<string[]> {
    const rows = await this.db
      .select({ season: leagueMatches.season })
      .from(leagueMatches)
      .where(eq(leagueMatches.league, league))
      .groupBy(leagueMatches.season)
      .orderBy(desc(sql`max(${leagueMatches.playedOn})`));
    const ahead = seasonAhead(league);
    return [...new Set([...(ahead ? [ahead] : []), ...rows.map(({ season }) => season)])];
  }

  private results(league: string, season: string): Promise<MatchRow[]> {
    return this.db.select(matchColumns).from(leagueMatches).where(inSeason(league, season)).orderBy(desc(leagueMatches.playedOn), desc(leagueMatches.id));
  }

  private async matchesOf(sides: string[][]): Promise<ResultSummary[]> {
    const rows = await this.db
      .select(matchColumns)
      .from(leagueMatches)
      .where(and(...sides.map((names) => sql`${leagueMatches.teams} && ${sql.param(names)}::text[]`)))
      .orderBy(desc(leagueMatches.playedOn), desc(leagueMatches.id))
      .limit(6);
    return rows.map(toResult);
  }

  private async leaders(league: string, season: string, column: typeof line.runs | typeof line.wickets | typeof line.sixes): Promise<Leader[]> {
    const value = sql<number>`sum(${column})::int`;
    // For equal totals, fewer balls faced or runs conceded come first.
    const tieBreak = column === line.wickets ? sql`sum(${line.conceded})` : sql`sum(${line.ballsFaced})`;
    return this.db
      .select({
        playerId: line.playerId,
        name: sql<string>`max(${line.name})`,
        team: sql<string>`(array_agg(${line.team} order by ${leagueMatches.playedOn} desc))[1]`,
        matches: sql<number>`count(*)::int`,
        value,
      })
      .from(line)
      .innerJoin(leagueMatches, eq(line.matchId, leagueMatches.id))
      .where(inSeason(league, season))
      .groupBy(line.playerId)
      .having(sql`sum(${column}) > 0`)
      .orderBy(desc(value), tieBreak)
      .limit(TOP);
  }

  private async searchIndex(): Promise<SearchIndex> {
    const sides = this.db
      .select({ name: sql<string>`unnest(${leagueMatches.teams})`.as('name'), league: leagueMatches.league, playedOn: leagueMatches.playedOn })
      .from(leagueMatches)
      .as('sides');
    const [teams, players, names] = await Promise.all([
      this.db
        .select({ name: sides.name, league: sides.league })
        .from(sides)
        .groupBy(sides.name, sides.league)
        .orderBy(desc(sql`max(${sides.playedOn})`), sides.name),
      this.db
        .select({
          id: line.playerId,
          name: sql<string>`max(${line.name})`,
          team: sql<string>`(array_agg(${line.team} order by ${leagueMatches.playedOn} desc))[1]`,
          matches: sql<number>`count(*)::int`,
        })
        .from(line)
        .innerJoin(leagueMatches, eq(line.matchId, leagueMatches.id))
        .groupBy(line.playerId)
        .orderBy(desc(sql`count(*)`)),
      this.db.select().from(playerNames),
    ]);
    const namesOf = new Map<string, string[]>();
    for (const { playerId, name } of names) namesOf.set(playerId, [...(namesOf.get(playerId) ?? []), name]);
    const known = new Set(teams.map(({ name, league }) => `${league} ${name}`));
    const scheduled = LEAGUES.flatMap(({ id }) => scheduledTeams(id).map((name) => ({ name, league: id }))).filter(({ name, league }) => !known.has(`${league} ${name}`));
    return {
      teams: [...teams, ...scheduled].map((team) => ({ ...team, leagueName: leagueName(team.league) })),
      players: players.map((player) => {
        const others = namesOf.get(player.id) ?? [];
        return { ...player, name: fullName(player.name, others), names: [player.name, ...others].map(wordsOf) };
      }),
    };
  }

  /** Remembers an answer for a minute, and shares it between fans who ask at the same time. */
  private keep<T>(key: string, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const found = this.kept.get(key);
    if (found && found.until > now) return found.value as Promise<T>;
    if (this.kept.size >= MAX_KEPT) this.kept.clear();
    const value = load();
    this.kept.set(key, { value, until: now + KEEP_MS });
    value.catch(() => this.kept.delete(key));
    return value;
  }
}

const inSeason = (league: string, season: string) => and(eq(leagueMatches.league, league), eq(leagueMatches.season, season));
const leagueName = (id: string) => leagueById(id)?.name ?? id;

function toResult({ id, league, season, playedOn, stage, venue, teams, result, totals }: MatchRow): ResultSummary {
  const scoreOf = (team: string) => {
    const total = totals.find((item) => item.team === team);
    return { team, score: total ? scoreText(total) : null };
  };
  // The side that batted first comes first, as on a scorecard.
  const [first, second] = totals[0]?.team === teams[1] ? [teams[1]!, teams[0]!] : [teams[0]!, teams[1]!];
  return { id, league, season, playedOn, stage, venue, teams: [scoreOf(first), scoreOf(second)], result };
}

export const wordsOf = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** Short names that aren't just the first letters. */
const NICKNAMES: Record<string, string> = { 'Sunrisers Hyderabad': 'srh', 'Punjab Kings': 'pbks', 'Kings XI Punjab': 'kxip' };

/** The words of a team's name, and what fans shorten it to, such as "csk". */
const teamWords = (name: string) => {
  const words = wordsOf(name);
  return [...words, words.map((word) => word[0]).join(''), ...(NICKNAMES[name] ? [NICKNAMES[name]] : [])];
};

const allMatch = (wanted: string[], words: string[]) => wanted.length > 0 && wanted.every((want) => words.some((word) => word.startsWith(want)));

/**
 * Scorecards name players by initials, such as "V Kohli" or "JJ Bumrah". So the surname has to match,
 * and a first name counts if its first letter is the first initial.
 */
export function isNamed(name: string[], wanted: string[]): boolean {
  if (allMatch(wanted, name)) return true;
  const [first, ...rest] = wanted;
  return rest.length > 0 && name.length > 1 && name[0]!.length <= 4 && name[0]![0] === first![0] && allMatch(rest, name.slice(1));
}

/** "Virat Kohli" for "V Kohli", if it is among the other names. Scorecards keep the short form. */
export function fullName(name: string, others: string[]): string {
  const [first, ...rest] = wordsOf(name);
  const surname = rest.at(-1);
  if (!surname || first!.length > 4) return name;
  const isFuller = (other: string) => {
    const words = wordsOf(other);
    return words.length === 2 && words[0]!.length > 2 && words[0]![0] === first![0] && words[1] === surname;
  };
  return others.find(isFuller) ?? name;
}
