/** What the league pages receive. The web app uses these types too. */

export interface Watch {
  name: string;
  url: string;
}

export type Format = 'Test' | 'ODI' | 'T20I' | 'First-class' | 'One-day' | 'T20' | 'The Hundred';

/** Where a league stands on the page. `formats` holds all internationals of one format. */
export type Section = 'tournaments' | 'formats' | 'leagues' | 'domestic';

export interface LeagueSummary {
  id: string;
  name: string;
  section: Section;
  season: string;
  phase: 'ongoing' | 'upcoming' | 'finished';
  /** Stored matches, over all seasons. */
  matches: number;
  /** Scheduled to be on at this moment. */
  live: Fixture[];
  next: Fixture | null;
}

/** An international series. Its name and season together identify it. */
export interface SeriesSummary {
  name: string;
  season: string;
  isWomens: boolean;
  teams: string[];
  formats: Format[];
  /** Stored matches. */
  matches: number;
  first: string | null;
  last: string | null;
  live: Fixture[];
  next: Fixture | null;
}

export interface SeriesList {
  /** Being played first, then coming up, then the latest. */
  series: SeriesSummary[];
  years: string[];
  teams: string[];
}

export interface Fixture {
  id: string;
  league: string;
  /** The name of the series, for an international outside the tournaments. */
  series: string | null;
  format: Format;
  /** Such as "Final" or "2nd Test". Null for an ordinary league match. */
  stage: string | null;
  /** Null when the teams aren't known yet, which only happens in knockouts. */
  teams: [string, string] | null;
  venue: string;
  /** For a match of several days, when the current or next day starts. */
  startsAt: string;
  /** False if only the date is known. */
  hasTime: boolean;
  /** The day of a match of several days, once it has begun. */
  day: number | null;
  /** Goes by the clock alone: nobody reports delays or washouts. `awaited` means the scorecard isn't out yet. */
  phase: 'live' | 'upcoming' | 'awaited';
  watch: Watch | null;
}

export interface TeamScore {
  team: string;
  /** Such as "172/5 (20)", or null if they didn't bat. */
  score: string | null;
}

export interface ResultSummary {
  id: string;
  league: string;
  /** The league's name, or that of the series. */
  contest: string;
  season: string;
  format: Format;
  isWomens: boolean;
  playedOn: string;
  stage: string | null;
  venue: string;
  teams: [TeamScore, TeamScore];
  result: string;
}

/** From Wikimedia Commons, whose licences ask for the author's name. */
export interface Photo {
  /** About 500 pixels wide. */
  url: string;
  /** About 250 pixels wide, for lists. Null if a small one wouldn't show the player. */
  small: string | null;
  /** Width divided by height. */
  ratio: number;
  author: string;
  licence: string;
  licenceUrl: string | null;
  /** The photo's own page. */
  page: string;
}

export type RankingKind = 'teams' | 'batters' | 'bowlers' | 'allRounders';

export interface RankingRow {
  /** Equal ratings share a rank. */
  rank: number;
  name: string;
  rating: number;
  /** Null for a team. */
  player: { id: string | null; country: string; photo: string | null } | null;
}

export interface RankingBoard {
  isWomens: boolean;
  format: Format;
  kind: RankingKind;
  rows: RankingRow[];
}

export interface Rankings {
  asOf: string;
  /** The ICC's page with the full lists. */
  url: string;
  boards: RankingBoard[];
}

export interface Leader {
  playerId: string;
  photo: string | null;
  name: string;
  team: string;
  matches: number;
  value: number;
}

/** Shown in place of a season for figures over all of them. */
export const ALL_SEASONS = 'all';

export interface LeagueDetail {
  id: string;
  name: string;
  /** Set if this is an international series. */
  isSeries: boolean;
  /** False if there will be no scorecards, only a schedule. */
  hasCards: boolean;
  seasons: string[];
  /** What is shown here. An empty team or format means all of them. */
  season: string;
  team: string;
  format: Format | '';
  teams: string[];
  formats: Format[];
  fixtures: Fixture[];
  /** The newest ones, newest first. */
  results: ResultSummary[];
  /** How many there are in all. */
  matches: number;
  leaders: Leaders;
  /** How the teams did, the one with the most wins first. Empty when one team is chosen. */
  standings: ({ team: string } & TeamRecord)[];
  isWomens: boolean;
}

export type Leaders = Record<'runs' | 'wickets' | 'sixes' | 'hundreds', Leader[]>;

