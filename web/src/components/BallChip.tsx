import type { Delivery } from '@cricket/types';
import { codeOf, outcomeOf, toneOf, type Tone } from '../feed/describe';

const TONES: Record<Tone, string> = {
  dot: 'border-2 border-line text-muted',
  runs: 'border-2 border-line text-ink',
  extra: 'border-2 border-dashed border-line text-ink',
  four: 'bg-ink text-page',
  six: 'bg-six text-on-six',
  wicket: 'bg-wicket text-white ring-2 ring-white',
};

/** For a chip on a row that already has its colour. */
const INVERTED: Partial<Record<Tone, string>> = { six: 'bg-on-six text-six', wicket: 'bg-white text-wicket' };

export function BallChip({ ball, isInverted = false }: { ball: Delivery; isInverted?: boolean }) {
  const code = codeOf(ball);
  const tone = toneOf(ball);
  return (
    <span
      role="img"
      aria-label={outcomeOf(ball)}
      className={`m-0.5 inline-grid size-9 shrink-0 place-items-center rounded-full font-score font-semibold ${
        code.length > 2 ? 'text-sm' : 'text-xl'
      } ${(isInverted && INVERTED[tone]) || TONES[tone]}`}
    >
      {code}
    </span>
  );
}
