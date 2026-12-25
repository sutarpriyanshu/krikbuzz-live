import { existsSync } from 'node:fs';
import { applyDelivery, startMatch } from '@cricket/scoring';
import { nextDelivery } from '@cricket/simulator';
import { fixtureFor } from '@cricket/teams';
import { describe, expect, it } from 'vitest';
import { callOf } from '../src/centre/commentary';
import lines from '../src/centre/voice/lines.json';
import type { Ball } from '../src/feed/types';

/** Every ball of some whole matches, with what the commentators make of it. */
function calls(matches: number) {
  const all = [];
  let seq = 0;
  for (let loop = 1; loop <= matches; loop++) {
    let state = startMatch(fixtureFor(loop));
    const balls: Ball[] = [];
    while (!state.result) {
      const ball = { ...nextDelivery(state, Math.random), seq: seq++ } as Ball;
      balls.push(ball);
      state = applyDelivery(state, ball);
      all.push({ ball, state, call: callOf(balls, { state }) });
    }
  }
  return all;
}

describe('the TV commentary', () => {
  const all = calls(12);

  it('reacts to every boundary and wicket', () => {
    for (const { ball, call } of all) if (ball.wicket || ball.batRuns >= 4) expect(call).not.toBeNull();
  });

  it('lets most balls pass', () => {
    const share = all.filter(({ call }) => call).length / all.length;
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.35);
    for (const { ball, state, call } of all) {
      const isQuiet = !ball.wicket && ball.batRuns < 4 && !ball.extra && !state.result && !state.innings[ball.innings - 1]!.closed;
      if (isQuiet && call) expect(['lastOver', 'fifty', 'hundred']).toContain(call.topic);
    }
  });

  it('calls the end by who won', () => {
    const ends = all.filter(({ state }) => state.result);
    expect(ends).toHaveLength(12);
    for (const { state, call } of ends) {
      const [first, second] = state.innings;
      expect(call!.topic).toBe(second!.runs > first!.runs ? 'chased' : second!.runs === first!.runs ? 'tie' : 'defended');
    }
  });

  it('notices two and three wickets in a row by one bowler', () => {
    const state = startMatch(fixtureFor(1));
    const ball = (bowler: string, isOut: boolean) => ({ innings: 1, bowler, striker: 'x', batRuns: 0, wicket: isOut ? { kind: 'bowled' } : null }) as Ball;
    const topic = (...balls: Ball[]) => callOf(balls, { state })?.topic;
    expect(topic(ball('a', false), ball('a', true))).toBe('bowled');
    expect(topic(ball('a', false), ball('a', true), ball('b', false), ball('a', true))).toBe('twoInTwo');
    expect(topic(ball('a', true), ball('a', true), ball('b', false), ball('a', true))).toBe('hatTrick');
    expect(topic(ball('a', true), ball('b', true))).toBe('bowled');
  });

  it('has a recording of every line', () => {
    for (const [topic, texts] of Object.entries(lines)) texts.forEach((_, i) => expect(existsSync(new URL(`../src/centre/voice/${topic}-${i}.mp3`, import.meta.url)), `${topic}-${i}`).toBe(true));
  });
});
