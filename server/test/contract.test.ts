import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
    expect([401, 403]).not.toContain((await call('POST', path, { token: body.token })).status);
  });
});

it('answers unknown API paths with JSON', async () => {
  const result = await call('GET', '/api/nothing-here');
  expect(result.status).toBe(404);
  expect(result.body.error.code).toBe('not_found');
});
