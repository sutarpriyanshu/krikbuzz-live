import { and, count, eq, lt, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Guards } from '../auth/guards.js';
import type { Db } from '../db/client.js';
import { users } from '../db/schema.js';

/** The accounts `test/contract.test.ts` creates on a live site, once that run is surely over. */
const isTestAccount = and(
  sql`${users.email} ~ '^fan-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}@example[.]com$'`,
  eq(users.name, 'Test Fan'),
  eq(users.role, 'fan'),
  lt(users.createdAt, sql`now() - interval '1 hour'`),
);

export function adminRoutes(app: FastifyInstance, { db, guards }: { db: Db; guards: Guards }) {
  const adminOnly = { preHandler: guards.requireAdmin };

  app.get('/api/admin/test-accounts', adminOnly, async () => {
    const [row] = await db.select({ count: count() }).from(users).where(isTestAccount);
    return row;
  });

  /** Their predictions and chat messages go with them. */
  app.post('/api/admin/test-accounts/delete', adminOnly, async () => {
    const deleted = await db.delete(users).where(isTestAccount).returning({ id: users.id });
    return { deleted: deleted.length };
  });
}
