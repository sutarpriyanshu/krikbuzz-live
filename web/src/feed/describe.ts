import { detailOf, outcomeOf, plural } from '@cricket/describe';
import type { BatterLine, Delivery, ExtraKind } from '@cricket/types';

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

export { detailOf, outcomeOf, plural };
