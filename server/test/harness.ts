import type { AddressInfo } from 'node:net';
import { buildApp } from '../src/app.js';
import { ensureAdmin } from '../src/auth/service.js';
import { loadConfig } from '../src/config.js';
import { connect, runMigrations } from '../src/db/client.js';
import { startDemo } from '../src/match/runner.js';
import { MatchService } from '../src/match/service.js';

export interface Target {
  url: string;
  admin: { email: string; password: string } | null;
  close(): Promise<void>;
}

/** Targets the live site when CONTRACT_URL is set, otherwise a local server on the test database. */
export async function startTarget(): Promise<Target> {
  const live = process.env.CONTRACT_URL;
  if (live) {
    const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
    return { url: live.replace(/\/$/, ''), admin: email && password ? { email, password } : null, close: async () => {} };
  }

  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error('Set TEST_DATABASE_URL for a local run, or CONTRACT_URL for a live one.');
  const admin = { email: 'admin@example.com', password: 'local-admin-password' };
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: databaseUrl, JWT_SECRET: 'test-secret-'.repeat(4) });
  const { pool, db } = connect(databaseUrl);
  await runMigrations(pool);
  await ensureAdmin(db, admin.email, admin.password);
  const matches = new MatchService(db);
  await matches.ensureDemo();
  const app = await buildApp({ config, db, matches });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const demo = startDemo({ pool, service: matches, intervalMs: 100, log: app.log });
  return {
    url: `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`,
    admin,
    async close() {
      await demo.stop();
      await app.close();
      await pool.end();
    },
  };
}
