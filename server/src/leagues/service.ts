import { and, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { leagueLoads, leagueMatches, leaguePerformances as line, leaguePlayers, playerNames, playerPhotos } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { PLANNED_SERIES } from './fixtures.js';
import { FORMATS, hasCards, isWomensLeague, leagueById, LEAGUES, MAIN_TEAMS, SERIES } from './leagues.js';
import { RANKED_PLAYERS, RANKINGS, RANKINGS_AS_OF, RANKINGS_URL } from './rankings.js';
import { openFixtures, openSeriesFixtures, plannedSeries, scheduledTeams, seasonAhead } from './schedule.js';
import { scoreText, type InningsTotal } from './scorecard.js';
import { currentName, extremesOf, groupBy, namesOfTeam, outcomeFor, recordOf, standingsOf } from './teams.js';
import {
  ALL_SEASONS,
  type CareerRow,
  type Figures,
  type Feat,
  type Fixture,
  type Format,
  type Leader,
  type Leaders,
  type LeagueDetail,
  type LeagueMatch,
  type LeagueSummary,
  type Player,
  type RankingBoard,
  type Rankings,
  type ResultSummary,
  type SearchResults,
  type SeriesList,
  type SeriesSummary,
  type Team,
  type TeamGroup,
} from './types.js';

/** New results arrive at most every few hours, so a short memory saves nearly all the work. */
const KEEP_MS = 5 * 60_000;
/** For this much longer an old answer is still given, while a new one is on its way. */
const STALE_MS = 60 * 60_000;
const MAX_KEPT = 300;
const TOP = 10;
const RECENT = 10;
const MAX_RESULTS = 100;
const LATEST_SERIES = 40;
/** Results and best performances on a team's page. */
const TEAM_RESULTS = 20;
const TEAM_FEATS = 5;
/** A league's teams are those who played in the last part of its latest season. */
const CURRENT_MS = 200 * 86_400_000;
const INTERNATIONAL: Format[] = ['Test', 'ODI', 'T20I'];
/** A season with no schedule here counts as ongoing until this long after its last result. */
const ONGOING_MS = 6 * 86_400_000;

type MatchRow = Omit<ResultSummary, 'teams' | 'contest'> & { event: string; teams: string[]; totals: (InningsTotal & { team: string })[] };
interface PlayedMatch {
  league: string;
  event: string;
  season: string;
  playedOn: string;
  teams: string[];
}
interface SearchIndex {
  teams: (SearchResults['teams'][number] & { names: string[] })[];
  players: (Omit<SearchResults['players'][number], 'photo'> & { names: string[][] })[];
}
interface DetailOptions {
  /** The name of the series, if `id` is `series`. */
  series?: string;
  season?: string;
  team?: string;
  format?: string;
}

/** Anything with a page of its own: a league, a tournament, a format or a series. */
interface Contest {
  id: string;
  name: string;
  where: SQL;
  season: SQL<string>;
  /** The season with scheduled matches, if there is one. */
  ahead?: string;
  scheduled: string[];
  isWomens?: boolean;
}

const { league, event, season, format, isWomens, playedOn, teams } = leagueMatches;
const newestFirst = [desc(playedOn), desc(leagueMatches.id)];
const teamOf = sql<string>`${teams}[${line.side} + 1]`;
const latestTeam = sql<string>`(array_agg(${teamOf} order by ${playedOn} desc))[1]`;

const matchColumns = {
  id: leagueMatches.id,
  league,
  event,
  season,
  format,
  isWomens,
  playedOn,
  stage: leagueMatches.stage,
  teams,
  venue: leagueMatches.venue,
  result: leagueMatches.result,
  // Only the totals, because the whole cards of a season are about a megabyte.
  totals: sql<MatchRow['totals']>`(select coalesce(jsonb_agg(jsonb_build_object('team', i->'team', 'runs', i->'runs', 'wickets', i->'wickets', 'balls', i->'balls') ||
      jsonb_strip_nulls(jsonb_build_object('declared', i->'declared', 'perOver', i->'perOver')) order by n), '[]')
    from jsonb_array_elements(${leagueMatches.card}->'innings') with ordinality as innings(i, n))`,
};

/** Runs by a bowler for each wicket decide between equal hauls, so 4 for 10 beats 4 for 30. */
const bestHaul = (part: SQL) => sql<number | null>`(array_agg(${part} order by ${line.wickets} desc, ${line.conceded}) filter (where ${line.ballsBowled} > 0 or ${line.wickets} > 0))[1]`;
const sum = (column: SQL | typeof line.runs) => sql<number>`coalesce(sum(${column}), 0)::int`;
const countWhere = (condition: SQL) => sql<number>`(count(*) filter (where ${condition}))::int`;

const figureColumns = {
  matches: countWhere(sql`${line.turn} = 0`),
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
  fiveWickets: countWhere(sql`${line.wickets} >= 5`),
  catches: sum(sql`${line.catches}`),
};

/** Schedules, results, scorecards and player figures of real cricket. */
export class LeagueService {
  private kept = new Map<string, { value: Promise<unknown>; until: number }>();

  constructor(
    private db: Db,
    private now: () => Date = () => new Date(),
  ) {}

  async status() {
    const loads = await this.db.select({ source: leagueLoads.source, checkedAt: leagueLoads.checkedAt }).from(leagueLoads);
    return { checked: Object.fromEntries(loads.map(({ source, checkedAt }) => [source, checkedAt.toISOString()])) };
  }

  /** Every league, tournament and format, with the ongoing ones first. */
  async list(): Promise<LeagueSummary[]> {
    const [totals, played] = await Promise.all([this.keep('totals', () => this.totals()), this.played()]);
    const now = this.now();
    const leagues = LEAGUES.map(({ id, name, section }): LeagueSummary => {
      const total = totals.leagues.find((row) => row.league === id);
      const ahead = seasonAhead(id);
      const fixtures = this.leagueFixtures(id, played);
      const { live, next } = glance(fixtures);
      const hasBegun = played.some((match) => match.league === id && match.season === ahead) || fixtures.some(({ phase }) => phase !== 'upcoming');
      const isRecent = total !== undefined && total.stage !== 'Final' && now.getTime() - Date.parse(total.last) < ONGOING_MS;
      const isOngoing = hasCards(id) && ahead ? hasBegun && (next !== null || live.length > 0) : isRecent || live.length > 0 || (!hasCards(id) && next !== null);
      const phase = isOngoing ? 'ongoing' : next ? 'upcoming' : 'finished';
      return { id, name, section, season: ahead ?? total?.season ?? '', phase, matches: total?.matches ?? 0, live, next };
    });
    const order = { ongoing: 0, upcoming: 1, finished: 2 };
    leagues.sort((a, b) => order[a.phase] - order[b.phase]);
    const formats = FORMATS.map((item): LeagueSummary => {
      const total = totals.formats.find((row) => row.format === item.format && row.isWomens === item.isWomens);
      const { next } = glance(this.formatFixtures(item, played));
      // Live matches are shown with their series.
      return { id: item.id, name: item.name, section: 'formats', season: '', phase: next ? 'ongoing' : 'finished', matches: total?.matches ?? 0, live: [], next };
    });
    return [...leagues, ...formats];
  }

  /** International series. Without a team or a year, these are the latest ones of the main teams. */
  async seriesList({ team = '', year = '', women = false }: { team?: string; year?: string; women?: boolean } = {}): Promise<SeriesList> {
    const all = (await this.allSeries()).filter((series) => series.isWomens === women);
    const isWanted = (series: SeriesSummary) => (team ? series.teams.includes(team) : series.teams.some((name) => MAIN_TEAMS.includes(name)));
    const yearsOf = ({ first, last }: SeriesSummary) => [...new Set([first, last].filter((day) => day !== null).map((day) => day.slice(0, 4)))];
    const wanted = all.filter((series) => isWanted(series) && (!year || yearsOf(series).includes(year)));
    const names = [...new Set(all.flatMap((series) => series.teams))].sort();
    return {
      series: year ? wanted : wanted.slice(0, LATEST_SERIES),
      years: [...new Set(all.flatMap(yearsOf))].sort().reverse(),
      teams: [...MAIN_TEAMS.filter((name) => names.includes(name)), ...names.filter((name) => !MAIN_TEAMS.includes(name))],
    };
  }

  async detail(id: string, options: DetailOptions = {}): Promise<LeagueDetail> {
    const contest = this.find(id, options.series);
    const key = `${id} ${options.series ?? ''}`;
    const played = await this.played();
    const seasons = await this.keep(`seasons ${key}`, () => this.seasons(contest));
    if (seasons.length === 0) throw new ApiError(404, 'league_not_found', 'There is no such series.');
    const wanted = options.season ?? seasons[0]!;
    if (wanted !== ALL_SEASONS && !seasons.includes(wanted)) throw new ApiError(404, 'season_not_found', 'There is no such season.');

    const inSeason = wanted === ALL_SEASONS ? contest.where : and(contest.where, eq(contest.season, wanted))!;
    const isAhead = wanted === ALL_SEASONS || wanted === (contest.ahead ?? seasons[0]);
    const all = isAhead ? this.fixturesOf(contest, played) : [];
    const sides = await this.keep(`sides ${key} ${wanted}`, () => this.sides(inSeason));
    const names = [...new Set([...sides.teams, ...(isAhead ? contest.scheduled : []), ...all.flatMap((fixture) => fixture.teams ?? [])])].sort();
    const formats = [...new Set([...sides.formats, ...all.map((fixture) => fixture.format)])];
    // A team or format from another season can't be chosen here.
    const team = names.find((name) => name === options.team) ?? '';
    const chosen = formats.find((name) => name === options.format) ?? '';

    const where = and(inSeason, team ? sql`${team} = any(${teams})` : undefined, chosen ? eq(format, chosen) : undefined)!;
    const stored = await this.keep(`detail ${key} ${wanted} ${team} ${chosen}`, async () => {
      const [results, [count], leaders, played] = await Promise.all([
        this.db.select(matchColumns).from(leagueMatches).where(where).orderBy(...newestFirst).limit(MAX_RESULTS),
        this.db.select({ matches: sql<number>`count(*)::int` }).from(leagueMatches).where(where),
        this.leaders(team ? and(where, sql`${teamOf} = ${team}`)! : where),
        team ? [] : this.db.select({ teams, result: leagueMatches.result }).from(leagueMatches).where(where),
      ]);
      return { results: results.map(toResult), matches: count!.matches, leaders, standings: standingsOf(played) };
    });
    return {
      id,
      name: contest.name,
      isSeries: id === SERIES,
      hasCards: hasCards(id),
      seasons,
      season: wanted,
      team,
      format: chosen,
      teams: names,
      formats,
      isWomens: contest.isWomens ?? stored.results[0]?.isWomens ?? false,
      fixtures: all.filter((fixture) => (!team || fixture.teams?.includes(team)) && (!chosen || fixture.format === chosen)),
      ...stored,
    };
  }

  async match(id: string): Promise<LeagueMatch> {
    const [match] = await this.db.select({ ...matchColumns, card: leagueMatches.card }).from(leagueMatches).where(eq(leagueMatches.id, id));
    if (!match) throw new ApiError(404, 'match_not_found', 'There is no such match.');
    return { ...toResult(match), card: match.card };
  }

  /** The ICC's rankings, with a link and a photo for each player who has them here. */
  rankings(): Promise<Rankings> {
    return this.keep('rankings', async () => {
      const ids = Object.values(RANKED_PLAYERS).map(({ id }) => id);
      const [stored, photos] = await Promise.all([this.db.select({ id: leaguePlayers.id }).from(leaguePlayers).where(inArray(leaguePlayers.id, ids)), this.photosOf(ids)]);
      const known = new Set(stored.map(({ id }) => id));
      const boards = RANKED.map((board) => ({
        ...board,
        rows: board.rows.map((row) => {
          const player = RANKED_PLAYERS[row.name];
          return { ...row, player: player ? { ...player, id: known.has(player.id) ? player.id : null, photo: photos.get(player.id) ?? null } : null };
        }),
      }));
      return { asOf: RANKINGS_AS_OF, url: RANKINGS_URL, boards };
    });
  }

  /** Everything a team did, or only in one format, tournament, league or year. */
  async team(name: string, { women = false, contest = '', year = '' }: { women?: boolean; contest?: string; year?: string } = {}): Promise<Team> {
    const names = namesOfTeam(name);
    const [stored, played] = await Promise.all([this.keep(`team ${names[0]} ${women} ${contest} ${year}`, () => this.loadTeam(names, women, contest, year)), this.played()]);
    const fixtures = this.teamFixtures(names, women, played).filter((fixture) => !stored.contest || fixture.format === stored.contest || fixture.league === stored.contest);
    if (stored.years.length === 0 && fixtures.length === 0) throw new ApiError(404, 'team_not_found', 'There is no such team.');
    return { ...stored, fixtures };
  }

  /** The national teams, then the teams of every league that is still played. */
  async teamList(): Promise<TeamGroup[]> {
    return this.keep('teams', async () => {
      const rows = await this.sidesPlayed();
      const nations = [false, true].map((isWomen): TeamGroup => {
        const known = new Set(rows.filter((row) => row.league === SERIES && row.isWomens === isWomen).map((row) => row.name));
        const others = [...known].filter((name) => !MAIN_TEAMS.includes(name)).sort();
        return { name: 'National teams', isNational: true, isWomens: isWomen, teams: MAIN_TEAMS.filter((name) => known.has(name)), others };
      });
      const clubs = LEAGUES.filter(({ section }) => section !== 'tournaments').map(({ id, name }): TeamGroup => {
        const ofLeague = rows.filter((row) => row.league === id);
        const newest = Math.max(...ofLeague.map((row) => Date.parse(row.last)));
        const current = ofLeague.filter((row) => newest - Date.parse(row.last) < CURRENT_MS).map((row) => row.name);
        return { name, isNational: false, isWomens: isWomensLeague({ name }), others: [], teams: [...new Set([...scheduledTeams(id), ...current].map(currentName))].sort() };
      });
      // The counties and states play in several competitions, and are listed once.
      const merged = groupBy(clubs, ({ isWomens: women, teams: names }) => `${women} ${names.join()}`).map(([, same]) => ({ ...same[0]!, name: same.map(({ name }) => name).join(', ') }));
      return [...nations, ...merged].filter((group) => group.teams.length > 0);
    });
  }

  player(id: string): Promise<Player> {
    return this.keep(`player ${id}`, () => this.loadPlayer(id));
  }

  /** Finds leagues, series, teams and players, and the matches between the teams that were named. */
  async search(query: string): Promise<SearchResults> {
    const words = wordsOf(query);
    if (words.length === 0) return { leagues: [], teams: [], series: [], players: [], matches: [] };
    const [index, series] = await Promise.all([this.keep('index', () => this.searchIndex()), this.allSeries()]);

    const pages = [...LEAGUES, ...FORMATS.map((item) => ({ ...item, short: 'International' }))];
    const leagues = pages.filter(({ name, short }) => allMatch(words, wordsOf(`${name} ${short}`))).map(({ id, name }) => ({ id, name }));
    // "Stars v Heat" asks for the matches between two teams.
    const sides = query
      .split(/\s+(?:v|vs|versus)\.?\s+/i)
      .map(wordsOf)
      .map((side) => {
        const found = index.teams.filter(({ names }) => names.some((name) => allMatch(side, teamWords(name))));
        const exact = found.filter(({ names }) => names.some((name) => wordsOf(name).join(' ') === side.join(' ')));
        return { exact, found };
      });
    // "India" means India before Mumbai Indians, and never their matches.
    const teams = [...new Set([...sides.flatMap(({ exact }) => exact), ...sides.flatMap(({ found }) => found)])];
    const named = sides.map(({ exact, found }) => [...new Set((exact.length > 0 ? exact : found).flatMap(({ names }) => names))]);
    const players = index.players.filter((player) => player.names.some((name) => isNamed(name, words))).slice(0, 12);
    const photos = await this.photosOf(players.map(({ id }) => id));
    const isMeeting = named.length > 1;
    const isBetween = (item: SeriesSummary) => item.teams.length === 2 && named.every((names) => names.some((name) => item.teams.includes(name)));
    return {
      leagues: leagues.slice(0, 8),
      teams: teams.slice(0, 8).map(({ names: _, ...team }) => team),
      series: series
        .filter((item) => (isMeeting ? isBetween(item) : allMatch(words, wordsOf(`${item.name} ${item.season}`))))
        .slice(0, 6)
        .map(({ name, season: played }) => ({ name, season: played })),
      players: players.map(({ names: _, ...player }) => ({ ...player, photo: photos.get(player.id) ?? null })),
      matches: named.every((names) => names.length > 0) ? await this.matchesOf(named.slice(0, 2)) : [],
    };
  }

  private teamFixtures(names: string[], women: boolean, played: PlayedMatch[]): Fixture[] {
    const series = PLANNED_SERIES.filter((item) => Boolean(item.isWomens) === women).flatMap((item) => this.seriesFixtures(item.name, item.season, played));
    const leagues = LEAGUES.filter((item) => isWomensLeague(item) === women).flatMap(({ id }) => this.leagueFixtures(id, played));
    return [...series, ...leagues].filter((fixture) => fixture.teams?.some((team) => names.includes(team))).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  private async loadTeam(names: string[], women: boolean, wantedContest: string, wantedYear: string): Promise<Omit<Team, 'fixtures'>> {
    const isTeams = sql`${teams} && ${sql.param(names)}::text[]`;
    const [rows, [other]] = await Promise.all([
      this.db.select(matchColumns).from(leagueMatches).where(and(isTeams, eq(isWomens, women))).orderBy(...newestFirst),
      this.db.select({ id: leagueMatches.id }).from(leagueMatches).where(and(isTeams, eq(isWomens, !women))).limit(1),
    ]);
    const all = rows.map((row) => ({ ...row, year: row.playedOn.slice(0, 4), outcome: outcomeFor(names, row.result) }));
    const isNational = all.some((row) => INTERNATIONAL.includes(row.format));
    const formats = isNational ? INTERNATIONAL.filter((name) => all.some((row) => row.format === name)).map((name) => ({ id: name as string, name: `${name}s` })) : [];
    const leagues = LEAGUES.filter(({ id }) => all.some((row) => row.league === id)).map(({ id, name }) => ({ id, name }));
    const contests = [...formats, ...leagues];
    const years = [...new Set(all.map((row) => row.year))];
    // What this team never played can't be chosen.
    const contest = contests.find(({ id }) => id === wantedContest)?.id ?? '';
    const year = years.find((name) => name === wantedYear) ?? '';
    const isIn = (row: (typeof all)[number], id: string) => row.format === id || row.league === id;
    const inYear = all.filter((row) => !year || row.year === year);
    const shown = inYear.filter((row) => !contest || isIn(row, contest));

    const ofTeam = and(
      isTeams,
      eq(isWomens, women),
      sql`${teamOf} = any(${sql.param(names)}::text[])`,
      contest ? or(eq(sql`${format}::text`, contest), eq(league, contest)) : undefined,
      year ? sql`left(${playedOn}::text, 4) = ${year}` : undefined,
    )!;
    const [leaders, bestScores, bestHauls] = await Promise.all([
      this.leaders(ofTeam),
      this.feats(ofTeam, 'batting'),
      this.feats(ofTeam, 'bowling'),
    ]);
    const opponentOf = (row: (typeof all)[number]) => currentName(row.teams.find((side) => !names.includes(side))!);
    const finals = all.filter((row) => row.stage === 'Final' && row.outcome === 'won');
    return {
      name: names[0]!,
      formerNames: names.slice(1).filter((name) => all.some((row) => row.teams.includes(name))),
      isWomens: women,
      isNational,
      hasBoth: other !== undefined && all.length > 0,
      rankings: RANKED.filter((board) => isNational && board.kind === 'teams' && board.isWomens === women).flatMap(({ format: kind, rows: ranked }) =>
        ranked.filter((row) => row.name === names[0]).map(({ rank, rating }) => ({ rank, format: kind, rating })),
      ),
      contests,
      years,
      contest,
      year,
      record: recordOf(shown.map(({ outcome }) => outcome)),
      byContest: contests.flatMap(({ id, name }) => {
        const matches = inYear.filter((row) => isIn(row, id));
        const totals = matches.flatMap((row) => row.totals.filter(({ team }) => names.includes(team)).map(({ runs, wickets }) => ({ runs, wickets, matchId: row.id })));
        return matches.length > 0 ? [{ id, name, isLeague: leagueById(id) !== undefined, ...recordOf(matches.map(({ outcome }) => outcome)), ...extremesOf(totals) }] : [];
      }),
      opponents: groupBy(shown, opponentOf)
        .map(([team, matches]) => ({ team, ...recordOf(matches.map(({ outcome }) => outcome)) }))
        .sort((a, b) => b.matches - a.matches || a.team.localeCompare(b.team)),
      titles: leagues.flatMap(({ id, name }) => {
        const won = finals.filter((row) => row.league === id).map((row) => row.season);
        return won.length > 0 ? [{ id, name, years: [...new Set(won)].reverse() }] : [];
      }),
      bestScores,
      bestHauls,
      leaders,
      results: shown.slice(0, TEAM_RESULTS).map(({ year: _, outcome, ...row }) => ({ ...toResult(row), outcome })),
    };
  }

  private async feats(where: SQL, kind: 'batting' | 'bowling'): Promise<Feat[]> {
    const isBatting = kind === 'batting';
    const rows = await this.db
      .select({ line, playedOn, teams, name: leaguePlayers.name })
      .from(line)
      .innerJoin(leagueMatches, eq(line.matchId, leagueMatches.id))
      .innerJoin(leaguePlayers, eq(leaguePlayers.id, line.playerId))
      .where(and(where, isBatting ? sql`${line.runs} > 0` : sql`${line.wickets} > 0`))
      .orderBy(isBatting ? sql`${line.runs} desc, ${line.isOut}, ${line.ballsFaced}` : sql`${line.wickets} desc, ${line.conceded}, ${line.ballsBowled}`, playedOn)
      .limit(TEAM_FEATS);
    return rows.map(({ line: figures, playedOn: day, teams: sides, name }) => ({
      matchId: figures.matchId,
      playerId: figures.playerId,
      name,
      figures: isBatting ? `${figures.runs}${figures.isOut ? '' : '*'}` : `${figures.wickets}/${figures.conceded}`,
      opponent: currentName(sides[1 - figures.side]!),
      playedOn: day,
    }));
  }

  /** Every team in every league, with its last match there. The latest come first. */
  private sidesPlayed() {
    const last = sql<string>`max(${playedOn})::text`;
    return this.db
      .select({ name: sql<string>`side`, league, isWomens, last })
      .from(leagueMatches)
      .innerJoin(sql`unnest(${teams}) as side`, sql`true`)
      .groupBy(sql`side`, league, isWomens)
      .orderBy(desc(last), sql`side`);
  }

  /** Small photos, by player. */
  private async photosOf(ids: string[]): Promise<Map<string, string | null>> {
    const rows = await this.db.select().from(playerPhotos).where(inArray(playerPhotos.playerId, ids));
    return new Map(rows.map(({ playerId, photo }) => [playerId, photo.small]));
  }

  private find(id: string, seriesName = ''): Contest {
    if (id === SERIES && seriesName) {
      const planned = PLANNED_SERIES.find(({ name }) => name === seriesName);
      return { id, name: seriesName, where: and(eq(league, SERIES), eq(event, seriesName))!, season: sql`${season}`, ahead: planned?.season, scheduled: [], isWomens: planned && Boolean(planned.isWomens) };
    }
    const byFormat = FORMATS.find((item) => item.id === id);
    if (byFormat) {
      const where = and(eq(format, byFormat.format), eq(isWomens, byFormat.isWomens))!;
      return { id, name: byFormat.name, where, season: sql`left(${playedOn}::text, 4)`, scheduled: [], isWomens: byFormat.isWomens };
    }
    const found = leagueById(id);
    if (!found) throw new ApiError(404, 'league_not_found', 'There is no such league.');
    return { id, name: found.name, where: eq(league, id), season: sql`${season}`, ahead: seasonAhead(id), scheduled: scheduledTeams(id), isWomens: isWomensLeague(found) };
  }

  /** The results that the schedules need, to know which matches are over. */
  private played(): Promise<PlayedMatch[]> {
    return this.keep('played', () => {
      const scheduled = LEAGUES.flatMap(({ id }) => (seasonAhead(id) ? [and(eq(league, id), eq(season, seasonAhead(id)!))] : []));
      const planned = PLANNED_SERIES.map((series) => and(eq(event, series.name), eq(season, series.season)));
      return this.db.select({ league, event, season, playedOn, teams }).from(leagueMatches).where(or(...scheduled, ...planned)).orderBy(playedOn);
    });
  }

  private leagueFixtures(id: string, played: PlayedMatch[]): Fixture[] {
    return openFixtures(id, played.filter((match) => match.league === id), this.now());
  }

  private seriesFixtures(name: string, playedSeason: string, played: PlayedMatch[]): Fixture[] {
    const planned = plannedSeries(name, playedSeason);
    return planned ? openSeriesFixtures(planned, played.filter((match) => match.event === name), this.now()) : [];
  }

  private formatFixtures(wanted: (typeof FORMATS)[number], played: PlayedMatch[]): Fixture[] {
    return PLANNED_SERIES.filter((series) => Boolean(series.isWomens) === wanted.isWomens)
      .flatMap((series) => this.seriesFixtures(series.name, series.season, played))
      .filter((fixture) => fixture.format === wanted.format)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  private fixturesOf({ id, name, ahead }: Contest, played: PlayedMatch[]): Fixture[] {
    if (id === SERIES) return ahead ? this.seriesFixtures(name, ahead, played) : [];
    const byFormat = FORMATS.find((item) => item.id === id);
    return byFormat ? this.formatFixtures(byFormat, played) : this.leagueFixtures(id, played);
  }

  private async totals() {
    const matches = sql<number>`count(*)::int`;
    const [leagues, formats] = await Promise.all([
      this.db
        .select({
          league,
          matches,
          last: sql<string>`max(${playedOn})::text`,
          season: sql<string>`(array_agg(${season} order by ${playedOn} desc))[1]`,
          stage: sql<string | null>`(array_agg(${leagueMatches.stage} order by ${playedOn} desc, ${leagueMatches.id} desc))[1]`,
        })
        .from(leagueMatches)
        .groupBy(league),
      this.db.select({ format, isWomens, matches }).from(leagueMatches).groupBy(format, isWomens),
    ]);
    return { leagues, formats };
  }

  /** Being played first, then coming up, then from the latest to the oldest. */
  private async allSeries(): Promise<SeriesSummary[]> {
    const [stored, played] = await Promise.all([this.keep('series', () => this.storedSeries()), this.played()]);
    const known = new Set(stored.map(({ name, season: played }) => `${name} ${played}`));
    const unplayed = PLANNED_SERIES.filter((series) => !known.has(`${series.name} ${series.season}`)).map((series) => ({
      name: series.name,
      season: series.season,
      isWomens: Boolean(series.isWomens),
      teams: [...series.teams],
      formats: [...new Set(series.matches.map(([, name]) => name))],
      matches: 0,
      first: null,
      last: null,
    }));
    const all = [...unplayed, ...stored].map((series): SeriesSummary => {
      const planned = plannedSeries(series.name, series.season);
      const formats = [...new Set([...series.formats, ...(planned?.matches.map(([, name]) => name) ?? [])])];
      return { ...series, formats, ...glance(this.seriesFixtures(series.name, series.season, played)) };
    });
    const rank = ({ live, next, matches }: SeriesSummary) => (live.length > 0 ? 0 : next && matches > 0 ? 1 : next ? 2 : 3);
    // `stored` already has the latest first, and sorting keeps that order.
    return all.sort((a, b) => rank(a) - rank(b) || (a.next && b.next ? a.next.startsAt.localeCompare(b.next.startsAt) : 0));
  }

  private storedSeries() {
    const last = sql<string>`max(${playedOn})::text`;
    return this.db
      .select({
        name: event,
        season,
        isWomens: sql<boolean>`bool_or(${isWomens})`,
        teams: sql<string[]>`array_agg(distinct side)`,
        formats: sql<Format[]>`array_agg(distinct ${format})`,
        matches: sql<number>`count(distinct ${leagueMatches.id})::int`,
        first: sql<string>`min(${playedOn})::text`,
        last,
      })
      .from(leagueMatches)
      .innerJoin(sql`unnest(${teams}) as side`, sql`true`)
      .where(eq(league, SERIES))
      .groupBy(event, season)
      .orderBy(desc(last));
  }

  /** Newest first, with the season whose schedule is out even before its first result. */
  private async seasons({ where, season: name, ahead }: Contest): Promise<string[]> {
    const rows = await this.db
      .select({ name: sql<string>`${name}`.as('name') })
      .from(leagueMatches)
      .where(where)
      .groupBy(sql`1`)
      .orderBy(desc(sql`max(${playedOn})`));
    return [...new Set([...(ahead ? [ahead] : []), ...rows.map((row) => row.name)])];
  }

  private async sides(where: SQL): Promise<{ teams: string[]; formats: Format[] }> {
    const rows = await this.db.selectDistinct({ teams, format }).from(leagueMatches).where(where);
    return { teams: [...new Set(rows.flatMap((row) => row.teams))], formats: [...new Set(rows.map((row) => row.format))] };
  }

  private async matchesOf(sides: string[][]): Promise<ResultSummary[]> {
    const rows = await this.db
      .select(matchColumns)
      .from(leagueMatches)
      .where(and(...sides.map((names) => sql`${teams} && ${sql.param(names)}::text[]`)))
      .orderBy(...newestFirst)
      .limit(6);
    return rows.map(toResult);
  }

  private async leaders(where: SQL): Promise<Leaders> {
    const { matches, runs, ballsFaced, sixes, hundreds, wickets, conceded } = figureColumns;
    const players = await this.db
      .select({ playerId: line.playerId, team: latestTeam, matches, runs, ballsFaced, sixes, hundreds, wickets, conceded })
      .from(line)
      .innerJoin(leagueMatches, eq(line.matchId, leagueMatches.id))
      .where(where)
      .groupBy(line.playerId);
    // For equal totals, fewer balls faced or runs conceded come first.
    const top = (key: 'runs' | 'sixes' | 'hundreds' | 'wickets') =>
      players
        .filter((player) => player[key] > 0)
        .sort((a, b) => b[key] - a[key] || (key === 'wickets' ? a.conceded - b.conceded : a.ballsFaced - b.ballsFaced))
        .slice(0, TOP)
        .map((player) => ({ playerId: player.playerId, team: player.team, matches: player.matches, value: player[key] }));
    const boards = { runs: top('runs'), wickets: top('wickets'), sixes: top('sixes'), hundreds: top('hundreds') };
    const ids = [...new Set(Object.values(boards).flatMap((board) => board.map(({ playerId }) => playerId)))];
    const names = new Map((await this.db.select().from(leaguePlayers).where(inArray(leaguePlayers.id, ids))).map(({ id, name }) => [id, name]));
    const photos = await this.photosOf(ids);
    const named = (board: Omit<Leader, 'name' | 'photo'>[]) => board.map((leader): Leader => ({ ...leader, name: names.get(leader.playerId) ?? '', photo: photos.get(leader.playerId) ?? null }));
    return { runs: named(boards.runs), wickets: named(boards.wickets), sixes: named(boards.sixes), hundreds: named(boards.hundreds) };
  }

  private async loadPlayer(id: string): Promise<Player> {
    const ofPlayer = eq(line.playerId, id);
    const span = { first: sql<string>`min(${playedOn})::text`, last: sql<string>`max(${playedOn})::text` };
    const withMatch = eq(line.matchId, leagueMatches.id);
    const latest = this.db
      .select({ id: line.matchId })
      .from(line)
      .innerJoin(leagueMatches, withMatch)
      .where(and(ofPlayer, eq(line.turn, 0)))
      .orderBy(...newestFirst)
      .limit(RECENT);
    const [[player], [total], byFormat, byLeague, playedFor, rows, names, [picture]] = await Promise.all([
      this.db.select().from(leaguePlayers).where(eq(leaguePlayers.id, id)),
      this.db.select(figureColumns).from(line).where(ofPlayer),
      this.db.select({ format, ...span, ...figureColumns }).from(line).innerJoin(leagueMatches, withMatch).where(ofPlayer).groupBy(format),
      this.db.select({ league, ...span, ...figureColumns }).from(line).innerJoin(leagueMatches, withMatch).where(ofPlayer).groupBy(league).orderBy(desc(figureColumns.matches)),
      this.db
        .select({ team: teamOf, isWomens: sql<boolean>`bool_or(${isWomens})` })
        .from(line)
        .innerJoin(leagueMatches, withMatch)
        .where(ofPlayer)
        .groupBy(sql`1`)
        .orderBy(desc(sql`max(${playedOn})`)),
      this.db
        .select({ line, match: { id: leagueMatches.id, league, event, format, playedOn, teams } })
        .from(line)
        .innerJoin(leagueMatches, withMatch)
        .where(and(ofPlayer, inArray(line.matchId, latest)))
        .orderBy(...newestFirst, line.turn),
      this.db.select({ name: playerNames.name }).from(playerNames).where(eq(playerNames.playerId, id)),
      this.db.select().from(playerPhotos).where(eq(playerPhotos.playerId, id)),
    ]);
    if (!player || !total?.matches) throw new ApiError(404, 'player_not_found', 'There is no such player.');

    const internationals = (['Test', 'ODI', 'T20I'] as const).flatMap((name) =>
      byFormat.filter((row) => row.format === name).map(({ format: _, ...row }): CareerRow => ({ ...row, name: `${name}s`, league: null })),
    );
    const inSection = (section: string) =>
      byLeague.filter((row) => leagueById(row.league)?.section === section).map((row): CareerRow => ({ ...row, name: leagueById(row.league)!.name }));
    const recent: Player['recent'] = [];
    for (const { line: figures, match } of rows) {
      let item = recent.find(({ matchId }) => matchId === match.id);
      if (!item) {
        const [team, opponent] = [match.teams[figures.side]!, match.teams[1 - figures.side]!];
        item = { matchId: match.id, contest: contestName(match), format: match.format, playedOn: match.playedOn, team, opponent, batting: [], bowling: [] };
        recent.push(item);
      }
      if (figures.runs !== null) item.batting.push({ runs: figures.runs, balls: figures.ballsFaced ?? 0, isOut: figures.isOut ?? false });
      if (figures.ballsBowled !== null) item.bowling.push({ balls: figures.ballsBowled, runs: figures.conceded ?? 0, wickets: figures.wickets ?? 0 });
    }
    return {
      id,
      name: fullName(player.name, names.map(({ name }) => name)),
      photo: picture?.photo ?? null,
      rankings: RANKED.flatMap(({ format, kind, rows }) => rows.filter(({ name }) => RANKED_PLAYERS[name]?.id === id).map(({ rank, rating }) => ({ rank, format, kind, rating }))),
      isWomens: playedFor.some((row) => row.isWomens),
      teams: [...new Set(playedFor.map(({ team }) => currentName(team)))],
      total: total satisfies Figures,
      career: [
        { title: 'International', rows: internationals },
        { title: 'ICC and Asia Cup tournaments', rows: inSection('tournaments') },
        { title: 'Leagues', rows: inSection('leagues') },
        { title: 'Domestic', rows: inSection('domestic') },
      ].filter((group) => group.rows.length > 0),
      recent,
    };
  }

  private async searchIndex(): Promise<SearchIndex> {
    const [sides, players, stored, names] = await Promise.all([
      this.sidesPlayed(),
      this.db
        .select({ id: line.playerId, team: latestTeam, matches: figureColumns.matches })
        .from(line)
        .innerJoin(leagueMatches, eq(line.matchId, leagueMatches.id))
        .groupBy(line.playerId)
        .orderBy(desc(figureColumns.matches)),
      this.db.select().from(leaguePlayers),
      this.db.select().from(playerNames),
    ]);
    const nameOf = new Map(stored.map(({ id, name }) => [id, name]));
    const namesOf = new Map<string, string[]>();
    for (const { playerId, name } of names) {
      if (!nameOf.has(playerId)) continue;
      const others = namesOf.get(playerId);
      if (others) others.push(name);
      else namesOf.set(playerId, [name]);
    }
    const scheduled = LEAGUES.flatMap((item) => scheduledTeams(item.id).map((name) => ({ name, league: item.id, isWomens: isWomensLeague(item) })));
    // National teams are in the series and the tournaments, which is one entry here. A county is in three leagues.
    const placeOf = ({ league: id, isWomens: women }: { league: string; isWomens: boolean }) => {
      const home = leagueById(id);
      return home && home.section !== 'tournaments' ? home.name : `${women ? "Women's" : "Men's"} internationals`;
    };
    const everywhere = groupBy([...sides, ...scheduled], (side) => `${side.isWomens} ${currentName(side.name)}`).map(([, group]) => ({
      name: currentName(group[0]!.name),
      isWomens: group[0]!.isWomens,
      contests: [...new Set(group.map(placeOf))].sort().join(', '),
      // Only names it played under, because the women's team can be younger than an old name.
      names: [...new Set([currentName(group[0]!.name), ...group.map(({ name }) => name)])],
      isNational: group.some((side) => side.league === SERIES || leagueById(side.league)?.section === 'tournaments'),
    }));
    // The nations first, and otherwise those who played last.
    const found = everywhere.sort((a, b) => Number(b.isNational) - Number(a.isNational)).map(({ isNational: _, ...team }) => team);
    return {
      teams: found,
      players: players.map((player) => {
        const others = namesOf.get(player.id) ?? [];
        const name = nameOf.get(player.id) ?? '';
        return { ...player, name: fullName(name, others), names: [name, ...others].map(wordsOf) };
      }),
    };
  }

  /** Remembers an answer for a while, and shares it between fans who ask at the same time. */
  private keep<T>(key: string, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const found = this.kept.get(key);
    if (found && found.until > now) return found.value as Promise<T>;
    if (this.kept.size >= MAX_KEPT) this.kept.clear();
    const value = load();
    const isStale = found && found.until + STALE_MS > now;
    // The old answer stays until the new one is there, so nobody waits for it.
    const answer = isStale ? found.value : value;
    this.kept.set(key, { value: answer, until: now + KEEP_MS });
    value.then(
      () => this.kept.set(key, { value, until: Date.now() + KEEP_MS }),
      () => this.kept.delete(key),
    );
    return answer as Promise<T>;
  }
}

/** Equal ratings share the better rank, as the ICC does. */
const RANKED: (Omit<RankingBoard, 'rows'> & { rows: { rank: number; name: string; rating: number }[] })[] = RANKINGS.map(({ rows, ...board }) => ({
  ...board,
  rows: rows.map(([name, rating]) => ({ rank: rows.findIndex((row) => row[1] === rating) + 1, name, rating })),
}));

const contestName = (match: { league: string; event: string }) => leagueById(match.league)?.name ?? match.event;

const glance = (fixtures: Fixture[]) => ({
  live: fixtures.filter(({ phase }) => phase === 'live'),
  next: fixtures.find(({ phase }) => phase === 'upcoming') ?? null,
});

function toResult({ event: name, teams: [a, b], totals, ...match }: MatchRow): ResultSummary {
  const isLong = match.format === 'Test' || match.format === 'First-class';
  const scoreOf = (team: string) => {
    const innings = totals.filter((item) => item.team === team);
    return { team, score: innings.length > 0 ? scoreText(innings, isLong) : null };
  };
  // The side that batted first comes first, as on a scorecard.
  const [first, second] = totals[0]?.team === b ? [b!, a!] : [a!, b!];
  const { id, league: from, season: played, format: kind, isWomens: women, playedOn: day, stage, venue, result } = match;
  return { id, league: from, contest: contestName({ league: from, event: name }), season: played, format: kind, isWomens: women, playedOn: day, stage, venue, teams: [scoreOf(first), scoreOf(second)], result };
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
