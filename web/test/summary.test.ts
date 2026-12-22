import { nextOver, type Bucket } from '@cricket/predictions';
import { applyDelivery, startMatch } from '@cricket/scoring';
import { nextDelivery, type ForcedEvent } from '@cricket/simulator';
import { fixtureFor } from '@cricket/teams';
import { expect, it } from 'vitest';
import { summarise } from '../src/predictions/summary';

const play = (state: ReturnType<typeof startMatch>, ...events: ForcedEvent[]) =>
  events.reduce((s, event) => applyDelivery(s, nextDelivery(s, Math.random, event)), state);
const pick = (over: number, bucket: Bucket, innings: 1 | 2 = 1) => ({ loop: 1, innings, over, bucket });
const start = startMatch(fixtureFor(1));

it('says nothing until a predicted over starts', () => {
  expect(summarise(start, [pick(0, '0-5')])).toEqual({ points: 0, news: null, inProgress: false });
});

it('follows an over, then gives the points', () => {
  const during = play(start, 'four', 'single');
  expect(summarise(during, [pick(0, '6-10')])).toEqual({ points: 0, news: 'Over 1 is on 5 runs. You said 6 to 10.', inProgress: true });
  const after = play(during, 'dot', 'dot', 'dot', 'dot');
  expect(summarise(after, [pick(0, '6-10')])).toEqual({
    points: 3,
    news: 'Over 1 went for 5 runs. You said 6 to 10: +3 points.',
    inProgress: false,
  });
  expect(summarise(after, [pick(0, '11+'), pick(1, '0-5')])).toEqual({
    points: 0,
    news: 'Over 1 went for 5 runs. You said 11 or more: no points.',
    inProgress: false,
  });
});

it('explains when an innings ends before the predicted over', () => {
  let state = start;
  while (state.innings.length === 1) state = play(state, 'wicket');
  expect(nextOver(state)).toEqual({ innings: 2, over: 0 });
  expect(summarise(state, [pick(15, '0-5')]).news).toBe("Over 16 was never bowled, so your prediction doesn't count.");
});
