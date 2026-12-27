import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import compress from '@fastify/compress';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError } from 'fastify';
import { ZodError } from 'zod';
import type { AlertService } from './alerts/service.js';
import type { AskService } from './ask/service.js';
import { createGuards } from './auth/guards.js';
import { createTokens } from './auth/tokens.js';
import type { ChatService } from './chat/service.js';
import type { SummaryService } from './commentary/summary.js';
import type { Config } from './config.js';
import type { Db } from './db/client.js';
import { ApiError } from './errors.js';
import type { LeagueService } from './leagues/service.js';
import type { MatchService } from './match/service.js';
import type { PredictionService } from './predictions/service.js';
import { adminRoutes } from './routes/admin.js';
import { alertRoutes } from './routes/alerts.js';
import { askRoutes } from './routes/ask.js';
import { authRoutes } from './routes/auth.js';
import { chatRoutes } from './routes/chat.js';
import { leagueRoutes } from './routes/leagues.js';
import { matchRoutes } from './routes/matches.js';
import { predictionRoutes } from './routes/predictions.js';
import { newsRoutes } from './routes/news.js';
import { realCricketRoutes } from './routes/realCricket.js';
import { superLeagueRoutes } from './routes/superLeague.js';
import { whatIfRoutes } from './routes/whatIf.js';
import type { CricketNews } from './news/service.js';
import type { RealCricket } from './realCricket/service.js';
import type { SuperLeague } from './superLeague/service.js';
import type { WhatIfService } from './whatIf/service.js';

const WEB_ROOT = fileURLToPath(new URL('../../web/dist', import.meta.url));

interface AppOptions {
  config: Config;
  db: Db;
  matches: MatchService;
  predictions: PredictionService;
  chat: ChatService;
  ask: AskService;
  summaries: SummaryService;
  alerts: AlertService;
  whatIf: WhatIfService;
  leagues: LeagueService;
  superLeague: SuperLeague;
  realCricket: RealCricket;
  news: CricketNews;
  /** Describes this server, for load tests and for showing two servers working together. */
  status: () => Promise<object>;
}

export async function buildApp({ config, db, matches, predictions, chat, ask, summaries, alerts, whatIf, leagues, superLeague, realCricket, news, status }: AppOptions) {
  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: 'info' },
    bodyLimit: 16 * 1024,
  });

  // Accept an empty body sent with a JSON content type, which some clients do for a bare POST.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    if (body === '') return done(null, undefined);
    return app.getDefaultJsonParser('error', 'error')(request, body as string, done);
  });

  app.setErrorHandler((error: FastifyError | ApiError | ZodError, request, reply) => {
    if (error instanceof ApiError) {
      return reply.code(error.statusCode).send({ error: { code: error.code, message: error.message } });
    }
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      const field = issue?.path.join('.') || 'body';
      return reply.code(400).send({ error: { code: 'invalid_input', message: `${field}: ${issue?.message}` } });
    }
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error(error);
      return reply.code(500).send({ error: { code: 'internal', message: 'Something went wrong. Try again.' } });
    }
    const code = status === 429 ? 'rate_limited' : 'bad_request';
    return reply.code(status).send({ error: { code, message: error.message } });
  });

  await app.register(helmet, {
    contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'https://upload.wikimedia.org'] } },
  });
  await app.register(compress);
  await app.register(rateLimit, {
    global: false,
    // Behind a proxy every request shares one address, so read the header that the proxy overwrites.
    keyGenerator(request) {
      const forwarded = config.CLIENT_IP_HEADER && request.headers[config.CLIENT_IP_HEADER];
      return typeof forwarded === 'string' ? forwarded : request.ip;
    },
  });
  app.decorateRequest('user', null);

  const tokens = createTokens(config.JWT_SECRET);
  const guards = createGuards(db, tokens);

  app.get('/api/health', async () => ({ status: 'ok' }));
  app.get('/api/status', async () => status());
  authRoutes(app, { db, tokens, guards });
  matchRoutes(app, { guards, matches });
  predictionRoutes(app, { guards, predictions });
  chatRoutes(app, { guards, chat });
  adminRoutes(app, { db, guards });
  alertRoutes(app, { alerts });
  askRoutes(app, { ask, matches, summaries });
  whatIfRoutes(app, { whatIf });
  leagueRoutes(app, { leagues });
  superLeagueRoutes(app, { superLeague });
  realCricketRoutes(app, { realCricket });
  newsRoutes(app, { news });

  const hasWeb = existsSync(WEB_ROOT);
  if (hasWeb) {
    await app.register(fastifyStatic, {
      root: WEB_ROOT,
      cacheControl: false,
      setHeaders(reply, path) {
        // Files in assets/ have a content hash in their name, so they never change.
        reply.header('cache-control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const isPage = request.method === 'GET' && !request.url.startsWith('/api') && !request.url.startsWith('/ws');
    if (hasWeb && isPage) return reply.sendFile('index.html');
    return reply.code(404).send({ error: { code: 'not_found', message: 'Not found.' } });
  });

  return app;
}
