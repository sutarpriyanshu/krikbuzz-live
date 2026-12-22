import type { BatterLine, Delivery, ExtraKind } from '@cricket/types';

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

export type Tone = 'dot' | 'runs' | 'four' | 'six' | 'wicket' | 'extra';

const EXTRA_CODES: Record<ExtraKind, string> = { wide: 'wd', noBall: 'nb', bye: 'b', legBye: 'lb' };

export function toneOf(d: Delivery): Tone {
  if (d.wicket) return 'wicket';
  if (d.batRuns === 6) return 'six';
  if (d.batRuns === 4) return 'four';
  if (d.extra) return 'extra';
  return d.batRuns === 0 ? 'dot' : 'runs';
}

/** The short code in a ball circle, such as 4, W or 2wd. */
export function codeOf(d: Delivery): string {
  if (d.wicket) return 'W';
  if (d.extra?.kind === 'noBall') return d.batRuns ? `${d.batRuns}nb` : 'nb';
  if (d.extra) return `${d.extra.runs > 1 || !isPenalty(d.extra.kind) ? d.extra.runs : ''}${EXTRA_CODES[d.extra.kind]}`;
  return d.batRuns === 0 ? '•' : String(d.batRuns);
}

const isPenalty = (kind: ExtraKind) => kind === 'wide' || kind === 'noBall';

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

/** The scorecard entry for how a batter got out, such as "c Marwick b Dule". */
export function dismissalText({ status, dismissal }: BatterLine): string {
  if (!dismissal) return status === 'batting' ? 'not out' : '';
  const { kind, bowler } = dismissal;
  const fielder = dismissal.fielder ?? '';
  switch (kind) {
    case 'caught':
      return `c ${surname(fielder)} b ${surname(bowler)}`;
    case 'stumped':
      return `st ${surname(fielder)} b ${surname(bowler)}`;
    case 'runOut':
      return `run out (${surname(fielder)})`;
    case 'lbw':
      return `lbw b ${surname(bowler)}`;
    case 'bowled':
      return `b ${surname(bowler)}`;
  }
}

export const surname = (name: string) => name.split(' ').at(-1)!;

export { plural };
