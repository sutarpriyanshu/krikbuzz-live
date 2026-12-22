import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Guards } from '../auth/guards.js';
import { FORCED_EVENTS } from '../cricket/simulator.js';
import { toMatchDetail, toMatchSummary, type MatchService } from '../match/service.js';

export const matchParams = z.object({ id: z.string().min(1).max(64) });
const ballsQuery = z.object({ since: z.coerce.number().int().min(0).max(2_147_483_647).optional() });
const simulateBody = z.object({ event: z.enum(FORCED_EVENTS).optional() }).nullish();

export function matchRoutes(app: FastifyInstance, { guards, matches }: { guards: Guards; matches: MatchService }) {
  app.get('/api/matches', async () => ({ matches: (await matches.list()).map(toMatchSummary) }));

  app.get('/api/matches/:id', async (request) => ({
    match: toMatchDetail(await matches.get(matchParams.parse(request.params).id)),
  }));

  app.get('/api/matches/:id/balls', async (request) =>
    matches.ballsSince(matchParams.parse(request.params).id, ballsQuery.parse(request.query).since),
  );

  app.post('/api/matches/:id/simulate', { preHandler: guards.requireAdmin }, async (request) => ({
    ball: await matches.bowl(matchParams.parse(request.params).id, simulateBody.parse(request.body)?.event),
  }));
}
