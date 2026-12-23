import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { LeagueService } from '../leagues/service.js';

const params = z.object({ id: z.string().min(1).max(64) });
const text = z.string().max(120).optional();
const detailQuery = z.object({ series: text, season: text, team: text, format: text });
const seriesQuery = z.object({ team: text, year: text, women: z.literal('1').optional() });
const teamQuery = z.object({ contest: text, year: text, women: z.literal('1').optional() });
const searchQuery = z.object({ q: z.string().trim().min(2, 'Type at least 2 letters.').max(60) });

export function leagueRoutes(app: FastifyInstance, { leagues }: { leagues: LeagueService }) {
  const config = { rateLimit: { max: 120, timeWindow: '1 minute' } };
  // Going back to a page within a minute costs no request.
  const brief = (reply: FastifyReply) => reply.header('cache-control', 'public, max-age=60');

  app.get('/api/leagues', { config }, async (_request, reply) => {
    brief(reply);
    const [list, { series }] = await Promise.all([leagues.list(), leagues.seriesList()]);
    return { leagues: list, series: series.slice(0, 8) };
  });

  app.get('/api/leagues/:id', { config }, async (request, reply) => {
    const detail = await leagues.detail(params.parse(request.params).id, detailQuery.parse(request.query));
    brief(reply);
    return detail;
  });

  app.get('/api/series', { config }, async (request, reply) => {
    const { women, ...query } = seriesQuery.parse(request.query);
    const list = await leagues.seriesList({ ...query, women: women === '1' });
    brief(reply);
    return list;
  });

  app.get('/api/teams', { config }, async (_request, reply) => {
    const groups = await leagues.teamList();
    brief(reply);
    return { groups };
  });

  app.get('/api/teams/:id', { config }, async (request, reply) => {
    const { women, ...query } = teamQuery.parse(request.query);
    const team = await leagues.team(params.parse(request.params).id, { ...query, women: women === '1' });
    brief(reply);
    return { team };
  });

  app.get('/api/rankings', { config }, async (_request, reply) => {
    const rankings = await leagues.rankings();
    brief(reply);
    return rankings;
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
