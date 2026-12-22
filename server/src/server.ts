import type { AddressInfo } from 'node:net';
import { Gemini, noAi, type Ai } from './ai/gemini.js';
import { buildApp } from './app.js';
import { ensureAdmin } from './auth/service.js';
import { Moderator } from './chat/moderation.js';
import { ChatService } from './chat/service.js';
import type { Config } from './config.js';
import { connect, runMigrations } from './db/client.js';
import { startDemo } from './match/runner.js';
import { MatchService } from './match/service.js';
import { PredictionService } from './predictions/service.js';
import { Bus } from './realtime/bus.js';
import { Hub } from './realtime/hub.js';
import { serveSockets } from './realtime/socket.js';

/** Starts one complete server: API, WebSocket hub and the ball simulator. */
export async function startServer(config: Config, options: { ai?: Ai } = {}) {
  const ai = options.ai ?? (config.GEMINI_API_KEY ? new Gemini(config.GEMINI_API_KEY, config.GEMINI_MODELS) : noAi);
  const { pool, db } = connect(config.DATABASE_URL);
  await runMigrations(pool);
  if (config.ADMIN_EMAIL && config.ADMIN_PASSWORD) await ensureAdmin(db, config.ADMIN_EMAIL, config.ADMIN_PASSWORD);

  const matches = new MatchService(db, {
    onBall: (ball) => bus.publish(ball),
    onOverEnd: (matchId) => {
      predictions
        .leaderboard(matchId, 'match')
        .then((board) => bus.publish({ type: 'leaderboard', ...board }))
        .catch((error) => app.log.error(error, 'The leaderboard was not sent'));
    },
  });
  const predictions = new PredictionService(db, matches);
  const chat = new ChatService(db, new Moderator(ai), (event) => bus.publish(event));
  await matches.ensureDemo();
  const hub = new Hub(
    (matchId, since) => matches.ballsSince(matchId, since),
    (error) => app.log.error(error, 'Realtime feed error'),
  );
  const app = await buildApp({
    config,
    db,
    matches,
    predictions,
    chat,
    status: () => ({
      instance: bus.instance,
      realtime: bus.mode,
      viewers: hub.viewers,
      storeMs: matches.storeTime,
      ai: ai.status(),
      time: Date.now(),
    }),
  });
  const bus = new Bus(config.REDIS_URL, app.log);
  bus.onEvent((event) => hub.receive(event));
  const sockets = serveSockets(app.server, hub, (error) => app.log.error(error, 'WebSocket error'));

  await app.listen({ host: config.HOST, port: config.PORT });
  chat.recheckPending().catch((error) => app.log.error(error, 'Chat messages were not rechecked'));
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
