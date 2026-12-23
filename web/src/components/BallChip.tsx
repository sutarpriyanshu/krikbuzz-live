import type { Delivery } from '@cricket/types';
import { codeOf, outcomeOf, toneOf, type Tone } from '../feed/describe';

const TONES: Record<Tone, string> = {
  dot: 'bg-raised text-muted',
  runs: 'bg-raised text-ink',
  extra: 'border border-dashed border-muted text-ink',
  four: 'bg-four text-white',
  six: 'bg-six text-on-six',
  wicket: 'bg-accent text-on-accent',
};


export function BallChip({ ball }: { ball: Delivery }) {
  const code = codeOf(ball);
  const tone = toneOf(ball);
  return (
    <span
      role="img"
      aria-label={outcomeOf(ball)}
      className={`inline-grid size-8 shrink-0 place-items-center rounded-md font-bold ${
        code.length > 2 ? 'text-xs' : 'text-[0.9375rem]'
      } ${TONES[tone]}`}
    >
      {code}
    </span>
  );
}
