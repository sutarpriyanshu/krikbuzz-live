import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { WHAT_IFS } from '../cricket/whatIf.js';
import type { WhatIfService } from '../whatIf/service.js';
import { matchParams } from './matches.js';

const body = z.object({ seq: z.number().int().min(1).max(2_147_483_647), event: z.enum(WHAT_IFS) });

export function whatIfRoutes(app: FastifyInstance, { whatIf }: { whatIf: WhatIfService }) {
  // Open to visitors. The limit protects the free AI quota.
  app.post('/api/matches/:id/what-if', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request) => {
    const { seq, event } = body.parse(request.body);
    return whatIf.ask(matchParams.parse(request.params).id, seq, event);
  });
}
