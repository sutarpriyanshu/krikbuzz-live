import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Guards } from '../auth/guards.js';
import { BUCKETS } from '../cricket/predictions.js';
import { OVERS } from '../cricket/types.js';
import type { PredictionService } from '../predictions/service.js';
import { matchParams } from './matches.js';

const predictionBody = z.object({
  innings: z.union([z.literal(1), z.literal(2)]),
  over: z.number().int().min(0).max(OVERS - 1),
  bucket: z.enum(BUCKETS),
  loop: z.number().int().min(1).optional(),
});
const leaderboardQuery = z.object({ scope: z.enum(['match', 'all']).default('all') });

export function predictionRoutes(
  app: FastifyInstance,
  { guards, predictions }: { guards: Guards; predictions: PredictionService },
) {
  app.post('/api/matches/:id/predictions', { preHandler: guards.requireUser }, async (request, reply) => {
    const { id } = matchParams.parse(request.params);
    const prediction = await predictions.predict(id, request.user!.id, predictionBody.parse(request.body));
    return reply.code(201).send({ prediction });
  });

  app.get('/api/matches/:id/predictions', { preHandler: guards.requireUser }, async (request) => ({
    predictions: await predictions.mine(matchParams.parse(request.params).id, request.user!.id),
  }));

  app.get('/api/matches/:id/leaderboard', { preHandler: guards.identify }, async (request) => {
    const { scope } = leaderboardQuery.parse(request.query);
    return predictions.leaderboard(matchParams.parse(request.params).id, scope, request.user?.id);
  });
}
