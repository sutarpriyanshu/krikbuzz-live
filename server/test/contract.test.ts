import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BallMessage } from '../src/match/service.js';
import { connectFan, isUnbroken } from './fan.js';
import { recount } from './recount.js';
import { startTarget, type Target } from './harness.js';

let target: Target;
beforeAll(async () => {
  target = await startTarget();
}, 60_000);
afterAll(() => target?.close());

async function call(method: string, path: string, options: { body?: unknown; token?: string } = {}) {
  const response = await fetch(target.url + path, {
    method,
    headers: {
      ...(options.body !== undefined && { 'content-type': 'application/json' }),
      ...(options.token && { authorization: `Bearer ${options.token}` }),
    },
    ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
  });
  return { status: response.status, body: (await response.json()) as any };
}

const newFan = () => ({ email: `fan-${randomUUID()}@example.com`, password: 'cover-drive-4', name: 'Test Fan' });

describe('health', () => {
  it('reports ok', async () => {
    expect(await call('GET', '/api/health')).toEqual({ status: 200, body: { status: 'ok' } });
  });
});

describe('signup and login', () => {
  it('signs up, logs in and identifies the fan', async () => {
    const fan = newFan();
    const created = await call('POST', '/api/auth/signup', { body: fan });
    expect(created.status).toBe(201);
    expect(created.body.token).toEqual(expect.any(String));
    expect(created.body.user).toEqual({ id: expect.any(String), email: fan.email, name: fan.name, role: 'fan' });

    const loggedIn = await call('POST', '/api/auth/login', { body: { email: fan.email, password: fan.password } });
    expect(loggedIn.status).toBe(200);
    expect(loggedIn.body.user).toEqual(created.body.user);

    const me = await call('GET', '/api/auth/me', { token: loggedIn.body.token });
    expect(me.body.user).toEqual(created.body.user);
  });

  it('ignores a role sent at signup', async () => {
    const { body } = await call('POST', '/api/auth/signup', { body: { ...newFan(), role: 'admin' } });
    expect(body.user.role).toBe('fan');
  });

  it('allows one account per email, whatever the case', async () => {
    const fan = newFan();
    await call('POST', '/api/auth/signup', { body: fan });
    const again = await call('POST', '/api/auth/signup', { body: { ...fan, email: fan.email.toUpperCase() } });
    expect(again.status).toBe(409);
  });

  it('creates one account when the same signup arrives in parallel', async () => {
    const fan = newFan();
    const results = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/api/auth/signup', { body: fan })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
  });

  it.each([
    ['a bad email', { email: 'nope' }],
    ['a short password', { password: '123' }],
    ['a blank name', { name: '   ' }],
  ])('rejects %s', async (_, change) => {
    const result = await call('POST', '/api/auth/signup', { body: { ...newFan(), ...change } });
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('invalid_input');
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const fan = newFan();
    await call('POST', '/api/auth/signup', { body: fan });
    const wrong = await call('POST', '/api/auth/login', { body: { email: fan.email, password: 'wrong-password' } });
    const unknown = await call('POST', '/api/auth/login', { body: { email: newFan().email, password: 'wrong-password' } });
    expect(wrong.status).toBe(401);
    expect(unknown).toEqual(wrong);
  });
});

describe('roles', () => {
  const path = '/api/matches/demo/simulate';

  it('turns away visitors and forged tokens', async () => {
    expect((await call('POST', path)).status).toBe(401);
    expect((await call('POST', path, { token: 'not.a.token' })).status).toBe(401);
  });

  it('forbids a fan from simulating', async () => {
    const { body } = await call('POST', '/api/auth/signup', { body: newFan() });
    expect((await call('POST', path, { token: body.token })).status).toBe(403);
  });

  it('lets an admin past the role check', async ({ skip }) => {
    if (!target.admin) return skip('no admin login given for the live site');
    const { body } = await call('POST', '/api/auth/login', { body: target.admin });
    expect(body.user.role).toBe('admin');
    const bare = await call('POST', path, { token: body.token });
    expect(bare).toMatchObject({ status: 200, body: { ball: { type: 'ball', seq: expect.any(Number) } } });
    const six = await call('POST', path, { token: body.token, body: { event: 'six' } });
    expect(six.body.ball).toMatchObject({ batRuns: 6, runs: 6 });
    expect(six.body.ball.seq).toBeGreaterThan(bare.body.ball.seq);
    expect((await call('POST', path, { token: body.token, body: { event: 'rain' } })).status).toBe(400);
  });
});

