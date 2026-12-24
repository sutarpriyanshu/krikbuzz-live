import type { FastifyInstance } from 'fastify';
import type { SuperLeague } from '../superLeague/service.js';

export function superLeagueRoutes(app: FastifyInstance, { superLeague }: { superLeague: SuperLeague }) {
  app.get('/api/super-league', () => superLeague.read());
}
