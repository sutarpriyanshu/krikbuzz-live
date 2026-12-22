import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AskService } from '../ask/service.js';
import type { SummaryService } from '../commentary/summary.js';
import type { MatchService } from '../match/service.js';
import { matchParams } from './matches.js';

const askBody = z.object({ question: z.string().trim().min(2).max(300) });

export function askRoutes(
  app: FastifyInstance,
  { ask, matches, summaries }: { ask: AskService; matches: MatchService; summaries: SummaryService },
) {
  // Open to visitors. The limit protects the free AI quota.
  const limit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  app.post('/api/matches/:id/ask', limit, async (request) =>
    ask.ask(matchParams.parse(request.params).id, askBody.parse(request.body).question),
  );

  app.get('/api/matches/:id/summary', async (request) => {
    const { id } = matchParams.parse(request.params);
    await matches.requireMatch(id);
    return { summary: await summaries.latest(id) };
  });
}
