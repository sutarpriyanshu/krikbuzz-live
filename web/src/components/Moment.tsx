import { toneOf } from '../feed/describe';
import type { Ball } from '../feed/types';

const WORDS = {
  four: { word: 'Four', style: 'bg-first text-on-accent' },
  six: { word: 'Six', style: 'bg-accent text-on-accent' },
  wicket: { word: 'Out', style: 'bg-wicket text-on-wicket' },
};

/** Sweeps across the scoreboard for a boundary or a wicket. The score beneath it is read out and shown as usual. */
export function Moment({ ball }: { ball: Ball | undefined }) {
  const tone = ball && toneOf(ball);
  if (tone !== 'four' && tone !== 'six' && tone !== 'wicket') return null;
  // A page opened a while after the ball has missed the moment.
  if (Date.now() - new Date(ball!.bowledAt).getTime() > 8000) return null;
  const { word, style } = WORDS[tone];
  return (
    <div key={ball!.seq} aria-hidden="true" className="moment pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <div className={`absolute inset-y-0 -inset-x-[15%] grid animate-moment place-items-center ${style}`}>
        <span className="animate-moment-word font-display text-[clamp(7rem,28vw,17rem)] leading-none uppercase">{word}</span>
      </div>
    </div>
  );
}
