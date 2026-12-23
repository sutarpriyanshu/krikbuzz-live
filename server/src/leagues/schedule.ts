import { PLANNED_SERIES, SCHEDULES, type PlannedSeries } from './fixtures.js';
import { hasCards, leagueById, SERIES } from './leagues.js';
import type { Fixture, Format, Watch } from './types.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** How long a match, or a day of a long one, takes with its breaks and the usual small delays. */
const LENGTH_MS: Record<Format, number> = {
  Test: 7.75 * HOUR_MS,
  'First-class': 7.75 * HOUR_MS,
  ODI: 8.5 * HOUR_MS,
  'One-day': 8.5 * HOUR_MS,
  T20I: 3.75 * HOUR_MS,
  T20: 3.75 * HOUR_MS,
  'The Hundred': 3 * HOUR_MS,
};
const DAYS: Partial<Record<Format, number>> = { Test: 5, 'First-class': 4 };

interface Planned {
  starts: string;
  teams: Fixture['teams'];
  venue: string;
  stage: string | null;
  format: Format;
}

interface Played {
  playedOn: string;
  teams: string[];
}

export const seasonAhead = (league: string) => SCHEDULES[league]?.season;

/** The scheduled matches of a league that have no stored result yet, in order. */
export function openFixtures(league: string, played: Played[], now: Date): Fixture[] {
  const schedule = SCHEDULES[league];
  if (!schedule) return [];
  const planned = schedule.rows.map(([starts, home, away, venue, stage]): Planned => {
    return { starts, teams: home && away ? [home, away] : null, venue, stage: stage ?? null, format: schedule.format };
  });
  const fixtures = openOf(planned, played, now, { league, series: null, watch: leagueById(league)?.watch ?? null });
  return hasCards(league) ? fixtures : fixtures.filter(({ phase }) => phase !== 'awaited');
}

/** The same for an international series. */
export function openSeriesFixtures(series: PlannedSeries, played: Played[], now: Date): Fixture[] {
  const planned = series.matches.map(([starts, format, venue, stage]): Planned => ({ starts, teams: series.teams, venue, stage, format }));
  return openOf(planned, played, now, { league: SERIES, series: series.name, watch: series.watch });
}

export const plannedSeries = (name: string, season: string) => PLANNED_SERIES.find((series) => series.name === name && series.season === season);

function openOf(planned: Planned[], played: Played[], now: Date, contest: { league: string; series: string | null; watch: Watch | null }): Fixture[] {
  const left = [...played];
  return planned.flatMap(({ starts, teams, venue, stage, format }, i): Fixture[] => {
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
    return [{ id: `${contest.series ?? contest.league} ${i + 1}`, ...contest, stage, teams, venue, format, ...timing(starts, format, now) }];
  });
}

/** For a match of several days, this is about the day being played, or the next one. */
function timing(starts: string, format: Format, now: Date): Pick<Fixture, 'startsAt' | 'hasTime' | 'phase' | 'day'> {
  const [date, time] = starts.split(' ');
  const first = Date.parse(`${date}T${time ?? '00:00'}:00+05:30`);
  const hasTime = time !== undefined;
  // Without a time, it can't be said to be on, only that its day has passed.
  const length = hasTime ? LENGTH_MS[format] : DAY_MS;
  const days = DAYS[format] ?? 1;
  const day = Math.max(0, Math.ceil((now.getTime() - first - length) / DAY_MS));
  const start = first + Math.min(day, days - 1) * DAY_MS;
  const phase = day >= days ? 'awaited' : now.getTime() < start || !hasTime ? 'upcoming' : 'live';
  return { startsAt: new Date(start).toISOString(), hasTime, phase, day: days > 1 && now.getTime() >= first ? Math.min(day, days - 1) + 1 : null };
}

/** Every team that is due to play. */
export const scheduledTeams = (league: string) => [...new Set((SCHEDULES[league]?.rows ?? []).flatMap(([, home, away]) => (home && away ? [home, away] : [])))].sort();
