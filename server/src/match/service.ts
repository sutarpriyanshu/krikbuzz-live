import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lt, lte, max, sql } from 'drizzle-orm';
import { BUCKETS, finishedOverRuns, pointsFor, type Bucket } from '../cricket/predictions.js';
import { applyDelivery, currentInnings, scoreOf, startMatch, totalRuns } from '../cricket/scoring.js';
import { nextDelivery, type ForcedEvent, type Random } from '../cricket/simulator.js';
import { fixtureFor } from '../cricket/teams.js';
import { isVenue, venueOf } from '../cricket/venues.js';
import type { Fixture, MatchState } from '../cricket/types.js';
import type { Db, Transaction } from '../db/client.js';
import { balls, matches, matchLoops, overResults, type Ball, type Match } from '../db/schema.js';
import { ApiError } from '../errors.js';

export const DEMO_MATCH_ID = 'demo';
/** Finished matches stay a while for fans who open them, but not for ever. */
const MAX_SNAPSHOTS = 40;
const KEEP_BALLS_FOR = sql`interval '7 days'`;

export interface BallMessage extends Omit<Ball, 'bowledAt'> {
  type: 'ball';
  /** Runs from the bat plus extras. */
  runs: number;
  bowledAt: string;
}

export const toBallMessage = (ball: Ball): BallMessage => ({
  type: 'ball',
  ...ball,
  runs: totalRuns(ball),
  bowledAt: ball.bowledAt.toISOString(),
});

interface Snapshot {
  loop: number;
  seq: number;
  state: MatchState;
}

export interface LiveMatch extends Match {
  state: MatchState;
  /** How the loop before this one ended. */
  previousResult: string | null;
}

/**
 * Bowls and reads matches. Postgres is the source of truth. The snapshot kept in memory only saves
 * replaying a whole innings, and is brought up to date from stored balls before every use.
 */
export class MatchService {
  private snapshots = new Map<string, Snapshot>();
  /** How long recent balls took to store, in milliseconds. */
  private storeTimes: number[] = [];

  constructor(
    private db: Db,
    private options: {
      random?: Random;
      /** Given the match just before and just after the ball. */
      onBall?: (ball: BallMessage, before: MatchState, after: MatchState) => void;
      onOverEnd?: (matchId: string) => void;
    } = {},
  ) {}

  get storeTime() {
    const sorted = this.storeTimes.toSorted((a, b) => a - b);
    return { median: sorted[Math.floor(sorted.length / 2)] ?? null, slowest: sorted.at(-1) ?? null };
  }

  /** The clock that stamps `bowledAt`. Servers' own clocks can differ from it by half a second. */
  async clock(): Promise<number> {
    const { rows } = await this.db.execute<{ ms: number }>(sql`select (extract(epoch from clock_timestamp()) * 1000)::float8 as ms`);
    return Math.round(rows[0]!.ms);
  }

  async ensureDemo() {
    await this.db.insert(matches).values({ id: DEMO_MATCH_ID, title: 'Krikbuzz T20 Demo' }).onConflictDoNothing();
  }

  /** Creates a match that is played once, ready for its first ball. */
  async create(tx: Transaction, match: { id: string; title: string; fixture: Fixture }) {
    const { id, title, fixture } = match;
    await tx.insert(matches).values({ id, title, loop: 1, isOnce: true });
    await tx.insert(matchLoops).values({ matchId: id, loop: 1, fixture, firstSeq: 1 });
  }

  /** Every match that is on, the demo match first. */
  async list(): Promise<LiveMatch[]> {
    const ids = await this.db
      .select({ id: matches.id })
      .from(matches)
      .where(isNull(matches.endedAt))
      .orderBy(desc(eq(matches.id, DEMO_MATCH_ID)), asc(matches.id));
    return Promise.all(ids.map(({ id }) => this.get(id)));
  }

