import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, runMigrations } from '../src/db/client.js';
import { balls, matches, matchLoops, overResults } from '../src/db/schema.js';
import { startBowling } from '../src/match/runner.js';
import { DEMO_MATCH_ID, MatchService } from '../src/match/service.js';

const { pool, db } = connect(process.env.TEST_DATABASE_URL!);
const id = `test-${Date.now()}`;

beforeAll(async () => {
  await runMigrations(pool);
  await db.insert(matches).values({ id, title: 'Test match' });
});
afterAll(async () => {
  await db.delete(overResults).where(eq(overResults.matchId, id));
  await db.delete(balls).where(eq(balls.matchId, id));
  await db.delete(matchLoops).where(eq(matchLoops.matchId, id));
  await db.delete(matches).where(eq(matches.id, id));
  await pool.end();
});

it('gives consecutive seq numbers when two servers bowl at once', async () => {
  const servers = [new MatchService(db), new MatchService(db)];
  const bowled = await Promise.all(Array.from({ length: 40 }, (_, i) => servers[i % 2]!.bowl(id)));
  expect(bowled.map((b) => b.seq).sort((a, b) => a - b)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
});

it('resumes the same match after a restart', async () => {
  const before = await new MatchService(db).get(id);
  const restarted = new MatchService(db);
  const ball = await restarted.bowl(id);
  expect(ball).toMatchObject({ seq: before.lastSeq + 1, loop: before.loop });
  expect(await restarted.get(id)).toEqual(await new MatchService(db).get(id));
});

it('starts the next loop straight away, keeps counting seq and stores the final scorecard', async () => {
  const service = new MatchService(db);
  let ball = await service.bowl(id);
  const reader = new MatchService(db);
  while (ball.loop < 3) {
    const next = await service.bowl(id);
    expect(next.seq).toBe(ball.seq + 1);
    if (next.loop > ball.loop) expect(next).toMatchObject({ loop: ball.loop + 1, innings: 1, over: 0, ball: 1 });
    ball = next;
  }
  expect((await reader.get(id)).state).toEqual((await service.get(id)).state);

  const loops = await db.select().from(matchLoops).where(eq(matchLoops.matchId, id)).orderBy(matchLoops.loop);
  expect(loops.map((l) => Boolean(l.finalState?.result))).toEqual([true, true, false]);

  // A client that has been away for more than a loop restarts from the previous loop.
  const replay = await service.ballsSince(id, 0);
  expect(replay.firstSeq).toBe(loops[1]!.firstSeq);
  expect(replay.balls[0]!.seq).toBe(replay.firstSeq);
  expect(replay.balls.at(-1)!.seq).toBe(ball.seq);
  expect((await service.ballsSince(id)).firstSeq).toBe(loops[2]!.firstSeq);
}, 30_000);

it('lets one server bowl at a time and hands over when it stops', async () => {
  const leaders: string[] = [];
  const log = (name: string) => ({ info: () => leaders.push(name), error: () => {} });
  const service = new MatchService(db);
  await service.ensureDemo();
  const first = startBowling({ pool, service, intervalMs: 50, log: log('first') });
  await expect.poll(() => leaders).toEqual(['first']);
  const second = startBowling({ pool, service: new MatchService(db), intervalMs: 50, log: log('second') });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  expect(leaders).toEqual(['first']);

  await first.stop();
  await expect.poll(() => leaders, { timeout: 3000 }).toEqual(['first', 'second']);
  const { lastSeq } = await service.get(DEMO_MATCH_ID);
  await expect.poll(async () => (await service.get(DEMO_MATCH_ID)).lastSeq).toBeGreaterThan(lastSeq);
  await second.stop();
});
