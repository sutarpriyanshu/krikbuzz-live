import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { LeagueService } from '../leagues/service.js';

const params = z.object({ id: z.string().min(1).max(64) });
const detailQuery = z.object({ season: z.string().max(16).optional() });
const searchQuery = z.object({ q: z.string().trim().min(2, 'Type at least 2 letters.').max(60) });

export function leagueRoutes(app: FastifyInstance, { leagues }: { leagues: LeagueService }) {
  const config = { rateLimit: { max: 120, timeWindow: '1 minute' } };
  // Going back to a page within a minute costs no request.
  const brief = (reply: FastifyReply) => reply.header('cache-control', 'public, max-age=60');

  app.get('/api/leagues', { config }, async (_request, reply) => {
    brief(reply);
    return { leagues: await leagues.list() };
  });

  app.get('/api/leagues/:id', { config }, async (request, reply) => {
    const detail = await leagues.detail(params.parse(request.params).id, detailQuery.parse(request.query).season);
    brief(reply);
    return detail;
  });

  app.get('/api/league-matches/:id', { config }, async (request, reply) => {
    const match = await leagues.match(params.parse(request.params).id);
    brief(reply);
    return { match };
  });

  app.get('/api/players/:id', { config }, async (request, reply) => {
    const player = await leagues.player(params.parse(request.params).id);
    brief(reply);
    return { player };
  });

  app.get('/api/search', { config }, async (request, reply) => {
    const results = await leagues.search(searchQuery.parse(request.query).q);
    brief(reply);
    return results;
  });
}
