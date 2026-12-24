import { applyDelivery, startMatch } from '@cricket/scoring';
import { nextDelivery } from '@cricket/simulator';
import { fixtureFor } from '@cricket/teams';
import type { Delivery } from '@cricket/types';
import { describe, expect, it } from 'vitest';
import { nextStep } from '../src/centre/reveal';
import { ballAt, BOUNDARY, fieldFor, planFor } from '../src/centre/scene/choreography';
import { clearance } from '../src/centre/scene/outside';
import type { LiveData } from '../src/feed/types';

/** Every ball of some whole matches. */
function deliveries(matches: number): Delivery[] {
  const all: Delivery[] = [];
  for (let loop = 1; loop <= matches; loop++) {
    let state = startMatch(fixtureFor(loop));
    while (!state.result) {
      const delivery = nextDelivery(state, Math.random);
      state = applyDelivery(state, delivery);
      all.push(delivery);
    }
  }
  return all;
}

describe('a ball in the 3D stadium', () => {
  const played = deliveries(12).map((ball, seq) => ({ ball, seq, plan: planFor(ball, seq, fieldFor(ball.over)) }));

  it('fits between two balls, and shows its outcome before it ends', () => {
    for (const { plan } of played) {
      expect(plan.release).toBeLessThan(plan.contact);
      expect(plan.reveal).toBeGreaterThan(plan.contact - 0.01);
      expect(plan.reveal).toBeLessThanOrEqual(plan.end);
      expect(plan.end).toBeLessThan(3.3);
    }
  });

  it('never jumps or sinks into the ground', () => {
    for (const { plan } of played) {
      let before = ballAt(plan, plan.release);
      for (let time = plan.release; time <= plan.end; time += 1 / 60) {
        const at = ballAt(plan, time);
        expect(at.y).toBeGreaterThanOrEqual(0);
        expect(Math.hypot(at.x - before.x, at.y - before.y, at.z - before.z)).toBeLessThan(4);
        before = at;
      }
    }
  });

  it('goes over the rope for six, to the rope for four, and stays inside for anything else', () => {
    const farthest = (plan: (typeof played)[number]['plan']) => {
      const { x, z } = ballAt(plan, plan.moves[2]?.end ?? plan.end);
      return Math.hypot(x, z);
    };
    for (const { ball, plan } of played) {
      if (ball.batRuns === 6) {
        expect(farthest(plan)).toBeGreaterThan(BOUNDARY + 4);
        expect(plan.distance).toBeGreaterThan(50);
      } else {
        expect(plan.distance).toBeNull();
        if (ball.batRuns === 4) expect(Math.abs(farthest(plan) - BOUNDARY)).toBeLessThan(3);
        else expect(farthest(plan)).toBeLessThan(BOUNDARY);
      }
    }
  });

  it('looks the same to every fan', () => {
    for (const { ball, seq, plan } of played.slice(0, 100)) expect(planFor(ball, seq, fieldFor(ball.over))).toEqual(plan);
  });
});

it('keeps the camera above the stands and the roof on its way out', () => {
  expect(clearance(20)).toBeLessThan(2);
  // The upper stand reaches 34 m at 122 m from the middle, and the roof 47 m.
  for (let radius = 101; radius <= 140; radius++) expect(clearance(radius)).toBeGreaterThan(35);
  for (let radius = 0; radius <= 270; radius++) expect(Math.abs(clearance(radius + 1) - clearance(radius))).toBeLessThan(6);
});

describe('what the fan sees next', () => {
  const at = (lastSeq: number) => ({ lastSeq, balls: [{}] }) as LiveData;

  it('plays the ball that follows', () => expect(nextStep(at(7), at(8), true)).toBe('play'));
  it('goes straight to the score after missing balls', () => expect(nextStep(at(7), at(10), true)).toBe('show'));
  it('goes straight to the score at the start', () => expect(nextStep(null, at(8), true)).toBe('show'));
  it('goes straight to the score while hidden or in a replay', () => expect(nextStep(at(7), at(8), false)).toBe('show'));
});
