import { describe, expect, it } from 'vitest';
import { applyDelivery, currentInnings, formatOvers, runRate, scoreOf, startMatch } from '../src/cricket/scoring.js';
import { nextDelivery, type Random } from '../src/cricket/simulator.js';
import { fixtureFor } from '../src/cricket/teams.js';
import type { Delivery, MatchState } from '../src/cricket/types.js';
import { recount } from './recount.js';

function seeded(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Plays a plain dot ball, changed as asked. */
function play(state: MatchState, change: Partial<Delivery> = {}): MatchState {
  const base = nextDelivery(state, seeded(1), 'dot');
  return applyDelivery(state, { ...base, ...change });
}

const start = () => startMatch(fixtureFor(0));
const [opener, partner, third] = fixtureFor(0).battingFirst.players as [string, string, string];

describe('scoring', () => {
  it('counts a wide as a run but not a ball', () => {
    const inn = currentInnings(play(start(), { extra: { kind: 'wide', runs: 1 } }));
    expect(inn).toMatchObject({ runs: 1, balls: 0, striker: opener });
    expect(inn.batting[0]).toMatchObject({ runs: 0, balls: 0 });
    expect(inn.bowling[0]).toMatchObject({ runs: 1, balls: 0, wides: 1 });
  });

  it('changes ends when the batters run on a wide', () => {
    expect(currentInnings(play(start(), { extra: { kind: 'wide', runs: 2 } })).striker).toBe(partner);
  });

  it('gives a free hit after a no-ball, kept through a wide', () => {
    let state = play(start(), { batRuns: 4, extra: { kind: 'noBall', runs: 1 } });
    expect(currentInnings(state)).toMatchObject({ runs: 5, balls: 0, freeHit: true });
    expect(currentInnings(state).batting[0]).toMatchObject({ runs: 4, balls: 1, fours: 1 });
    state = play(state, { extra: { kind: 'wide', runs: 1 } });
    expect(currentInnings(state).freeHit).toBe(true);
    expect(currentInnings(play(state)).freeHit).toBe(false);
  });

  it('charges byes to neither batter nor bowler', () => {
    const inn = currentInnings(play(start(), { extra: { kind: 'legBye', runs: 1 } }));
    expect(inn).toMatchObject({ runs: 1, balls: 1, striker: partner });
    expect(inn.batting[0]).toMatchObject({ runs: 0, balls: 1 });
    expect(inn.bowling[0]).toMatchObject({ runs: 0, balls: 1 });
  });

  it('changes ends after an over and records a maiden despite byes', () => {
    let state = play(start(), { extra: { kind: 'bye', runs: 2 } });
    for (let i = 0; i < 5; i++) state = play(state);
    const inn = currentInnings(state);
    expect(inn).toMatchObject({ balls: 6, striker: partner, bowler: null, overRuns: [2] });
    expect(inn.bowling[0]!.maidens).toBe(1);
  });

  it('brings in the next batter and credits the bowler', () => {
    const inn = currentInnings(play(start(), { wicket: { kind: 'bowled', playerOut: opener, fielder: null } }));
    expect(inn).toMatchObject({ wickets: 1, striker: third, nonStriker: partner });
    expect(inn.bowling[0]!.wickets).toBe(1);
  });

  it('does not credit the bowler with a run out', () => {
    const inn = currentInnings(play(start(), { wicket: { kind: 'runOut', playerOut: partner, fielder: null } }));
    expect(inn).toMatchObject({ wickets: 1, striker: opener, nonStriker: third });
    expect(inn.bowling[0]!.wickets).toBe(0);
  });

  it('rejects a delivery that does not follow the last one', () => {
    expect(() => play(start(), { ball: 2 })).toThrow(/does not follow/);
    expect(() => play(start(), { striker: third })).toThrow(/does not follow/);
  });

  it('formats overs and run rate from legal balls', () => {
    expect(formatOvers(27)).toBe('4.3');
    expect(runRate(40, 27)).toBe(8.89);
    expect(runRate(1, 0)).toBe(0);
  });
});

describe('simulated matches', () => {
  it('match an independent recount and obey the rules, over 300 matches', () => {
    const firstInnings: number[] = [];
    const results = new Set<string>();

    for (let seed = 0; seed < 300; seed++) {
      const random = seeded(seed);
      let state = startMatch(fixtureFor(seed));
      const log: Delivery[] = [];
      while (!state.result) {
        const delivery = nextDelivery(state, random);
        state = applyDelivery(state, delivery);
        log.push(delivery);
      }

      for (const inn of state.innings) {
        const deliveries = log.filter((d) => d.innings === inn.number);
        const expected = recount(deliveries);
        expect(scoreOf(inn)).toMatchObject({ runs: expected.runs, wickets: expected.wickets });
        expect(inn.balls).toBe(expected.balls);
        expect(inn.overRuns.reduce((a, b) => a + b, 0)).toBe(inn.runs);
        for (const line of inn.batting) {
          const { runs, balls } = expected.batting[line.name] ?? { runs: 0, balls: 0 };
          expect(line).toMatchObject({ runs, balls });
        }
        for (const line of inn.bowling) {
          expect(line).toMatchObject(expected.bowling[line.name]!);
          expect(line.balls).toBeLessThanOrEqual(24);
        }
        const overBowlers = inn.overRuns.map((_, over) => new Set(deliveries.filter((d) => d.over === over).map((d) => d.bowler)));
        overBowlers.forEach((bowlers, over) => {
          expect(bowlers.size).toBe(1);
          if (over > 0) expect(overBowlers[over - 1]).not.toEqual(bowlers);
        });
        for (const d of deliveries) if (d.freeHit && d.wicket) expect(d.wicket.kind).toBe('runOut');
      }

      const [first, second] = state.innings as [(typeof state.innings)[0], (typeof state.innings)[0]];
      firstInnings.push(first.runs);
      if (second.runs > first.runs) {
        const winning = log.at(-1)!;
        const boundary = winning.batRuns >= 4;
        if (!boundary) expect(second.runs).toBe(second.target);
        expect(state.result).toBe(`${second.battingTeam} won by ${10 - second.wickets} wicket${second.wickets === 9 ? '' : 's'}`);
      } else if (second.runs === first.runs) {
        expect(state.result).toBe('Match tied');
      } else {
        expect(state.result).toContain(`${first.battingTeam} won by ${first.runs - second.runs} run`);
      }
      results.add(second.runs > first.runs ? 'chased' : 'defended');
    }

    const average = firstInnings.reduce((a, b) => a + b, 0) / firstInnings.length;
    expect(average).toBeGreaterThan(140);
    expect(average).toBeLessThan(190);
    expect(results).toEqual(new Set(['chased', 'defended']));
  });
});
