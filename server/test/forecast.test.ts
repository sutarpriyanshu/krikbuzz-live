import { describe, expect, it } from 'vitest';
import { chanceForBattingFirst, percent, projectedTotal, situationOf } from '../src/cricket/forecast.js';
import { applyDelivery, currentInnings, startMatch } from '../src/cricket/scoring.js';
import { nextDelivery, type Random } from '../src/cricket/simulator.js';
import { fixtureFor } from '../src/cricket/teams.js';
import type { MatchState } from '../src/cricket/types.js';
import { changed, optionsFor, playOut } from '../src/cricket/whatIf.js';
import { seeded } from './random.js';

const start = () => startMatch(fixtureFor(0));

function after(count: number, random: Random, state = start()): MatchState {
  for (let i = 0; i < count && !state.result; i++) state = applyDelivery(state, nextDelivery(state, random));
  return state;
}

/** Plays the match out many times and counts, which is slow but shares no code with the forecast. */
function byPlaying(state: MatchState, times: number, random: Random) {
  let won = 0;
  let total = 0;
  for (let i = 0; i < times; i++) {
    const end = playOut(state, random);
    won += situationOf(end).settled!;
    total += end.innings[0]!.runs;
  }
  return { chance: won / times, total: total / times };
}

describe('win chance', () => {
  it('agrees with playing the rest of the match many times', { timeout: 60_000 }, () => {
    const random = seeded(7);
    for (const balls of [0, 100, 150, 200]) {
      const state = after(balls, seeded(balls + 3));
      const times = 700;
      const played = byPlaying(state, times, random);
      // Four standard errors, so a correct forecast fails about once in 16,000.
      const chance = chanceForBattingFirst(situationOf(state));
      const margin = 4 * Math.sqrt(Math.max(0.01, chance * (1 - chance)) / times);
      expect(Math.abs(chance - played.chance), `after ${balls} balls: ${chance} and ${played.chance}`).toBeLessThan(margin);
      const total = projectedTotal(situationOf(state));
      if (total !== null) expect(Math.abs(total - played.total)).toBeLessThan(5);
    }
  });

  it('is certain only once the match is over', () => {
    const state = playOut(start(), seeded(5));
    expect([0, 0.5, 1]).toContain(chanceForBattingFirst(situationOf(state)));
    expect(percent(0.0001)).toBe(1);
    expect(percent(0.9999)).toBe(99);
    expect(percent(1)).toBe(100);
  });

  it('stays between 0 and 1 at every ball, free hits and huge scores included', () => {
    const random = seeded(11);
    for (let match = 0; match < 12; match++) {
      let state = start();
      while (!state.result) {
        const force = match === 0 && currentInnings(state).number === 1 ? 'six' : match === 1 ? 'noBall' : undefined;
        state = applyDelivery(state, nextDelivery(state, random, force && random() < 0.9 ? force : undefined));
        const chance = chanceForBattingFirst(situationOf(state));
        expect(chance >= 0 && chance <= 1).toBe(true);
      }
    }
  });
});

describe('what if', () => {
  it('helps the batting side with a six and hurts it with a wicket', () => {
    const before = after(150, seeded(2));
    const ball = nextDelivery(before, seeded(4), 'dot');
    const chasing = (event: Parameters<typeof changed>[1]) => 1 - chanceForBattingFirst(situationOf(applyDelivery(before, changed(ball, event))));
    expect(currentInnings(before).number).toBe(2);
    expect(chasing('six')).toBeGreaterThan(chasing('dot'));
    expect(chasing('wicket')).toBeLessThan(chasing('dot'));
  });

  it('offers only results the ball did not have', () => {
    const state = start();
    expect(optionsFor(nextDelivery(state, seeded(1), 'four'))).toEqual(['dot', 'single', 'six', 'wicket']);
    expect(optionsFor(nextDelivery(state, seeded(1), 'wicket'))).toEqual(['dot', 'single', 'four', 'six']);
    expect(optionsFor(nextDelivery(state, seeded(1), 'wide'))).toHaveLength(5);
    expect(optionsFor({ ...nextDelivery(state, seeded(1), 'dot'), freeHit: true })).toEqual(['single', 'four', 'six']);
  });
});
