import type { CardInnings, Figures, Fixture } from '@leagues/types';
import { describe, expect, it } from 'vitest';
import { leagueLink, rankingsLink, readRoute, seriesLink, teamLink, teamsLink } from '../src/app/route';
import { codeOfTeam, coloursOf, KITS } from '../src/app/teams';
import { battingAverage, best, dayOf, economy, fixtureDay, fixtureTime, highest, lengthOf, oversOf, strikeRate, totalOf } from '../src/leagues/format';

describe('addresses', () => {
  it('reads what the links write', () => {
    expect(readRoute(leagueLink('bbl', { season: '2026/27', team: "Durban's Super Giants" }))).toEqual({
      page: 'league',
      id: 'bbl',
      series: null,
      season: '2026/27',
      team: "Durban's Super Giants",
      format: null,
    });
    expect(readRoute(leagueLink('bbl'))).toEqual({ page: 'league', id: 'bbl', series: null, season: null, team: null, format: null });
    const series = { series: 'Sri Lanka tour of India', season: '2026/27', format: 'T20I', team: null };
    expect(readRoute(leagueLink('series', series))).toEqual({ page: 'league', id: 'series', ...series });
    expect(readRoute(seriesLink({ team: 'India', women: true }))).toEqual({ page: 'series', team: 'India', year: null, women: true });
    expect(readRoute(rankingsLink({ women: true, format: 'ODI' }))).toEqual({ page: 'rankings', women: true, format: 'ODI' });
    expect(readRoute(teamLink('Trinidad & Tobago', { women: true, contest: 'T20I', year: '2026' }))).toEqual({ page: 'team', id: 'Trinidad & Tobago', women: true, contest: 'T20I', year: '2026' });
    expect(readRoute(teamLink('India'))).toEqual({ page: 'team', id: 'India', women: false, contest: '', year: '' });
    expect(readRoute(teamsLink({ women: true }))).toEqual({ page: 'teams', women: true });
    expect(readRoute(seriesLink())).toEqual({ page: 'series', team: null, year: null, women: false });
  });

  it.each([
    ['', 'live'],
    ['#/', 'live'],
    ['#main', 'live'],
    ['#/match/', 'live'],
    ['#/leagues', 'leagues'],
    ['#/player/%E0%A4%A', 'player'],
  ])('%s opens %s', (hash, page) => expect(readRoute(hash).page).toBe(page));
});

describe('teams', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };

  it('have colours that white text can be read on', () => {
    // Any made-up names, for the colours of teams without their own.
    const others = Array.from({ length: 60 }, (_, i) => `Team ${i}`);
    for (const team of [...Object.keys(KITS), ...others]) expect(1.05 / (light(coloursOf(team).main) + 0.05), team).toBeGreaterThan(4.5);
  });

  it('have a short code for their badge', () => {
    expect(['India', 'New Zealand', 'Chennai Super Kings', 'Punjab Kings', 'Antigua and Barbuda Falcons', 'KwaZulu-Natal Inland'].map(codeOfTeam)).toEqual(['IND', 'NZ', 'CSK', 'PBKS', 'ABF', 'KNI']);
  });
});

describe('figures', () => {
  const none = { runs: 0, ballsFaced: 0, outs: 0, highest: null, highestNotOut: false, conceded: 0, ballsBowled: 0, wickets: 0, bestWickets: null, bestRuns: null } as Figures;

  it('writes them the way scorecards do', () => {
    const player = { ...none, runs: 90, ballsFaced: 60, outs: 2, highest: 61, highestNotOut: true, conceded: 45, ballsBowled: 36, bestWickets: 3, bestRuns: 12 };
    expect([battingAverage(player), strikeRate(player), highest(player), economy(player), best(player)]).toEqual(['45.0', '150.0', '61*', '7.50', '3/12']);
    expect([oversOf(23), oversOf(24)]).toEqual(['3.5', '4']);
  });

  it('shows a dash where nothing can be worked out', () => {
    expect([battingAverage(none), strikeRate(none), highest(none), economy(none), best(none)]).toEqual(['–', '–', '–', '–', '–']);
  });
});

it('writes innings that end in other ways', () => {
  const total = (runs: number, wickets: number, declared?: true) => totalOf({ runs, wickets, declared } as CardInnings);
  expect([total(245, 10), total(156, 3), total(300, 7, true)]).toEqual(['245', '156/3', '300/7 dec']);
  expect([lengthOf(100), lengthOf(100, 5)]).toEqual(['16.4', '100 balls']);
});

it('gives the date in India when the time is not known', () => {
  const fixture = { startsAt: '2026-12-26T18:30:00.000Z', hasTime: false } as Fixture;
  expect(fixtureDay(fixture)).toMatch(/27/);
  expect(fixtureTime(fixture)).toBe('Time not known yet');
});

it('names the days next to today', () => {
  const now = new Date(2026, 11, 31, 22);
  expect(dayOf(new Date(2026, 11, 31, 23).toISOString(), now)).toBe('Today');
  expect(dayOf(new Date(2027, 0, 1, 1).toISOString(), now)).toBe('Tomorrow');
  expect(dayOf(new Date(2027, 0, 2, 1).toISOString(), now)).toMatch(/2/);
});
