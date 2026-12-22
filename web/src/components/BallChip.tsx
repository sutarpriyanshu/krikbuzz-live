import type { Delivery } from '@cricket/types';
import { codeOf, outcomeOf, toneOf, type Tone } from '../feed/describe';

const TONES: Record<Tone, string> = {
  dot: 'border border-line bg-surface text-muted',
  runs: 'border border-line bg-surface text-ink',
  extra: 'border border-dashed border-muted bg-surface text-ink',
  four: 'bg-four text-on-tone',
  six: 'bg-six text-on-tone',
  wicket: 'bg-leather text-on-tone',
};

export function BallChip({ ball }: { ball: Delivery }) {
  const code = codeOf(ball);
  return (
    <span
      role="img"
      aria-label={outcomeOf(ball)}
      className={`inline-grid size-9 shrink-0 place-items-center rounded-full font-score font-semibold ${
        code.length > 2 ? 'text-sm' : 'text-lg'
      } ${TONES[toneOf(ball)]}`}
    >
      {code}
    </span>
  );
}
