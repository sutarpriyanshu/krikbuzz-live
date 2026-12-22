import { afterAll, beforeAll, expect, it } from 'vitest';
import { connectFan, isUnbroken } from './fan.js';
import { startLocal, type Target } from './harness.js';

const REDIS_URL = process.env.TEST_REDIS_URL;
let servers: Target[] = [];

beforeAll(async () => {
  if (!REDIS_URL) return;
  servers = [await startLocal({ REDIS_URL }), await startLocal({ REDIS_URL })];
}, 30_000);
afterAll(() => Promise.all(servers.map((s) => s.close().catch(() => {}))));

it.skipIf(!REDIS_URL)('sends every ball to fans on both servers, and survives losing the one that bowls', async () => {
  const [first, second] = servers as [Target, Target];
  for (const { url } of servers) {
    await expect.poll(async () => (await (await fetch(`${url}/api/status`)).json()).realtime).toBe('redis');
  }
  const fans = [await connectFan(first.url), await connectFan(second.url)] as const;
  await expect.poll(() => Math.min(...fans.map((f) => f.balls.length)), { timeout: 5000 }).toBeGreaterThan(15);

  const [a, b] = fans.map((f) => new Map(f.balls.map((ball) => [ball.seq, ball.receivedAt])));
  const shared = [...a!.keys()].filter((seq) => b!.has(seq));
  expect(shared.length).toBeGreaterThan(10);
  // Well under the silence check, so these arrived through Redis and not by polling Postgres.
  for (const seq of shared) expect(Math.abs(a!.get(seq)! - b!.get(seq)!)).toBeLessThan(500);

  // Only the server that bowls works out the leaderboard, so the second fan's copy came through Redis.
  await expect.poll(() => Math.min(...fans.map((f) => f.leaderboards.length)), { timeout: 5000 }).toBeGreaterThan(0);

  // A chat message sent to one server reaches fans on the other, and the limit covers both.
  const author = { email: `chat-${Date.now()}@example.com`, password: 'cover-drive-4', name: 'Test Fan' };
  const post = (url: string, path: string, body: object, token = '') =>
    fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const { token } = (await (await post(first.url, '/api/auth/signup', author)).json()) as { token: string };
  const statuses = await Promise.all(
    Array.from({ length: 8 }, async (_, i) => (await post(servers[i % 2]!.url, '/api/matches/demo/chat', { text: `Hello ${i}` }, token)).status),
  );
  expect(statuses.filter((status) => status === 201)).toHaveLength(5);
  await expect.poll(() => fans.map((f) => f.chat.length)).toEqual([5, 5]);

  // The first server started first, so it holds the lock and is the one bowling.
  await first.close();
  await expect.poll(() => fans[0].closed).toBe(true);
  const lastSeen = fans[0].balls.at(-1)!.seq;
  const reconnected = await connectFan(second.url, { since: lastSeen });
  await expect.poll(() => reconnected.balls.length, { timeout: 8000 }).toBeGreaterThan(5);

  expect(reconnected.balls[0]!.seq).toBe(lastSeen + 1);
  expect(isUnbroken(fans[1].balls.map((ball) => ball.seq))).toBe(true);
  expect(isUnbroken(reconnected.balls.map((ball) => ball.seq))).toBe(true);
}, 30_000);
