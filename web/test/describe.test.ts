import type { Delivery } from '@cricket/types';
import { expect, it } from 'vitest';
import { codeOf, outcomeOf, toneOf } from '../src/feed/describe';

const ball = (change: Partial<Delivery>): Delivery => ({
  innings: 1, over: 0, ball: 1, striker: 'A One', nonStriker: 'B Two', bowler: 'C Three',
  batRuns: 0, extra: null, wicket: null, freeHit: false, detail: null, ...change,
});

it.each([
  [ball({}), '•', 'no run', 'dot'],
  [ball({ batRuns: 1 }), '1', '1 run', 'runs'],
  [ball({ batRuns: 4 }), '4', 'four', 'four'],
  [ball({ batRuns: 6 }), '6', 'six', 'six'],
  [ball({ extra: { kind: 'wide', runs: 1 } }), 'wd', 'wide', 'extra'],
  [ball({ extra: { kind: 'wide', runs: 2 } }), '2wd', '2 wides', 'extra'],
  [ball({ extra: { kind: 'noBall', runs: 1 } }), 'nb', 'no-ball', 'extra'],
  [ball({ batRuns: 4, extra: { kind: 'noBall', runs: 1 } }), '4nb', 'no-ball, four', 'four'],
  [ball({ extra: { kind: 'legBye', runs: 1 } }), '1lb', '1 leg bye', 'extra'],
  [ball({ wicket: { kind: 'caught', playerOut: 'A One', fielder: 'D Four' } }), 'W', 'A One is out, caught by D Four', 'wicket'],
])('describes %#', (delivery, code, outcome, tone) => {
  expect([codeOf(delivery), outcomeOf(delivery), toneOf(delivery)]).toEqual([code, outcome, tone]);
});
