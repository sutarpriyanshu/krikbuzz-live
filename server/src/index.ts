import { buildApp } from './app.js';
import { ensureAdmin } from './auth/service.js';
import { loadConfig } from './config.js';
import { connect, runMigrations } from './db/client.js';

const config = loadConfig();
const { pool, db } = connect(config.DATABASE_URL);

await runMigrations(pool);
if (config.ADMIN_EMAIL && config.ADMIN_PASSWORD) await ensureAdmin(db, config.ADMIN_EMAIL, config.ADMIN_PASSWORD);

const app = await buildApp({ config, db });
await app.listen({ host: config.HOST, port: config.PORT });

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  });
}
