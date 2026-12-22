import { setTimeout as sleep } from 'node:timers/promises';
import { eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUCKETS, bucketFor, finishedOverRuns, hasStarted, nextOver, pointsFor, type Bucket } from '../src/cricket/predictions.js';
import { applyDelivery, currentInnings, scoreOf, startMatch } from '../src/cricket/scoring.js';
import { nextDelivery, type ForcedEvent } from '../src/cricket/simulator.js';
import { fixtureFor } from '../src/cricket/teams.js';
import { connect, runMigrations } from '../src/db/client.js';
import { balls, matches, matchLoops, overResults, predictions, users } from '../src/db/schema.js';
import { MatchService } from '../src/match/service.js';
import { PredictionService } from '../src/predictions/service.js';

describe('rules', () => {
  it.each([
    [0, '0-5'],
    [5, '0-5'],
    [6, '6-10'],
    [10, '6-10'],
    [11, '11+'],
    [36, '11+'],
  ])('puts %i runs in %s', (runs, bucket) => expect(bucketFor(runs)).toBe(bucket));

  it('gives 10 for the right range, 3 for one next to it and 0 for two away', () => {
    const table = [3, 8, 15].map((runs) => BUCKETS.map((guess) => pointsFor(guess, runs)));
    expect(table).toEqual([
      [10, 3, 0],
      [3, 10, 3],
      [0, 3, 10],
    ]);
  });

  it('follows overs through whole matches', () => {
    for (let loop = 1; loop <= 30; loop++) {
      let state = startMatch(fixtureFor(loop));
      while (!state.result) {
        const upcoming = nextOver(state);
        if (upcoming) {
          expect(hasStarted(state, upcoming)).toBe(false);
          expect(finishedOverRuns(state, upcoming)).toBeNull();
        }
        const delivery = nextDelivery(state, Math.random);
        state = applyDelivery(state, delivery);
        expect(hasStarted(state, delivery)).toBe(true);
        const inn = state.innings[delivery.innings - 1]!;
        const ended = inn.closed || (inn.balls % 6 === 0 && delivery.extra?.kind !== 'wide' && delivery.extra?.kind !== 'noBall');
        expect(finishedOverRuns(state, delivery)).toBe(ended ? inn.overRuns[delivery.over] : null);
      }
      expect(nextOver(state)).toBeNull();
    }
  });

  it('closes an over on its first delivery, even a wide', () => {
    const start = startMatch(fixtureFor(1));
    expect(nextOver(start)).toEqual({ innings: 1, over: 0 });
    const state = applyDelivery(start, nextDelivery(start, Math.random, 'wide'));
    expect(currentInnings(state).balls).toBe(0);
    expect(hasStarted(state, { innings: 1, over: 0 })).toBe(true);
    expect(nextOver(state)).toEqual({ innings: 1, over: 1 });
  });
});

