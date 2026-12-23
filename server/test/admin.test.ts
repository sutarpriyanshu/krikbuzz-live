import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect } from '../src/db/client.js';
import { users } from '../src/db/schema.js';
import { startLocal, type Target } from './harness.js';

const { pool, db } = connect(process.env.TEST_DATABASE_URL!);
let target: Target;
beforeAll(async () => {
  target = await startLocal();
}, 30_000);
afterAll(async () => {
  await target.close();
  await pool.end();
});

it('deletes only the accounts that live tests create', async () => {
  const id = randomUUID();
  const account = (email: string, name = 'Test Fan', role: 'fan' | 'admin' = 'fan', createdAt = new Date('2026-01-01')) => ({ email, name, role, createdAt, passwordHash: 'x' });
  const kept = [
    account(`fan-${id}@example.org`),
    account(`my-fan-${id}@example.com`),
    account(`fan-${id}@example.com.in`),
    account(`fan-12-${id}@example.com`),
    account(`fan-${randomUUID()}@example.com`, 'Priya'),
    account(`fan-${randomUUID()}@example.com`, 'Test Fan', 'admin'),
    account(`fan-${randomUUID()}@example.com`, 'Test Fan', 'fan', new Date()),
  ];
  const test = account(`fan-${id}@example.com`);
  const all = [...kept, test].map(({ email }) => email);
  await db.insert(users).values([...kept, test]);

  const post = (path: string, body: object, token = '') =>
    fetch(target.url + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const { token } = (await (await post('/api/auth/login', target.admin!)).json()) as { token: string };
  const { deleted } = (await (await post('/api/admin/test-accounts/delete', {}, token)).json()) as { deleted: number };
  expect(deleted).toBeGreaterThan(0);

  const left = await db.select({ email: users.email }).from(users).where(inArray(users.email, all));
  expect(left.map(({ email }) => email).sort()).toEqual(kept.map(({ email }) => email).sort());
  await db.delete(users).where(inArray(users.email, all));
});
