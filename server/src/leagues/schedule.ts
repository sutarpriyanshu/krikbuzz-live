import { SCHEDULES } from './fixtures.js';
import type { Fixture } from './types.js';

/** A Twenty20 match with its break and the usual small delays. */
const MATCH_MS = 3.75 * 3_600_000;
const DAY_MS = 86_400_000;

interface Played {
  playedOn: string;
  teams: string[];
}

export const seasonAhead = (league: string) => SCHEDULES[league]?.season;

/** The scheduled matches of a league that have no stored result yet, in order. */
export function openFixtures(league: string, played: Played[], now: Date): Fixture[] {
  const left = [...played];
  return (SCHEDULES[league]?.rows ?? []).flatMap(([starts, home, away, venue, stage]): Fixture[] => {
    const startsAt = new Date(`${starts.replace(' ', 'T')}:00+05:30`);
    const teams: Fixture['teams'] = home && away ? [home, away] : null;
    // The date can differ by a day between the ground and India. Fixtures without teams go last,
    // so by then the matches of that date with known teams are taken.
    const result = left.findIndex(
      (match) =>
        Math.abs(Date.parse(match.playedOn) - Date.parse(starts.slice(0, 10))) <= (teams ? DAY_MS : 0) &&
        (!teams || teams.every((team) => match.teams.includes(team))),
    );
    if (result >= 0) {
      left.splice(result, 1);
      return [];
    }
    const age = now.getTime() - startsAt.getTime();
    return [
      {
        id: `${league}-${starts.replace(/\D/g, '')}`,
        league,
        stage: stage ?? null,
        teams,
        venue,
        startsAt: startsAt.toISOString(),
        phase: age < 0 ? 'upcoming' : age < MATCH_MS ? 'live' : 'awaited',
      },
    ];
  });
}

/** Every team that is due to play. */
export const scheduledTeams = (league: string) => [...new Set((SCHEDULES[league]?.rows ?? []).flatMap(([, home, away]) => (home && away ? [home, away] : [])))].sort();
