import { loadConfig } from '../src/config.js';
import { startServer } from '../src/server.js';

export interface Target {
  url: string;
  admin: { email: string; password: string } | null;
  close(): Promise<void>;
}

const localAdmin = { email: 'admin@example.com', password: 'local-admin-password' };

export async function startLocal(env: NodeJS.ProcessEnv = {}): Promise<Target> {
  const DATABASE_URL = process.env.TEST_DATABASE_URL;
  if (!DATABASE_URL) throw new Error('Set TEST_DATABASE_URL for a local run, or CONTRACT_URL for a live one.');
  const server = await startServer(
    loadConfig({
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '0',
      DATABASE_URL,
      JWT_SECRET: 'test-secret-'.repeat(4),
      ADMIN_EMAIL: localAdmin.email,
      ADMIN_PASSWORD: localAdmin.password,
      BALL_INTERVAL_MS: '100',
      LEAGUE_DATA_URL: 'off',
      NEWS_URL: 'off',
      ...env,
    }),
  );
  return { url: `http://127.0.0.1:${server.port}`, admin: localAdmin, close: server.close };
}

/** Targets the live site when CONTRACT_URL is set, otherwise a local server on the test database. */
export async function startTarget(): Promise<Target> {
  const live = process.env.CONTRACT_URL;
  if (!live) return startLocal();
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
  return { url: live.replace(/\/$/, ''), admin: email && password ? { email, password } : null, close: async () => {} };
}
