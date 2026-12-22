import { buildApp } from './app.js';
import { ensureAdmin } from './auth/service.js';
import { loadConfig } from './config.js';
import { connect, runMigrations } from './db/client.js';
import { startDemo } from './match/runner.js';
import { MatchService } from './match/service.js';

const config = loadConfig();
const { pool, db } = connect(config.DATABASE_URL);

await runMigrations(pool);
if (config.ADMIN_EMAIL && config.ADMIN_PASSWORD) await ensureAdmin(db, config.ADMIN_EMAIL, config.ADMIN_PASSWORD);

const matches = new MatchService(db);
await matches.ensureDemo();

const app = await buildApp({ config, db, matches });
await app.listen({ host: config.HOST, port: config.PORT });
const demo = startDemo({ pool, service: matches, intervalMs: config.BALL_INTERVAL_MS, log: app.log });

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    await demo.stop();
    await app.close();
    await pool.end();
    process.exit(0);
  });
}
