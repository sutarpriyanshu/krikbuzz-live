import type { Random } from './simulator.js';
import type { BallDetail, Delivery } from './types.js';

/** A shot, the lengths it suits and where it goes: [shot, lengths, areas]. */
type Shot = readonly [string, readonly string[], readonly string[]];

const ATTACKING: Shot[] = [
  ['driven', ['full', 'half-volley'], ['extra cover', 'long-off', 'long-on', 'mid-off']],
  ['pulled', ['short', 'back of a length'], ['midwicket', 'square leg']],
  ['cut', ['short', 'back of a length'], ['point', 'backward point']],
  ['swept', ['full', 'good length'], ['square leg', 'fine leg']],
  ['flicked', ['full', 'good length'], ['midwicket', 'square leg']],
];
const LOFTED: Shot[] = [
  ['driven', ['full', 'half-volley'], ['long-on', 'long-off', 'extra cover']],
  ['pulled', ['short'], ['midwicket', 'square leg']],
  ['slog-swept', ['full', 'good length'], ['midwicket']],
  ['scooped', ['yorker', 'full'], ['fine leg']],
];
const QUIET: Shot[] = [
  ['pushed', ['good length', 'full'], ['cover', 'mid-on', 'mid-off']],
  ['worked', ['good length', 'back of a length'], ['midwicket', 'square leg']],
  ['guided', ['back of a length', 'short'], ['third man', 'point']],
];
const LENGTHS = ['good length', 'back of a length', 'full', 'yorker', 'slower ball', 'short'] as const;

/** Invents how a ball was bowled and played, to suit what happened. It never affects the score. */
export function detailFor(d: Omit<Delivery, 'detail'>, random: Random): BallDetail {
  const pick = <T>(options: readonly T[]) => options[Math.floor(random() * options.length)]!;
  const play = (shots: Shot[]): BallDetail => {
    const [shot, lengths, areas] = pick(shots);
    return { length: pick(lengths), shot, area: pick(areas) };
  };
  const untouched = (shot: string | null): BallDetail => ({ length: pick(LENGTHS), shot, area: null });

  if (d.extra?.kind === 'wide') return { length: pick(['full', 'short', 'slower ball']), shot: null, area: null };
  if (d.extra?.kind === 'bye') return untouched('missed');
  if (d.extra?.kind === 'legBye') return untouched('off the pads');
  if (d.wicket?.kind === 'caught') return play(random() < 0.5 ? LOFTED : ATTACKING);
  if (d.wicket && d.wicket.kind !== 'runOut') return untouched('missed');
  if (d.batRuns === 6) return play(LOFTED);
  if (d.batRuns === 4) return play(ATTACKING);
  if (d.batRuns > 0 || d.wicket) return play([...QUIET, ...ATTACKING]);
  return random() < 0.55 ? untouched(pick(['defended', 'missed', 'left alone'])) : play(QUIET);
}
