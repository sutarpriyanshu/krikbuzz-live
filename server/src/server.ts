import type { AddressInfo } from 'node:net';
import { AlertService } from './alerts/service.js';
import { Gemini, noAi, type Ai } from './ai/gemini.js';
import { AskService } from './ask/service.js';
import { buildApp } from './app.js';
import { ensureAdmin } from './auth/service.js';
import { Moderator } from './chat/moderation.js';
import { ChatService } from './chat/service.js';
import { CommentaryService } from './commentary/service.js';
import { SummaryService } from './commentary/summary.js';
import type { Config } from './config.js';
import { prepareForecast } from './cricket/forecast.js';
import { connect, runMigrations } from './db/client.js';
import { storageUsed } from './db/storage.js';
import { startLeagueLoads } from './leagues/loader.js';
import { LeagueService } from './leagues/service.js';
import { startBowling } from './match/runner.js';
import { DEMO_MATCH_ID, MatchService } from './match/service.js';
import { PredictionService } from './predictions/service.js';
import { Bus, type MatchEvent } from './realtime/bus.js';
import { Hub } from './realtime/hub.js';
import { packetResends } from './realtime/resends.js';
import { serveSockets } from './realtime/socket.js';
import { CricketNews } from './news/service.js';
import { RealCricket } from './realCricket/service.js';
import { SuperLeague } from './superLeague/service.js';
import { WhatIfService } from './whatIf/service.js';

/** League matches run a little slower than the demo match, which saves database writes. */
const LEAGUE_PACE = 1.4;

/** Starts one complete server: API, WebSocket hub and the ball simulator. */
export async function startServer(config: Config, options: { ai?: Ai } = {}) {
  const ai = options.ai ?? (config.GEMINI_API_KEY ? new Gemini(config.GEMINI_API_KEY, { quick: config.GEMINI_MODELS, bulk: config.GEMINI_BULK_MODELS }) : noAi);
  const { pool, db } = connect(config.DATABASE_URL);
  await runMigrations(pool);
  if (config.ADMIN_EMAIL && config.ADMIN_PASSWORD) await ensureAdmin(db, config.ADMIN_EMAIL, config.ADMIN_PASSWORD);

  const matches = new MatchService(db, {
    onBall: (ball, before, after) => {
      bus.publish(ball);
      // Everything from here on happens after fans have the ball.
      if (ball.matchId === DEMO_MATCH_ID) commentary.add(ball, before, after);
      else commentary.reuse(ball);
      if (ball.wicket) alerts.onWicket(ball, after).catch((error) => app.log.error(error, 'Wicket alerts were not sent'));
      if (after.innings[ball.innings - 1]!.closed) {
        summaries
          .write(ball.matchId, ball.loop, ball.innings, after, ball.matchId !== DEMO_MATCH_ID)
          .catch((error) => app.log.error(error, 'The innings summary was not written'));
      }
    },
    onOverEnd: (matchId) => {
      predictions
        .leaderboard(matchId, 'match')
        .then((board) => bus.publish({ type: 'leaderboard', ...board }))
        .catch((error) => app.log.error(error, 'The leaderboard was not sent'));
    },
  });
  const predictions = new PredictionService(db, matches);
  const alerts = new AlertService(db, matches, config.SITE_URL);
  const spectators = {
    isWatched: () => hub.viewersOf(DEMO_MATCH_ID) > 0 || bus.isWatchedElsewhere,
    publish: (event: MatchEvent) => bus.publish(event),
    onError: (error: unknown) => app.log.error(error, 'Commentary was not stored'),
  };
  const commentary = new CommentaryService(db, ai, spectators);
  const summaries = new SummaryService(db, ai, spectators);
  const ask = new AskService(matches, ai);
  const leagues = new LeagueService(db);
  const leagueIntervalMs = config.BALL_INTERVAL_MS * LEAGUE_PACE;
  const superLeague = new SuperLeague(db, matches, { ballMs: leagueIntervalMs });
  const realCricket = new RealCricket(db, config.HIGHLIGHTLY_API_KEY, { smallKey: config.CRICKETDATA_API_KEY });
  const news = new CricketNews(db, config.NEWS_URL);
  const whatIf = new WhatIfService(matches, ai);
  // Done before the first ball, because it holds everything else up for a moment.
  prepareForecast();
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
    ask,
    summaries,
    alerts,
    whatIf,
    leagues,
    superLeague,
    realCricket,
    news,
    status: async () => ({
      instance: bus.instance,
      realtime: bus.mode,
      viewers: hub.viewers,
      storeMs: matches.storeTime,
      packetResends: await packetResends(),
      ai: { ...ai.status(), commentary: commentary.counts, ask: ask.status(), whatIf: whatIf.counts },
      alerts: alerts.status(),
      leagues: await leagues.status(),
      realCricket: await realCricket.status(),
      news: await news.status(),
      storage: await storageUsed(db),
      time: await matches.clock(),
    }),
  });
  const bus = new Bus(config.REDIS_URL, app.log);
  bus.onEvent((event) => hub.receive(event));
  const viewerReports = setInterval(() => bus.reportViewers(hub.viewersOf(DEMO_MATCH_ID)), 5000);
  const sockets = serveSockets(app.server, hub, (error) => app.log.error(error, 'WebSocket error'));

  await app.listen({ host: config.HOST, port: config.PORT });
  chat.recheckRecent().catch((error) => app.log.error(error, 'Chat messages were not rechecked'));
  const realScores = realCricket.start();
  const newsUpdates = news.start();
  const bowling = startBowling({
    pool,
    service: matches,
    intervalMs: config.BALL_INTERVAL_MS,
    league: { service: superLeague, intervalMs: leagueIntervalMs },
    log: app.log,
  });

  const loads = startLeagueLoads({ pool, db, url: config.LEAGUE_DATA_URL, log: app.log });

  return {
    port: (app.server.address() as AddressInfo).port,
    async close() {
      await Promise.all([bowling.stop(), loads.stop()]);
      clearInterval(viewerReports);
      realScores.close();
      newsUpdates.close();
      commentary.close();
      sockets.close();
      hub.close();
      await app.close();
      bus.close();
      await pool.end();
    },
  };
}
