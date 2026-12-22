import type { FastifyInstance } from 'fastify';
import type { Guards } from '../auth/guards.js';
import { ApiError } from '../errors.js';

export function matchRoutes(app: FastifyInstance, { guards }: { guards: Guards }) {
  app.post('/api/matches/:id/simulate', { preHandler: guards.requireAdmin }, async () => {
    throw new ApiError(501, 'not_implemented', 'The ball simulator arrives in step 2.');
  });
}
