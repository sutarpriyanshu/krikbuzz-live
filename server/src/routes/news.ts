import type { FastifyInstance } from 'fastify';
import type { CricketNews } from '../news/service.js';

export function newsRoutes(app: FastifyInstance, { news }: { news: CricketNews }) {
  app.get('/api/news', () => news.overview());
}
