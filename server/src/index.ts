import { loadConfig } from './config.js';
import { startServer } from './server.js';

const server = await startServer(loadConfig());

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    // Don't let a phone that never closes its socket hold up a deploy.
    setTimeout(() => process.exit(0), 5000).unref();
    await server.close();
    process.exit(0);
  });
}