describe('live match', () => {
  const ballsSince = async (since?: number): Promise<{ balls: BallMessage[]; firstSeq: number }> =>
    (await call('GET', `/api/matches/demo/balls${since === undefined ? '' : `?since=${since}`}`)).body;

  it('lists the demo match as live', async () => {
    const { status, body } = await call('GET', '/api/matches');
    expect(status).toBe(200);
    expect(body.matches).toContainEqual(expect.objectContaining({ id: 'demo', status: 'live', lastSeq: expect.any(Number) }));
  });

  it('bowls at least every 3 seconds, with no gaps in seq', async () => {
    const { lastSeq } = (await call('GET', '/api/matches/demo')).body.match;
    await sleep(6500);
    const { balls } = await ballsSince(lastSeq);
    expect(balls.length).toBeGreaterThanOrEqual(2);
    balls.forEach((ball, i) => {
      expect(ball).toMatchObject({ type: 'ball', seq: lastSeq + 1 + i });
      if (i > 0) expect(Date.parse(ball.bowledAt) - Date.parse(balls[i - 1]!.bowledAt)).toBeLessThan(3000);
    });
  });

  it('returns only balls after since, and none after the newest', async () => {
    const all = (await ballsSince(0)).balls;
    const middle = all[Math.floor(all.length / 2)]!.seq;
    const later = (await ballsSince(middle)).balls;
    expect(later[0]?.seq ?? middle + 1).toBe(middle + 1);
    expect((await ballsSince(2_000_000_000)).balls).toEqual([]);
  });

  it('shows a scorecard that equals a recount of the balls', async () => {
    const { match } = (await call('GET', '/api/matches/demo')).body;
    const balls = (await ballsSince(0)).balls.filter((b) => b.loop === match.loop && b.seq <= match.lastSeq);
    for (const card of match.scorecard) {
      const expected = recount(balls.filter((b) => b.innings === card.number));
      expect(card).toMatchObject({ runs: expected.runs, wickets: expected.wickets, balls: expected.balls });
      expect(card.overs).toBe(`${Math.floor(expected.balls / 6)}.${expected.balls % 6}`);
      for (const [name, line] of Object.entries(expected.batting)) {
        expect(card.batting.find((b: { name: string }) => b.name === name)).toMatchObject(line);
      }
      for (const [name, line] of Object.entries(expected.bowling)) {
        expect(card.bowling.find((b: { name: string }) => b.name === name)).toMatchObject(line);
      }
    }
  });

  it('rejects an unknown match and a bad since', async () => {
    expect((await call('GET', '/api/matches/nope')).status).toBe(404);
    expect((await call('GET', '/api/matches/nope/balls?since=0')).status).toBe(404);
    expect((await call('GET', '/api/matches/demo/balls?since=abc')).status).toBe(400);
  });
});

it('answers unknown API paths with JSON', async () => {
  const result = await call('GET', '/api/nothing-here');
  expect(result.status).toBe(404);
  expect(result.body.error.code).toBe('not_found');
});

describe('realtime', () => {
  it('sends missed balls in order, then live ones', async () => {
    const { lastSeq } = (await call('GET', '/api/matches/demo')).body.match;
    const since = Math.max(0, lastSeq - 4);
    const fan = await connectFan(target.url, { since });
    await expect.poll(() => fan.balls.at(-1)?.seq ?? 0, { timeout: 8000 }).toBeGreaterThan(lastSeq + 1);
    fan.close();
    expect(fan.balls[0]).toMatchObject({ type: 'ball', seq: since + 1 });
    expect(isUnbroken(fan.balls.map((ball) => ball.seq))).toBe(true);
    expect(fan.synced!.replayed).toBeGreaterThanOrEqual(lastSeq - since);
  });

  it('gives a reconnecting fan every ball it missed', async () => {
    const before = await connectFan(target.url);
    await expect.poll(() => before.balls.length, { timeout: 8000 }).toBeGreaterThan(0);
    before.close();
    const lastSeen = before.balls.at(-1)!.seq;
    await sleep(3000);
    const after = await connectFan(target.url, { since: lastSeen });
    await expect.poll(() => after.synced).not.toBeNull();
    after.close();
    expect(after.balls[0]!.seq).toBe(lastSeen + 1);
    expect(isUnbroken(after.balls.map((ball) => ball.seq))).toBe(true);
  });

  it('refuses an unknown match and a bad since', async () => {
    await expect(connectFan(target.url, { matchId: 'nope' })).rejects.toThrow();
    await expect(connectFan(target.url, { since: 'abc' })).rejects.toThrow();
  });
});