  /** Reads the match and its balls from one point in time, so the score always fits `lastSeq`. */
  get(matchId: string): Promise<LiveMatch> {
    return this.db.transaction(
      async (tx) => {
        const [match] = await tx.select().from(matches).where(eq(matches.id, matchId));
        if (!match) throw matchNotFound();
        const [previous] = await tx
          .select({ result: sql<string | null>`${matchLoops.finalState} ->> 'result'` })
          .from(matchLoops)
          .where(and(eq(matchLoops.matchId, matchId), eq(matchLoops.loop, match.loop - 1)));
        const { state } = await this.sync(tx, match);
        return { ...match, state, previousResult: previous?.result ?? null };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }

  async requireMatch(matchId: string) {
    const [match] = await this.db.select({ id: matches.id }).from(matches).where(eq(matches.id, matchId));
    if (!match) throw matchNotFound();
  }

  /** The match now, with the one before it and recent results. */
  async getWithHistory(matchId: string) {
    const match = await this.get(matchId);
    const finished = await this.db
      .select({ loop: matchLoops.loop, finalState: matchLoops.finalState })
      .from(matchLoops)
      .where(and(eq(matchLoops.matchId, matchId), lt(matchLoops.loop, match.loop), isNotNull(matchLoops.finalState)))
      .orderBy(desc(matchLoops.loop))
      .limit(5);
    const recent = await this.db
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, matchId), eq(balls.loop, match.loop), lte(balls.seq, match.lastSeq)))
      .orderBy(desc(balls.seq))
      .limit(6);
    return { match, finished: finished.map(({ finalState }) => finalState!), recentBalls: recent.reverse().map(toBallMessage) };
  }

  /** Reads the match and stops any ball from being bowled until the transaction ends. */
  async hold(tx: Transaction, matchId: string): Promise<{ loop: number; state: MatchState; isEnded: boolean }> {
    const [match] = await tx.select().from(matches).where(eq(matches.id, matchId)).for('share');
    if (!match) throw matchNotFound();
    const { loop, state } = await this.sync(tx, match);
    return { loop, state, isEnded: match.endedAt !== null };
  }

  /**
   * Every ball after `since`, in order. Without `since`, the current loop. A long absence is answered
   * from the start of the previous loop, and `firstSeq` tells the client where that is.
   */
  async ballsSince(matchId: string, since?: number) {
    const [match] = await this.db.select().from(matches).where(eq(matches.id, matchId));
    if (!match) throw matchNotFound();
    const [oldest] = await this.db
      .select({ firstSeq: matchLoops.firstSeq })
      .from(matchLoops)
      .where(and(eq(matchLoops.matchId, matchId), gte(matchLoops.loop, match.loop - (since === undefined ? 0 : 1))))
      .orderBy(asc(matchLoops.loop))
      .limit(1);
    const firstSeq = oldest?.firstSeq ?? 1;
    const after = Math.max(since ?? 0, firstSeq - 1);
    const rows = await this.db
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, matchId), gt(balls.seq, after)))
      .orderBy(asc(balls.seq));
    return { balls: rows.map(toBallMessage), firstSeq };
  }

  /** A stored ball and the match just before it. */
  async momentBefore(matchId: string, seq: number): Promise<{ ball: Ball; before: MatchState }> {
    const [found] = await this.db
      .select({ ball: balls, loop: matchLoops })
      .from(balls)
      .innerJoin(matchLoops, and(eq(matchLoops.matchId, balls.matchId), eq(matchLoops.loop, balls.loop)))
      .where(and(eq(balls.matchId, matchId), eq(balls.seq, seq)));
    if (!found) throw new ApiError(404, 'ball_not_found', 'That ball is no longer stored.');
    const { ball, loop } = found;
    const earlier = await this.db
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, matchId), gte(balls.seq, loop.firstSeq), lt(balls.seq, seq)))
      .orderBy(asc(balls.seq));
    return { ball, before: earlier.reduce(applyDelivery, startMatch(loop.fixture)) };
  }

  /**
   * Bowls and stores one ball. The match row stays locked until the ball is committed, so parallel
   * calls, even from different servers, get consecutive sequence numbers.
   */
  async bowl(matchId: string, force?: ForcedEvent): Promise<BallMessage> {
    const startedAt = performance.now();
    const { ball, before, snapshot, overEnded } = await this.db.transaction(async (tx) => {
      // Waiting for the disk sometimes took over half a second on the shared host. If Postgres itself
      // crashes, the last ball may be lost and bowled again, but the stored match stays consistent.
      await tx.execute(sql`set local synchronous_commit = off`);
      const [match] = await tx.select().from(matches).where(eq(matches.id, matchId)).for('update');
      if (!match) throw matchNotFound();

      if (match.endedAt) throw matchOver();
      let { loop } = match;
      let { state } = await this.sync(tx, match);
      if (loop === 0 || state.result) {
        loop += 1;
        state = await this.startLoop(tx, match, loop);
      }

      const seq = match.lastSeq + 1;
      const delivery = nextDelivery(state, this.options.random ?? Math.random, force);
      const before = state;
      const inningsIndex = state.innings.length - 1;
      state = applyDelivery(state, delivery);
      const score = scoreOf(state.innings[inningsIndex]!);

      const [ball] = await tx.insert(balls).values({ matchId, seq, loop, ...delivery, score }).returning();
      const endedAt = match.isOnce && state.result ? sql`now()` : null;
      await tx.update(matches).set({ loop, lastSeq: seq, endedAt }).where(eq(matches.id, matchId));
      const { innings, over } = delivery;
      const runs = finishedOverRuns(state, { innings, over });
      if (runs !== null) {
        const points = Object.fromEntries(BUCKETS.map((b) => [b, pointsFor(b, runs)])) as Record<Bucket, number>;
        await tx.insert(overResults).values({ matchId, loop, innings, over, runs, points });
      }
      if (state.result) {
        await tx
          .update(matchLoops)
          .set({ finalState: state })
          .where(and(eq(matchLoops.matchId, matchId), eq(matchLoops.loop, loop)));
      }
      return { ball: ball!, before, snapshot: { loop, seq, state }, overEnded: runs !== null };
    });
    this.remember(matchId, snapshot);
    this.storeTimes = [...this.storeTimes.slice(-99), Math.round(performance.now() - startedAt)];
    const message = toBallMessage(ball);
    this.options.onBall?.(message, before, snapshot.state);
    if (overEnded) this.options.onOverEnd?.(matchId);
    return message;
  }

  private async startLoop(tx: Transaction, match: Match, loop: number): Promise<MatchState> {
    const fixture = fixtureFor(loop);
    await tx.insert(matchLoops).values({ matchId: match.id, loop, fixture, firstSeq: match.lastSeq + 1 });

    const [expired] = await tx
      .select({ before: max(matchLoops.firstSeq) })
      .from(matchLoops)
      .where(and(eq(matchLoops.matchId, match.id), lt(matchLoops.startedAt, sql`now() - ${KEEP_BALLS_FOR}`)));
    if (expired?.before) {
      await tx.delete(balls).where(and(eq(balls.matchId, match.id), lt(balls.seq, expired.before)));
    }
    return startMatch(fixture);
  }

  /** Returns the state at `match.lastSeq`, applying any stored balls this server hasn't seen. */
  private async sync(tx: Transaction, match: Match): Promise<Snapshot> {
    if (match.loop === 0) return { loop: 0, seq: 0, state: startMatch(fixtureFor(1)) };

    let snapshot = this.snapshots.get(match.id);
    if (snapshot?.loop !== match.loop || snapshot.seq > match.lastSeq) {
      const [loop] = await tx
        .select()
        .from(matchLoops)
        .where(and(eq(matchLoops.matchId, match.id), eq(matchLoops.loop, match.loop)));
      snapshot = { loop: match.loop, seq: loop!.firstSeq - 1, state: startMatch(loop!.fixture) };
    }
    if (snapshot.seq === match.lastSeq) return snapshot;

    const missed = await tx
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, match.id), gt(balls.seq, snapshot.seq)))
      .orderBy(asc(balls.seq));
    snapshot = { loop: match.loop, seq: match.lastSeq, state: missed.reduce(applyDelivery, snapshot.state) };
    this.remember(match.id, snapshot);
    return snapshot;
  }

  private remember(matchId: string, snapshot: Snapshot) {
    const known = this.snapshots.get(matchId);
    if (!known || snapshot.seq > known.seq) {
      // Set again at the end, so the first one is always the least used.
      this.snapshots.delete(matchId);
      this.snapshots.set(matchId, snapshot);
      if (this.snapshots.size > MAX_SNAPSHOTS) this.snapshots.delete(this.snapshots.keys().next().value!);
    }
  }
}

