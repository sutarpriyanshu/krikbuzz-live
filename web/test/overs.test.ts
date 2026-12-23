import { applyDelivery, startMatch } from '@cricket/scoring';
import { nextDelivery } from '@cricket/simulator';
import { fixtureFor } from '@cricket/teams';
import { expect, it } from 'vitest';
import { oversOfInnings, phasesOf } from '../src/feed/overs';
import type { Ball } from '../src/feed/types';

it('gives the charts the same totals as the scorecard', () => {
  let state = startMatch(fixtureFor(1));
  const balls: Ball[] = [];
  while (!state.result) {
    const delivery = nextDelivery(state, Math.random);
    const before = state.innings[delivery.innings - 1]!.runs;
    state = applyDelivery(state, delivery);
    const { runs, wickets } = state.innings[delivery.innings - 1]!;
    balls.push({ ...delivery, runs: runs - before, score: { runs, wickets } } as Ball);
  }
  for (const inn of state.innings) {
    const overs = oversOfInnings(balls, inn.number);
    const phases = phasesOf(overs);
    const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
    expect(overs.at(-1)).toMatchObject({ total: inn.runs, down: inn.wickets });
    expect(sum(overs.map(({ runs }) => runs))).toBe(inn.runs);
    expect(sum(phases.map(({ runs }) => runs))).toBe(inn.runs);
    expect(sum(phases.map(({ wickets }) => wickets))).toBe(inn.wickets);
    expect(sum(phases.map(({ legal }) => legal))).toBe(inn.balls);
  }
});
