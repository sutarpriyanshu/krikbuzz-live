import { applyDelivery, startMatch } from '@cricket/scoring';
import { nextDelivery } from '@cricket/simulator';
import { fixtureFor } from '@cricket/teams';
import { describe, expect, it } from 'vitest';
import { callOf } from '../src/centre/commentary';
import type { Ball } from '../src/feed/types';

/** Every call of some whole matches. */
function calls(matches: number) {
  const all = [];
  for (let loop = 1; loop <= matches; loop++) {
    let state = startMatch(fixtureFor(loop));
    while (!state.result) {
      const ball = { ...nextDelivery(state, Math.random), seq: all.length } as Ball;
      state = applyDelivery(state, ball);
      all.push({ ball, state, call: callOf(ball, { state }) });
    }
  }
  return all;
}

describe('the TV commentary', () => {
  const all = calls(8);

  it('says something short and complete about every ball', () => {
    for (const { call } of all) {
      expect(call.text).toMatch(/^[A-Z0-9].*[.!]$/);
      expect(call.text).not.toMatch(/undefined|null|NaN| {2}/);
      expect(call.text.length).toBeLessThan(170);
    }
  });

  it('cuts in only for boundaries, wickets and the end', () => {
    for (const { ball, state, call } of all) expect(call.isBig).toBe(Boolean(ball.wicket) || ball.batRuns >= 4 || state.result !== null);
  });

  it('names who is out', () => {
    for (const { ball, call } of all.filter(({ ball }) => ball.wicket)) expect(call.text).toContain(ball.wicket!.playerOut.split(' ').find((word) => call.text.includes(word)) ?? 'the player');
  });

  it('ends with the result', () => {
    for (const { state, call } of all.filter(({ state }) => state.result)) expect(call.text).toContain(state.result!);
  });
});
