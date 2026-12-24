import type { FastifyInstance } from 'fastify';
import type { RealCricket } from '../realCricket/service.js';
import { matchParams } from './matches.js';

export function realCricketRoutes(app: FastifyInstance, { realCricket }: { realCricket: RealCricket }) {
  app.get('/api/real-matches', () => realCricket.overview());
  app.get('/api/real-matches/:id', (request) => realCricket.detail(matchParams.parse(request.params).id));
}
