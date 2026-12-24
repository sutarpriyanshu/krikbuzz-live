import type { Delivery } from '@cricket/types';
import { codeOf, outcomeOf, toneOf, type Tone } from '../feed/describe';

const TONES: Record<Tone, string> = {
  dot: 'bg-raised text-muted',
  runs: 'bg-raised text-ink',
  extra: 'border border-dashed border-muted text-ink',
  four: 'bg-ink text-on-accent',
  six: 'bg-accent text-on-accent',
  wicket: 'bg-wicket text-on-wicket',
};


export function BallChip({ ball }: { ball: Delivery }) {
  const code = codeOf(ball);
  const tone = toneOf(ball);
  return (
    <span
      role="img"
      aria-label={outcomeOf(ball)}
      className={`inline-grid h-8.5 w-7.5 shrink-0 -skew-x-10 place-items-center font-bold ${
        code.length > 2 ? 'text-sm' : 'text-lg'
      } ${TONES[tone]}`}
    >
      {code}
    </span>
  );
}
