import type { Venue } from '../cricket/venues.js';

export type Stage = 'League' | 'Semi-final 1' | 'Semi-final 2' | 'Final';

export interface InningsLine {
  team: string;
  runs: number;
  wickets: number;
  /** Legal deliveries faced. */
  balls: number;
}

export interface SuperFixture {
  id: string;
  /** Its place in the season's schedule, from 1. */
  number: number;
  stage: Stage;
  /** Null for a knockout match until its teams are known. */
  home: string | null;
  away: string | null;
  startsAt: string;
  venue: Venue;
}

export interface SuperLive extends SuperFixture {
  /** One for each innings that has started. */
  innings: InningsLine[];
  target: number | null;
}

export interface SuperResult extends SuperFixture {
  innings: InningsLine[];
  winner: string | null;
  result: string;
}

export interface Standing {
  team: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  /** Runs scored an over, less runs conceded an over. An innings that lost all its wickets counts as 20 overs. */
  netRunRate: number;
  /** The latest five, newest last. */
  form: ('W' | 'L' | 'T')[];
}

export interface SuperLeader {
  name: string;
  team: string;
  /** Runs or wickets. */
  value: number;
  matches: number;
}

export interface SuperLeagueView {
  season: number;
  /** How many teams reach the semi-finals. */
  qualify: number;
  standings: Standing[];
  live: SuperLive[];
  /** Soonest first. */
  upcoming: SuperFixture[];
  /** Newest first. */
  results: SuperResult[];
  leaders: { runs: SuperLeader[]; wickets: SuperLeader[] };
  /** Winners of earlier seasons, newest first. */
  champions: { season: number; team: string; runnerUp: string }[];
}