export const matchOver = () => new ApiError(409, 'match_over', 'This match is over.');

export const matchNotFound = () => new ApiError(404, 'match_not_found', 'There is no match with this id.');

/** The parts of a match that a scoreboard needs. */
export function toMatchSummary({ id, title, loop, lastSeq, state, isOnce, endedAt }: LiveMatch) {
  const { battingFirst, bowlingFirst, venue } = state.fixture;
  return {
    id,
    title,
    status: endedAt ? ('finished' as const) : ('live' as const),
    /** Played once, rather than again and again like the demo match. */
    isOnce,
    loop,
    lastSeq,
    teams: [battingFirst, bowlingFirst].map(({ name, short }) => ({ name, short })),
    innings: state.innings.map((inn) => ({ number: inn.number, ...scoreOf(inn) })),
    currentInnings: currentInnings(state).number,
    result: state.result,
    venue: isVenue(venue) ? venueOf(venue) : null,
  };
}

export const toMatchDetail = (match: LiveMatch) => ({
  ...toMatchSummary(match),
  previousResult: match.previousResult,
  fixture: match.state.fixture,
  scorecard: match.state.innings.map((inn) => {
    const { bowlerRunsThisOver, lastBowler, ...card } = inn;
    return { ...card, ...scoreOf(inn) };
  }),
});
