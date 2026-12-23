import { situationOf } from '@cricket/forecast';
import { applyDelivery, startMatch } from '@cricket/scoring';
import { nextDelivery } from '@cricket/simulator';
import { fixtureFor } from '@cricket/teams';
import { describe, expect, it } from 'vitest';
import { coloursOf } from '../src/app/teams';
import { momentOf } from '../src/components/WhatIf';
import type { Ball, LiveData } from '../src/feed/types';

describe('what if', () => {
  it('goes back to the match just before the ball', () => {
    let state = startMatch(fixtureFor(1));
    const states = [state];
    const balls: Ball[] = [];
    while (!state.result) {
      const delivery = nextDelivery(state, Math.random);
      state = applyDelivery(state, delivery);
      states.push(state);
      balls.push({ ...delivery, seq: 500 + balls.length } as Ball);
    }
    const data = { state, balls, situations: states.slice(1).map(situationOf) } as LiveData;
    for (const i of [0, 60, balls.length - 1]) {
      expect(momentOf(data, balls[i]!)).toEqual({ ball: balls[i], before: states[i] });
    }
  });

  it('has different colours for the two sides of every match', () => {
    for (let loop = 1; loop <= 12; loop++) {
      const { battingFirst, bowlingFirst } = fixtureFor(loop);
      expect(coloursOf(battingFirst.name).main).not.toBe(coloursOf(bowlingFirst.name).main);
      expect(coloursOf(battingFirst.name).main).not.toBe(coloursOf('Nobody').main);
    }
  });
});
