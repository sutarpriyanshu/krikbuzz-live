import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiUnavailable, type Ai } from '../src/ai/gemini.js';
import { applyDelivery, startMatch } from '../src/cricket/scoring.js';
import { nextDelivery } from '../src/cricket/simulator.js';
import { fixtureFor } from '../src/cricket/teams.js';
import type { MatchService } from '../src/match/service.js';
import { WhatIfService } from '../src/whatIf/service.js';
import { seeded } from './random.js';

function momentIn(balls: number) {
  const random = seeded(3);
  let before = startMatch(fixtureFor(1));
  for (let i = 0; i < balls; i++) before = applyDelivery(before, nextDelivery(before, random));
  return { before, ball: nextDelivery(before, random, 'wicket') };
}

function service(answer: (input: any) => string, moment = momentIn(170)) {
  const ask = vi.fn(async ({ input }: { input: unknown; use?: string }) => ({ text: answer(input) }));
  const matches = { momentBefore: vi.fn(async () => moment) } as unknown as MatchService;
  return { whatIf: new WhatIfService(matches, { ask, status: () => ({}) } as unknown as Ai), ask };
}

afterEach(() => vi.restoreAllMocks());

describe('what-if answers', () => {
  it("uses the AI's words when every number is in the facts", async () => {
    const { whatIf } = service(({ effect }) => `${effect}, a real swing.`);
    const answer = await whatIf.ask('demo', 9, 'six');
    expect(answer.writtenBy).toBe('ai');
    expect(answer.instead.chance).toBeGreaterThan(answer.actual.chance);
    expect(answer.explanation).toContain(`${answer.instead.chance - answer.actual.chance} points higher`);
  });

  it('replaces words with an invented number or player', async () => {
    for (const words of ['That adds 77 points.', 'Jasprit Bumrah would have been furious.', '']) {
      const { whatIf } = service(() => words, momentIn(20));
      const answer = await whatIf.ask('demo', 9, 'six');
      expect(answer.writtenBy).toBe('rules');
      expect(answer.explanation).toContain(`${answer.instead.chance}%`);
    }
  });

  it('answers without AI, and tries the AI again next time', async () => {
    const { whatIf, ask } = service(() => {
      throw new AiUnavailable('down');
    });
    expect((await whatIf.ask('demo', 9, 'four')).writtenBy).toBe('rules');
    await whatIf.ask('demo', 9, 'four');
    // Each time, the fast models and then the slower ones.
    expect(ask.mock.calls.map(([{ use }]) => use)).toEqual(['quick', 'bulk', 'quick', 'bulk']);
  });

  it('asks the AI once for fans who ask the same thing', async () => {
    const { whatIf, ask } = service(({ effect }) => effect);
    await Promise.all(Array.from({ length: 20 }, () => whatIf.ask('demo', 9, 'six')));
    await whatIf.ask('demo', 9, 'six');
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('refuses a result the ball already had', async () => {
    await expect(service(() => '').whatIf.ask('demo', 9, 'wicket')).rejects.toMatchObject({ statusCode: 400 });
  });
});
