import { describe, expect, it } from 'vitest';
import { readRoute } from '../src/app/route';
import { HOMES, worldOf } from '../src/app/world';

describe('simulation and real cricket', () => {
  it.each(['', '#/', '#/live/sl-1-2', '#/centre/demo', '#/super-league', '#/grounds', '#/ground/eden'])('keeps %s with the simulation', (hash) => {
    expect(worldOf(readRoute(hash))).toBe('simulation');
  });

  it.each(['#/leagues', '#/leagues/ipl', '#/series', '#/series/Ashes', '#/teams', '#/team/India', '#/rankings', '#/news', '#/real/1', '#/match/1', '#/player/1'])(
    'keeps %s with real cricket',
    (hash) => {
      expect(worldOf(readRoute(hash))).toBe('real');
    },
  );

  it('leads each side of the switch to its own side', () => {
    expect(worldOf(readRoute(HOMES.simulation))).toBe('simulation');
    expect(worldOf(readRoute(HOMES.real))).toBe('real');
  });
});
