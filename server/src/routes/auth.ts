import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Guards } from '../auth/guards.js';
import { login, signup, toPublicUser } from '../auth/service.js';
import type { Tokens } from '../auth/tokens.js';
import type { Db } from '../db/client.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const signupBody = z.object({
  email,
  password: z.string().min(6).max(200),
  name: z.string().trim().min(1).max(60),
});
const loginBody = z.object({ email, password: z.string().min(1).max(200) });

export function authRoutes(app: FastifyInstance, { db, tokens, guards }: { db: Db; tokens: Tokens; guards: Guards }) {
  // Hashing is deliberately slow, so these limits also protect the CPU.
  const limit = (max: number) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } });

  app.post('/api/auth/signup', limit(100), async (request, reply) => {
    const user = await signup(db, signupBody.parse(request.body));
    return reply.code(201).send({ token: await tokens.sign(user.id), user: toPublicUser(user) });
  });

  app.post('/api/auth/login', limit(100), async (request) => {
    const user = await login(db, loginBody.parse(request.body));
    return { token: await tokens.sign(user.id), user: toPublicUser(user) };
  });

  app.get('/api/auth/me', { preHandler: guards.requireUser }, async (request) => ({
    user: toPublicUser(request.user!),
  }));
}