/** From the side of one team. */
export type Outcome = 'won' | 'lost' | 'tied' | 'drawn' | 'noResult';

export type TeamRecord = { matches: number } & Record<Outcome, number>;

export interface TeamTotal {
  matchId: string;
  runs: number;
  wickets: number;
}

/** A single performance, with the match it was in. */
export interface Feat {
  matchId: string;
  playerId: string;
  name: string;
  /** Such as "264" or "6/19". */
  figures: string;
  opponent: string;
  playedOn: string;
}

export interface Team {
  name: string;
  /** What it was called before. */
  formerNames: string[];
  isWomens: boolean;
  isNational: boolean;
  /** Set if there is a men's and a women's team of this name. */
  hasBoth: boolean;
  /** Places among the first five of the ICC's rankings. */
  rankings: { rank: number; format: Format; rating: number }[];
  /** What can be chosen: formats for a national team, then tournaments and leagues. */
  contests: { id: string; name: string }[];
  years: string[];
  /** What is shown here. Empty means all. */
  contest: string;
  year: string;
  record: TeamRecord;
  byContest: ({ id: string; name: string; isLeague: boolean; highest: TeamTotal | null; lowest: TeamTotal | null } & TeamRecord)[];
  opponents: ({ team: string } & TeamRecord)[];
  /** Finals won, over all years. */
  titles: { id: string; name: string; years: string[] }[];
  bestScores: Feat[];
  bestHauls: Feat[];
  leaders: Leaders;
  fixtures: Fixture[];
  /** The newest ones, newest first. */
  results: (ResultSummary & { outcome: Outcome })[];
}

export interface TeamGroup {
  /** The league, or all of them that have these same teams. */
  name: string;
  isNational: boolean;
  isWomens: boolean;
  teams: string[];
  /** National teams that play fewer matches. */
  others: string[];
}

export interface BattingLine {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  howOut: string;
}

export interface BowlingLine {
  playerId: string;
  name: string;
  balls: number;
  maidens: number;
  runs: number;
  wickets: number;
}

export interface CardInnings {
  team: string;
  runs: number;
  wickets: number;
  balls: number;
  extras: { wides: number; noballs: number; byes: number; legbyes: number; penalty: number };
  batting: BattingLine[];
  didNotBat: string[];
  bowling: BowlingLine[];
  fallOfWickets: { name: string; wicket: number; runs: number; balls: number }[];
  declared?: true;
  /** Left out when it is six. */
  perOver?: number;
}

export interface Card {
  innings: CardInnings[];
  /** Kept apart, because super overs don't count towards anyone's figures. */
  superOvers: { team: string; runs: number; wickets: number }[];
  toss: string;
  playerOfMatch: string[];
}

export interface LeagueMatch extends ResultSummary {
  card: Card;
}

export interface Figures {
  matches: number;
  innings: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  highest: number | null;
  highestNotOut: boolean;
  outs: number;
  fifties: number;
  hundreds: number;
  ballsBowled: number;
  conceded: number;
  wickets: number;
  bestWickets: number | null;
  bestRuns: number | null;
  fiveWickets: number;
  catches: number;
}

export interface CareerRow extends Figures {
  /** Such as "Tests" or "Big Bash League". */
  name: string;
  league: string | null;
  first: string;
  last: string;
}

export interface Player {
  id: string;
  name: string;
  photo: Photo | null;
  /** Places among the first five of the ICC's rankings. */
  rankings: { rank: number; format: Format; kind: RankingKind; rating: number }[];
  isWomens: boolean;
  /** Latest first. */
  teams: string[];
  total: Figures;
  /** Internationals by format, then tournaments (which are part of those), leagues and domestic cricket. */
  career: { title: string; rows: CareerRow[] }[];
  /** Newest first. */
  recent: {
    matchId: string;
    contest: string;
    format: Format;
    playedOn: string;
    team: string;
    opponent: string;
    /** One for each innings. */
    batting: { runs: number; balls: number; isOut: boolean }[];
    bowling: { balls: number; runs: number; wickets: number }[];
  }[];
}

export interface SearchResults {
  leagues: { id: string; name: string }[];
  /** `contests` says where they play, such as "Indian Premier League". */
  teams: { name: string; contests: string; isWomens: boolean }[];
  series: { name: string; season: string }[];
  players: { id: string; name: string; team: string; matches: number; photo: string | null }[];
  /** Filled in when the search names teams. */
  matches: ResultSummary[];
}
