import type { InningsTotal } from './scorecard.js';
import type { Outcome, TeamRecord } from './types.js';

/** Today's name of teams that were renamed, with the names they had before. A sale that made a new team isn't here. */
const RENAMED: Record<string, string[]> = {
  'Royal Challengers Bengaluru': ['Royal Challengers Bangalore'],
  'Delhi Capitals': ['Delhi Daredevils'],
  'Punjab Kings': ['Kings XI Punjab'],
  'Rising Pune Supergiant': ['Rising Pune Supergiants'],
  'Sharjah Warriorz': ['Sharjah Warriors'],
  'Barbados Royals': ['Barbados Tridents'],
  'St Lucia Kings': ['St Lucia Zouks', 'St Lucia Stars'],
  'Trinbago Knight Riders': ['Trinidad & Tobago Red Steel'],
  'MI London': ['Oval Invincibles'],
  'Manchester Super Giants': ['Manchester Originals'],
  'Sunrisers Leeds': ['Northern Superchargers'],
  Keralam: ['Kerala'],
  'Himachal Pradesh': ['Himachal'],
  // Cricsheet writes these with a nickname in one competition only.
  Warwickshire: ['Birmingham Bears'],
  Auckland: ['Auckland Aces'],
  'Central Districts': ['Central Stags'],
  Otago: ['Otago Volts'],
  Wellington: ['Wellington Firebirds'],
};
const TODAY = new Map(Object.entries(RENAMED).flatMap(([name, before]) => before.map((old) => [old, name] as const)));

export const currentName = (team: string) => TODAY.get(team) ?? team;
/** Every name the team has in scorecards, today's first. */
export const namesOfTeam = (team: string) => [currentName(team), ...(RENAMED[currentName(team)] ?? [])];

/** Reads it from the words of the result. A super over decides a tie, so it counts as won or lost. */
export function outcomeFor(names: string[], result: string): Outcome {
  if (names.some((name) => result.startsWith(`${name} won `) || result.includes(`. ${name} won `))) return 'won';
  if (result.includes(' won ')) return 'lost';
  if (result === 'Tied') return 'tied';
  return result === 'Drawn' ? 'drawn' : 'noResult';
}

export function recordOf(outcomes: Outcome[]): TeamRecord {
  const count = (wanted: Outcome) => outcomes.filter((outcome) => outcome === wanted).length;
  return { matches: outcomes.length, won: count('won'), lost: count('lost'), tied: count('tied'), drawn: count('drawn'), noResult: count('noResult') };
}

/** Keeps the order in which the keys first appear. */
export function groupBy<T>(items: T[], keyOf: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups];
}

type Total = Pick<InningsTotal, 'runs' | 'wickets'> & { matchId: string };

/** The biggest total, and the smallest one that a whole side was out for. */
export function extremesOf(totals: Total[]): { highest: Total | null; lowest: Total | null } {
  const allOut = totals.filter(({ wickets }) => wickets === 10);
  const pick = (from: Total[], isBetter: (a: Total, b: Total) => boolean) => from.reduce<Total | null>((best, total) => (best && !isBetter(total, best) ? best : total), null);
  return { highest: pick(totals, (a, b) => a.runs > b.runs), lowest: pick(allOut, (a, b) => a.runs < b.runs) };
}

/** How the teams of a league did, best first. */
export function standingsOf(matches: { teams: string[]; result: string }[]) {
  const sides = matches.flatMap(({ teams, result }) => teams.map((team) => ({ team: currentName(team), outcome: outcomeFor([team], result) })));
  const shareWon = ({ won, matches: played }: TeamRecord) => won / played;
  return groupBy(sides, ({ team }) => team)
    .map(([team, played]) => ({ team, ...recordOf(played.map(({ outcome }) => outcome)) }))
    .sort((a, b) => b.won - a.won || shareWon(b) - shareWon(a) || a.team.localeCompare(b.team));
}
