import type { AddressInfo } from 'node:net';
import { buildApp } from './app.js';
import { ensureAdmin } from './auth/service.js';
import type { Config } from './config.js';
import { connect, runMigrations } from './db/client.js';
import { startDemo } from './match/runner.js';
import { MatchService } from './match/service.js';
import { Bus } from './realtime/bus.js';
import { Hub } from './realtime/hub.js';
import { serveSockets } from './realtime/socket.js';

/** Starts one complete server: API, WebSocket hub and a stand-in for the ball simulator. */
export async function startServer(config: Config) {
  const { pool, db } = connect(config.DATABASE_URL);
  await runMigrations(pool);
  if (config.ADMIN_EMAIL && config.ADMIN_PASSWORD) await ensureAdmin(db, config.ADMIN_EMAIL, config.ADMIN_PASSWORD);

  const matches = new MatchService(db, { onBall: (ball) => bus.publish(ball) });
  await matches.ensureDemo();
  const hub = new Hub(
    (matchId, since) => matches.ballsSince(matchId, since),
    (error) => app.log.error(error, 'Realtime feed error'),
  );
  const app = await buildApp({
    config,
    db,
    matches,
    status: () => ({ instance: bus.instance, realtime: bus.mode, viewers: hub.viewers, storeMs: matches.storeTime, time: Date.now() }),
  });
  const bus = new Bus(config.REDIS_URL, app.log);
  bus.onEvent((event) => hub.receive(event));
  const sockets = serveSockets(app.server, hub, (error) => app.log.error(error, 'WebSocket error'));

  await app.listen({ host: config.HOST, port: config.PORT });
  const demo = startDemo({ pool, service: matches, intervalMs: config.BALL_INTERVAL_MS, log: app.log });

  return {
    port: (app.server.address() as AddressInfo).port,
    async close() {
      await demo.stop();
      sockets.close();
      hub.close();
      await app.close();
      bus.close();
      await pool.end();
    },
  };
}
