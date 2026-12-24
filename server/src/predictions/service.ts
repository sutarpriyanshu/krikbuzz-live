import { and, eq, gte, lte, or, sql } from 'drizzle-orm';
import { hasStarted, POINTS_EXACT, type Bucket, type OverRef } from '../cricket/predictions.js';
import type { Db } from '../db/client.js';
import { matches, overResults, predictions, users } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { matchNotFound, matchOver, type MatchService } from '../match/service.js';

const LEADERBOARD_SIZE = 100;

export interface Prediction extends OverRef {
  loop: number;
  bucket: Bucket;
}

/** `match` counts the current loop only, `all` counts every loop. */
export type LeaderboardScope = 'match' | 'all';

export interface LeaderboardEntry {
  /** Fans level on points and exact guesses share a rank. */
  rank: number;
  userId: string;
  name: string;
  points: number;
  /** Predictions that named the right range. */
  exact: number;
}

export interface Leaderboard {
  matchId: string;
  loop: number;
  leaderboard: LeaderboardEntry[];
}

export interface LeaderboardMessage extends Leaderboard {
  type: 'leaderboard';
}

export class PredictionService {
  constructor(
    private db: Db,
    private matches: MatchService,
  ) {}

  /**
   * Stores a prediction for any over that hasn't started. No ball can be bowled between the check and
   * the insert, so a prediction can't slip in after the first ball of its over.
   */
  predict(matchId: string, userId: string, input: OverRef & { bucket: Bucket; loop?: number }): Promise<Prediction> {
    return this.db.transaction(async (tx) => {
      const match = await this.matches.hold(tx, matchId);
      if (match.isEnded) throw matchOver();
      const { innings, over, bucket } = input;
      // Once a match has a result, the next ball starts a new one, so predictions are for that.
      const isBetweenMatches = match.loop === 0 || match.state.result !== null;
      const loop = isBetweenMatches ? match.loop + 1 : match.loop;
      const isPastMatch = input.loop !== undefined && input.loop !== loop;
      if (isPastMatch || (!isBetweenMatches && hasStarted(match.state, { innings, over }))) {
        throw new ApiError(409, 'prediction_locked', 'Predictions for this over are closed.');
      }

      const prediction = { loop, innings, over, bucket };
      const stored = await tx
        .insert(predictions)
        .values({ matchId, userId, ...prediction })
        .onConflictDoNothing()
        .returning({ over: predictions.over });
      if (stored.length === 0) throw new ApiError(409, 'already_predicted', 'You have already predicted this over.');
      return prediction;
    });
  }

  /** The fan's predictions for the current loop, and the next one if it has any yet. */
  async mine(matchId: string, userId: string): Promise<Prediction[]> {
    const loop = await this.currentLoop(matchId);
    const { innings, over, bucket } = predictions;
    return this.db
      .select({ loop: predictions.loop, innings, over, bucket })
      .from(predictions)
      .where(and(eq(predictions.matchId, matchId), eq(predictions.userId, userId), gte(predictions.loop, loop)))
      .orderBy(predictions.loop, innings, over);
  }

  /** The top fans, followed by the viewer if they have predicted but aren't among them. */
  async leaderboard(matchId: string, scope: LeaderboardScope, viewerId?: string): Promise<Leaderboard> {
    const loop = await this.currentLoop(matchId);
    // Null until the over ends, and for good if the innings ends before the over is bowled.
    const earned = sql`(${overResults.points} ->> ${predictions.bucket}::text)::int`;
    const points = sql<number>`coalesce(sum(${earned}), 0)::int`;
    const exact = sql<number>`(count(*) filter (where ${earned} = ${POINTS_EXACT}))::int`;
    const ranked = this.db
      .select({
        rank: sql<number>`(rank() over (order by ${points} desc, ${exact} desc))::int`.as('rank'),
        position: sql<number>`row_number() over (order by ${points} desc, ${exact} desc, ${users.name}, ${users.id})`.as('position'),
        userId: users.id,
        name: users.name,
        points: points.as('points'),
        exact: exact.as('exact'),
      })
      .from(predictions)
      .innerJoin(users, eq(users.id, predictions.userId))
      .leftJoin(
        overResults,
        and(
          eq(overResults.matchId, predictions.matchId),
          eq(overResults.loop, predictions.loop),
          eq(overResults.innings, predictions.innings),
          eq(overResults.over, predictions.over),
        ),
      )
      .where(and(eq(predictions.matchId, matchId), scope === 'match' ? eq(predictions.loop, loop) : undefined))
      .groupBy(users.id)
      .as('ranked');
    const leaderboard = await this.db
      .select({
        rank: ranked.rank,
        userId: ranked.userId,
        name: ranked.name,
        points: ranked.points,
        exact: ranked.exact,
      })
      .from(ranked)
      .where(or(lte(ranked.position, LEADERBOARD_SIZE), viewerId ? eq(ranked.userId, viewerId) : undefined))
      .orderBy(ranked.position);
    return { matchId, loop, leaderboard };
  }

  private async currentLoop(matchId: string): Promise<number> {
    const [match] = await this.db.select({ loop: matches.loop }).from(matches).where(eq(matches.id, matchId));
    if (!match) throw matchNotFound();
    return match.loop;
  }
}
