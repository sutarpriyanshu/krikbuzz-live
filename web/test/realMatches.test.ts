import type { Fixture, LeagueSummary, SeriesSummary } from '@leagues/types';
import { expect, it } from 'vitest';
import { realMatches } from '../src/leagues/RealMatches';

const fixture = (id: string, startsAt: string, phase: Fixture['phase'] = 'upcoming') => ({ id, startsAt, phase, hasTime: true, series: null }) as Fixture;
const series = (name: string, live: Fixture[], next: Fixture | null) => ({ name, live, next }) as SeriesSummary;
const league = (name: string, section: LeagueSummary['section'], live: Fixture[], next: Fixture | null) => ({ name, section, live, next }) as LeagueSummary;

it('lists what is on, then the next match of each contest, and counts no match twice', () => {
  const test = fixture('test 1', '2026-12-26T00:00:00Z', 'live');
  const { live, next } = realMatches({
    series: [series('A tour of B', [test], fixture('test 2', '2027-01-03T00:00:00Z'))],
    leagues: [league("Men's Tests", 'formats', [test], fixture('test 2', '2027-01-03T00:00:00Z')), league('Big Bash', 'leagues', [], fixture('bbl 9', '2026-12-26T08:00:00Z')), league('IPL', 'leagues', [], null), league('Vijay Hazare', 'domestic', [], { ...fixture('vht 3', '2026-12-25T00:00:00Z'), hasTime: false })],
  });
  expect(live).toEqual([{ fixture: test, contest: 'A tour of B' }]);
  expect(next.map(({ id, series }) => [id, series])).toEqual([['bbl 9', 'Big Bash'], ['test 2', 'A tour of B']]);
});
