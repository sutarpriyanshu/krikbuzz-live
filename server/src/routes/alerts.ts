import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isPushService, type AlertService } from '../alerts/service.js';
import { matchParams } from './matches.js';

const endpoint = z.string().max(1000).refine(isPushService, 'is not a known push service');
const base64url = (bytes: number) => z.string().regex(/^[\w-]+=*$/).refine((key) => Buffer.from(key, 'base64url').length === bytes, 'is not valid');
const subscribeBody = z.object({ endpoint, keys: z.object({ p256dh: base64url(65), auth: base64url(16) }) });
const unsubscribeBody = z.object({ endpoint });

export function alertRoutes(app: FastifyInstance, { alerts }: { alerts: AlertService }) {
  app.get('/api/alerts/key', async () => ({ publicKey: await alerts.publicKey() }));

  // Open to visitors. Each request makes the server call a push service, so there is a limit.
  const limit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  app.post('/api/matches/:id/alerts', limit, async (request, reply) => {
    const { id } = matchParams.parse(request.params);
    return reply.code(201).send(await alerts.subscribe(id, subscribeBody.parse(request.body)));
  });

  app.post('/api/matches/:id/alerts/off', limit, async (request) => {
    const { id } = matchParams.parse(request.params);
    await alerts.unsubscribe(id, unsubscribeBody.parse(request.body).endpoint);
    return { off: true };
  });
}
