import type { FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import type { User } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { findUser } from './service.js';
import type { Tokens } from './tokens.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

export function createGuards(db: Db, tokens: Tokens) {
  /** Sets `request.user` if the request carries a valid token. */
  async function identify(request: FastifyRequest) {
    const token = /^Bearer (.+)$/i.exec(request.headers.authorization ?? '')?.[1];
    const userId = token ? await tokens.verify(token) : null;
    // The role is read from the database each time, never trusted from the token.
    request.user = (userId && (await findUser(db, userId))) || null;
  }

  async function requireUser(request: FastifyRequest) {
    await identify(request);
    if (!request.user) throw new ApiError(401, 'unauthorized', 'Log in to continue.');
  }

  async function requireAdmin(request: FastifyRequest) {
    await requireUser(request);
    if (request.user?.role !== 'admin') throw new ApiError(403, 'forbidden', 'Only an admin can do this.');
  }

  return { identify, requireUser, requireAdmin };
}

export type Guards = ReturnType<typeof createGuards>;
