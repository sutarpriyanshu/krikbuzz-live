import type { Figures } from '@leagues/types';

const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** A date without a time, which is the date at the ground and stays the same in every time zone. */
export const dateOf = (playedOn: string) => day.format(new Date(playedOn));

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
