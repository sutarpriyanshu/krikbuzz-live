import type { Venue } from '@cricket/venues';
import type { Situation } from '@cricket/forecast';
import type { Score } from '@cricket/scoring';
import type { Delivery, Fixture, MatchState } from '@cricket/types';

export interface Ball extends Delivery {
  type: 'ball';
  matchId: string;
  seq: number;
  loop: number;
  runs: number;
  score: Score;
  bowledAt: string;
  /** Written by the AI, and sent a few seconds after the ball. */
  commentary: string | null;
}

export interface MatchInfo {
  id: string;
  loop: number;
  lastSeq: number;
  fixture: Fixture;
  isOnce: boolean;
  previousResult: string | null;
}

/** One of the matches that are on, for switching between them. */
export interface MatchSummary {
  id: string;
  title: string;
  /** The side that bats first comes first. */
  teams: { name: string; short: string }[];
  innings: Score[];
  result: string | null;
  venue: Venue | null;
}

export interface CatchUp {
  balls: number;
  runs: number;
  wickets: number;
}

export interface LiveData {
  /** A league match, which ends for good. The demo match starts again. */
  isOnce: boolean;
  loop: number;
  lastSeq: number;
  state: MatchState;
  /** Balls of the current loop, oldest first. */
  balls: Ball[];
  /** The match after each of those balls, for working out win chances. */
  situations: Situation[];
  previousResult: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exact: number;
}

export interface Leaderboard {
  loop: number;
  leaderboard: LeaderboardEntry[];
}

export interface InningsSummary {
  loop: number;
  innings: 1 | 2;
  team: string;
  score: string;
  headline: string;
  highlights: string[];
}

export interface ChatMessage {
  id: number;
  userId: string;
  name: string;
  text: string;
  sentAt: string;
}

export interface FeedSnapshot {
  status: 'loading' | 'ready' | 'error';
  error: string;
  connection: 'connecting' | 'live' | 'offline';
  data: LiveData | null;
  /** What the fan missed while disconnected, until dismissed. */
  catchUp: CatchUp | null;
  /** This match's leaderboard, sent by the server after every over. */
  leaderboard: Leaderboard | null;
  /** Oldest first. Holds what has arrived since the page opened, plus any history that was loaded. */
  chat: ChatMessage[];
  /** The recap of the innings that ended last. */
  summary: InningsSummary | null;
}
