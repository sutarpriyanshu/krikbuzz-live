/** Live scores of real matches, as the pages get them. */

export interface RealMatch {
  id: string;
  /** The league or series. */
  contest: string;
  leagueId: string;
  season: number;
  isBilateral: boolean;
  isMultiDay: boolean;
  /** Such as "T20" or "ODI". */
  format: string;
  startsAt: string;
  venue: string | null;
  phase: 'live' | 'upcoming' | 'finished';
  /** In the service's words, such as "In play" or "Innings break". */
  status: string;
  /** The result, or what is needed to win. */
  report: string | null;
  teams: [RealSide, RealSide];
}

/** What the service says of matches it lists but has no scores for. */
export const WITHOUT_NEWS: readonly string[] = ['Unknown', 'No live coverage'];

/** It has started, and nobody can tell how it stands. */
export const isWithoutScore = ({ phase, status, report, teams }: RealMatch) =>
  phase === 'finished' && WITHOUT_NEWS.includes(status) && !report && !teams.some(({ score }) => score);

export interface RealSide {
  name: string;
  short: string;
  /** Batting second, with a total to reach. */
  isChasing: boolean;
  /** Such as "137/8", or "261 & 8/1" in a Test. Null before they bat. */
  score: string | null;
  /** Such as "17.2/20 ov, T:138". */
  info: string | null;
}

export interface RealCard {
  /** Made after the match ended. */
  isFinal: boolean;
  innings: RealInnings[];
  /** At the crease and bowling now. Empty once the match is over. */
  batters: { name: string; runs: number; balls: number }[];
  bowlers: { name: string; overs: number; runs: number; wickets: number }[];
}

/** What a second service says of a match that the first one has no score for. */
export interface SmallScore extends Pick<RealMatch, 'status' | 'report' | 'teams'> {
  /** The match's id at that service. */
  gameId: string;
  phase: 'live' | 'finished';
  at: string;
  card: RealCard | null;
  /** How often its scorecard was asked for. */
  cardTries: number;
}

export interface RealInnings {
  team: string;
  runs: number;
  wickets: number;
  overs: number;
  extras: number;
  batting: { name: string; howOut: string; runs: number; balls: number; fours: number; sixes: number }[];
  bowling: { name: string; overs: number; maidens: number; runs: number; wickets: number; economy: number }[];
  /** Those who haven't batted, or didn't get to. */
  notBatted: string[];
  fallOfWickets: { runs: number; wicket: number; overs: number; name: string }[];
}

export interface RealStanding {
  team: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  netRunRate: number | null;
}

export interface RealGroup {
  name: string | null;
  rows: RealStanding[];
}

export interface RealOverview {
  /** False without a key for the service. */
  isOn: boolean;
  /** When the scores arrived. */
  updatedAt: string | null;
  /** Being played first, then finished, then coming up. */
  matches: RealMatch[];
}

export interface RealDetail {
  match: RealMatch;
  updatedAt: string;
  card: RealCard | null;
  cardAt: string | null;
  table: RealGroup[] | null;
}