describe('service', () => {
  const { pool, db } = connect(process.env.TEST_DATABASE_URL!);
  const id = `predict-${Date.now()}`;
  let overEnds = 0;
  const service = new MatchService(db, { onOverEnd: () => overEnds++ });
  const game = new PredictionService(db, service);
  let fans: string[];

  beforeAll(async () => {
    await runMigrations(pool);
    await db.insert(matches).values({ id, title: 'Prediction match' });
    const names = ['Asha', 'Bilal', 'Chen', 'Dev'];
    const created = await db
      .insert(users)
      .values(names.map((name) => ({ name, email: `${name}-${id}@example.com`.toLowerCase(), passwordHash: 'none' })))
      .returning();
    fans = names.map((name) => created.find((user) => user.name === name)!.id);
  });
  afterAll(async () => {
    for (const table of [predictions, overResults, balls, matchLoops]) await db.delete(table).where(eq(table.matchId, id));
    await db.delete(matches).where(eq(matches.id, id));
    for (const fan of fans) await db.delete(users).where(eq(users.id, fan));
    await pool.end();
  });

  const bowl = async (...events: ForcedEvent[]) => {
    for (const event of events) await service.bowl(id, event);
  };
  const guess = (fan: number, over: number, bucket: Bucket, extra: { innings?: 1 | 2; loop?: number } = {}) =>
    game.predict(id, fans[fan]!, { innings: 1, over, bucket, ...extra });
  /** Bowls until the current over ends and returns the over that has not started. */
  const finishOver = async () => {
    let { state } = await service.get(id);
    while (currentInnings(state).bowler !== null) {
      await bowl('dot');
      ({ state } = await service.get(id));
    }
    return nextOver(state)!;
  };
  const settledWithin = (promise: Promise<unknown>, ms: number) => {
    const settled = promise.then(() => true, () => true);
    return Promise.race([settled, sleep(ms).then(() => false)]);
  };
  const table = async () => (await game.leaderboard(id, 'match')).leaderboard.map((e) => [e.rank, e.name, e.points, e.exact]);

  it('takes one prediction per fan, even when the same one arrives many times at once', async () => {
    const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => guess(0, 0, BUCKETS[i % 3]!)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toMatchObject({ code: 'already_predicted' });
    expect(await db.$count(predictions, eq(predictions.matchId, id))).toBe(1);
    await db.delete(predictions).where(eq(predictions.matchId, id));
  });

  it('scores an over when it ends and not before', async () => {
    await guess(0, 0, '6-10');
    await guess(1, 0, '11+');
    await guess(2, 0, '0-5');
    await guess(3, 1, '0-5');
    await bowl('four', 'wide', 'dot', 'dot', 'dot', 'single');
    expect((await table()).map((row) => row[2])).toEqual([0, 0, 0, 0]);
    expect(overEnds).toBe(0);
    await bowl('dot');
    // 6 runs: 4, a wide and 1.
    expect(overEnds).toBe(1);
    expect(await table()).toEqual([
      [1, 'Asha', 10, 1],
      [2, 'Bilal', 3, 0],
      [2, 'Chen', 3, 0],
      [4, 'Dev', 0, 0],
    ]);
  });

  it('locks an over at its first ball', async () => {
    await expect(guess(0, 0, '0-5')).rejects.toMatchObject({ statusCode: 409, code: 'prediction_locked' });
    await guess(0, 1, '0-5');
    await bowl('wide');
    await expect(guess(1, 1, '0-5')).rejects.toMatchObject({ code: 'prediction_locked' });
    await guess(1, 2, '0-5');
    await guess(1, 0, '0-5', { innings: 2 });
  });

  it('rejects a prediction that was already waiting when the first ball was stored', async () => {
    // A second server that has not seen the latest balls must reach the same decision.
    const other = new PredictionService(db, new MatchService(db));
    const target = await finishOver();
    let prediction!: Promise<unknown>;
    await db.transaction(async (tx) => {
      // Stands in for a ball being stored: it holds the match while the prediction arrives.
      const [match] = await tx.select().from(matches).where(eq(matches.id, id)).for('update');
      const { state } = await service.get(id);
      const delivery = nextDelivery(state, Math.random, 'dot');
      prediction = other.predict(id, fans[0]!, { ...target, bucket: '0-5' });
      prediction.catch(() => {});
      expect(await settledWithin(prediction, 200)).toBe(false);
      const score = scoreOf(currentInnings(applyDelivery(state, delivery)));
      const seq = match!.lastSeq + 1;
      await tx.insert(balls).values({ matchId: id, seq, loop: match!.loop, ...delivery, score });
      await tx.update(matches).set({ lastSeq: seq }).where(eq(matches.id, id));
    });
    await expect(prediction).rejects.toMatchObject({ code: 'prediction_locked' });
  });

  it('makes a ball wait for a prediction that is being stored', async () => {
    await finishOver();
    let ball!: Promise<unknown>;
    await db.transaction(async (tx) => {
      await service.hold(tx, id);
      ball = service.bowl(id, 'dot');
      expect(await settledWithin(ball, 200)).toBe(false);
    });
    await ball;
  });

  it('shows the top 100, and always the fan who asks', async () => {
    const crowd = await db
      .insert(users)
      .values(Array.from({ length: 110 }, (_, i) => ({ name: 'Crowd', email: `crowd-${i}-${id}@example.com`, passwordHash: 'none' })))
      .returning();
    const { innings, over } = await finishOver();
    const last = crowd.at(-1)!.id;
    for (const { id: fan } of crowd) await game.predict(id, fan, { innings, over, bucket: fan === last ? '11+' : '0-5' });
    await bowl('dot', 'dot', 'dot', 'dot', 'dot', 'dot');
    expect((await game.leaderboard(id, 'match')).leaderboard).toHaveLength(100);
    const seen = (await game.leaderboard(id, 'match', last)).leaderboard;
    expect(seen).toHaveLength(101);
    expect(seen.at(-1)).toMatchObject({ userId: last, points: 0 });
    expect(seen.at(-1)!.rank).toBeGreaterThan(110);
    await db.delete(users).where(like(users.email, `crowd-%${id}@example.com`));
  });

  it('keeps predictions apart between matches, and adds them up over all of them', async () => {
    await db.delete(predictions).where(eq(predictions.matchId, id));
    let match = await service.get(id);
    const { loop } = match;
    const { innings, over } = nextOver(match.state) ?? { innings: 2 as const, over: 19 };
    await guess(0, over, '0-5', { innings });
    while (!match.state.result) {
      await service.bowl(id);
      match = await service.get(id);
    }
    await expect(guess(0, 5, '0-5', { loop })).rejects.toMatchObject({ code: 'prediction_locked' });
    expect(await guess(0, 0, '0-5')).toEqual({ loop: loop + 1, innings: 1, over: 0, bucket: '0-5' });
    expect((await game.mine(id, fans[0]!)).map((p) => p.loop)).toEqual([loop, loop + 1]);
    await bowl('dot', 'dot', 'dot', 'dot', 'dot', 'dot');
    expect(await table()).toEqual([[1, 'Asha', 10, 1]]);
    expect((await game.leaderboard(id, 'all')).leaderboard[0]!.points).toBeGreaterThanOrEqual(10);
    expect(await game.mine(id, fans[0]!)).toHaveLength(1);
  }, 30_000);
});
