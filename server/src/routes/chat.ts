import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Guards } from '../auth/guards.js';
import { MAX_MESSAGE_LENGTH, type ChatService } from '../chat/service.js';
import { matchParams } from './matches.js';

const chatBody = z.object({ text: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) });
const historyQuery = z.object({ before: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional() });

export function chatRoutes(app: FastifyInstance, { guards, chat }: { guards: Guards; chat: ChatService }) {
  app.post('/api/matches/:id/chat', { preHandler: guards.requireUser }, async (request, reply) => {
    const { id } = matchParams.parse(request.params);
    const message = await chat.send(id, request.user!, chatBody.parse(request.body).text);
    return reply.code(201).send({ message });
  });

  app.get('/api/matches/:id/chat', async (request) => ({
    messages: await chat.history(matchParams.parse(request.params).id, historyQuery.parse(request.query).before),
  }));
}
