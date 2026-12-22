import type { Delivery } from './types.js';

export const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** What happened, in words: "four", "2 wides", "out, caught by Neel Marwick". */
export function outcomeOf(d: Delivery): string {
  if (d.wicket) {
    const { kind, playerOut, fielder } = d.wicket;
    switch (kind) {
      case 'caught':
        return `${playerOut} is out, caught by ${fielder}`;
      case 'stumped':
        return `${playerOut} is out, stumped by ${fielder}`;
      case 'runOut':
        return `${playerOut} is run out by ${fielder}`;
      case 'lbw':
        return `${playerOut} is out lbw`;
      case 'bowled':
        return `${playerOut} is bowled`;
    }
  }
  const { extra, batRuns } = d;
  if (extra?.kind === 'wide') return extra.runs === 1 ? 'wide' : plural(extra.runs, 'wide');
  if (extra?.kind === 'bye') return plural(extra.runs, 'bye');
  if (extra?.kind === 'legBye') return plural(extra.runs, 'leg bye');
  const hit = batRuns === 0 ? 'no run' : batRuns === 4 ? 'four' : batRuns === 6 ? 'six' : plural(batRuns, 'run');
  return extra?.kind === 'noBall' ? (batRuns ? `no-ball, ${hit}` : 'no-ball') : hit;
}

/** How it was bowled and played: "full, driven over long-on". Null if that wasn't recorded. */
export function detailOf(d: Delivery): string | null {
  if (!d.detail) return null;
  const { length, shot, area } = d.detail;
  if (!shot) return length;
  if (!area) return `${length}, ${shot}`;
  const isInTheAir = d.batRuns === 6;
  const direction = d.wicket?.kind === 'caught' ? 'to' : isInTheAir ? 'over' : d.batRuns === 4 ? 'past' : 'towards';
  return `${length}, ${shot} ${direction} ${area}`;
}
