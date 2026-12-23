import { applyDelivery } from './scoring.js';
import { nextDelivery, type Random } from './simulator.js';
import type { Delivery, MatchState } from './types.js';

/** Other results a fan can give a ball that has been bowled. */
export const WHAT_IFS = ['dot', 'single', 'four', 'six', 'wicket'] as const;
export type WhatIf = (typeof WHAT_IFS)[number];

const RUNS: Record<WhatIf, number> = { dot: 0, single: 1, four: 4, six: 6, wicket: 0 };

/** The same ball with another result. */
export function changed(ball: Delivery, event: WhatIf): Delivery {
  const { innings, over, ball: number, striker, nonStriker, bowler, freeHit } = ball;
  const wicket = event === 'wicket' ? { kind: 'bowled' as const, playerOut: striker, fielder: null } : null;
  return { innings, over, ball: number, striker, nonStriker, bowler, freeHit, batRuns: RUNS[event], extra: null, wicket, detail: null };
}

/** What a fan can change this ball to. Nobody can be bowled on a free hit. */
export function optionsFor(ball: Delivery): WhatIf[] {
  return WHAT_IFS.filter((event) => {
    if (event === 'wicket') return !ball.wicket && !ball.freeHit;
    return ball.wicket !== null || ball.extra !== null || ball.batRuns !== RUNS[event];
  });
}

/** One way the rest of the match could go. Bowls until there is a result. */
export function playOut(state: MatchState, random: Random): MatchState {
  while (!state.result) state = applyDelivery(state, nextDelivery(state, random));
  return state;
}
