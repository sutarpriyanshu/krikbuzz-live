import type { CardInnings, Figures, Fixture } from '@leagues/types';

const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** A date without a time, which is the date at the ground and stays the same in every time zone. */
export const dateOf = (playedOn: string) => day.format(new Date(playedOn));

/** For a match without a start time, only the date in India is known. */
const plannedDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

export const fixtureDay = ({ startsAt, hasTime }: Fixture) => (hasTime ? dayOf(startsAt) : plannedDay.format(new Date(startsAt)));
export const fixtureTime = ({ startsAt, hasTime }: Fixture) => (hasTime ? timeOf(startsAt) : 'Time not known yet');

/** Such as "Today", "Tomorrow" or "Sat 26 Dec", in the fan's own time zone. */
export function dayOf(startsAt: string, now = new Date()): string {
  const date = new Date(startsAt);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (date.toDateString() === now.toDateString()) return 'Today';
  if (date.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

export const timeOf = (startsAt: string) => new Date(startsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export const oversOf = (balls: number) => (balls % 6 ? `${Math.floor(balls / 6)}.${balls % 6}` : `${balls / 6}`);

/** A dash stands for a figure that can't be worked out, such as the average of someone never out. */
export const ratio = (top: number, bottom: number, digits = 1) => (bottom ? (top / bottom).toFixed(digits) : '–');

export const battingAverage = (f: Figures) => ratio(f.runs, f.outs);
export const strikeRate = (f: { runs: number; ballsFaced: number }) => ratio(f.runs * 100, f.ballsFaced);
export const economy = (f: { conceded: number; ballsBowled: number }) => ratio(f.conceded * 6, f.ballsBowled, 2);
export const bowlingAverage = (f: Figures) => ratio(f.conceded, f.wickets);
export const highest = (f: Figures) => (f.highest === null ? '–' : `${f.highest}${f.highestNotOut ? '*' : ''}`);
export const best = (f: Figures) => (f.bestWickets === null ? '–' : `${f.bestWickets}/${f.bestRuns}`);

/** Such as "245", "156/3" or "300/7 dec". */
export const totalOf = ({ runs, wickets, declared }: CardInnings) => `${runs}${wickets === 10 ? '' : `/${wickets}`}${declared ? ' dec' : ''}`;
/** Overs, or just balls where an over doesn't have six. */
export const lengthOf = (balls: number, perOver = 6) => (perOver === 6 ? oversOf(balls) : `${balls} balls`);
export const matchCount = (count: number) => `${count.toLocaleString()} ${count === 1 ? 'match' : 'matches'}`;
