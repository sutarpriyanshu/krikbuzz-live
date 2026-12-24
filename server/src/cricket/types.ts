export const OVERS = 20;
export const BALLS_PER_OVER = 6;
export const MAX_WICKETS = 10;
export const MAX_OVERS_PER_BOWLER = 4;

export interface Team {
  name: string;
  short: string;
  /** Eleven names in batting order. The last six bowl. */
  players: string[];
  keeper: string;
}

export interface Fixture {
  battingFirst: Team;
  bowlingFirst: Team;
  /** The id of the ground. Matches from before there were grounds have none. */
  venue?: string;
}

export type ExtraKind = 'wide' | 'noBall' | 'bye' | 'legBye';
export type WicketKind = 'bowled' | 'caught' | 'lbw' | 'stumped' | 'runOut';

export interface Extra {
  kind: ExtraKind;
  /** Includes the one-run penalty for a wide or no-ball. Runs hit off a no-ball are in `batRuns`. */
  runs: number;
}

export interface Wicket {
  kind: WicketKind;
  playerOut: string;
  fielder: string | null;
}

/** How a ball was bowled and played. Colour for the commentary, never used for scoring. */
export interface BallDetail {
  length: string;
  /** Null if the batter offered no shot. */
  shot: string | null;
  /** Where it was hit, as a fielding position. */
  area: string | null;
}

/** Everything that happened on one delivery. Every score is computed from these. */
export interface Delivery {
  innings: 1 | 2;
  /** Overs completed before this one, so the first over is 0. */
  over: number;
  /** 1 to 6. A wide or no-ball shares its number with the ball bowled again. */
  ball: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  batRuns: number;
  extra: Extra | null;
  wicket: Wicket | null;
  freeHit: boolean;
  /** Null for balls stored before details were added. */
  detail: BallDetail | null;
}

export interface BatterLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  status: 'yetToBat' | 'batting' | 'out';
  dismissal: (Wicket & { bowler: string }) | null;
}

export interface BowlerLine {
  name: string;
  balls: number;
  maidens: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
}

export interface Innings {
  number: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  /** Legal deliveries only. */
  balls: number;
  target: number | null;
  extras: Record<ExtraKind, number>;
  batting: BatterLine[];
  bowling: BowlerLine[];
  fallOfWickets: { wicket: number; runs: number; balls: number; player: string }[];
  /** Runs in each over that has started, extras included. */
  overRuns: number[];
  partnership: { runs: number; balls: number };
  striker: string;
  nonStriker: string;
  /** Null between overs. */
  bowler: string | null;
  lastBowler: string | null;
  /** Runs charged to the bowler in the current over, used to spot a maiden. */
  bowlerRunsThisOver: number;
  freeHit: boolean;
  closed: boolean;
}

export interface MatchState {
  fixture: Fixture;
  innings: Innings[];
  result: string | null;
}
