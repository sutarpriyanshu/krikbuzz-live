import { HOMES, rememberWorld, type World } from '../app/world';
import { liveOnes, useRealScores } from '../realCricket/scores';

const NAMES: Record<World, string> = { simulation: 'Simulation', real: 'World Cricket' };

/** Made-up matches on one side, real ones on the other. A dot tells that a real match is on. */
export function WorldSwitch({ world, className = '' }: { world: World; className?: string }) {
  const isRealOn = liveOnes(useRealScores().data).length > 0;
  return (
    <nav aria-label="Simulation or World Cricket" className={`flex rounded-full bg-surface p-1 ${className}`}>
      {(['simulation', 'real'] as const).map((side) => (
        <a
          key={side}
          href={HOMES[side]}
          onClick={() => rememberWorld(side)}
          aria-current={side === world ? 'true' : undefined}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 font-bold whitespace-nowrap text-muted hover:text-ink aria-[current]:bg-ink aria-[current]:text-page"
        >
          {NAMES[side]}
          {side === 'real' && isRealOn && (
            <span className="size-2 rounded-full bg-wicket">
              <span className="sr-only">, a match is on now</span>
            </span>
          )}
        </a>
      ))}
    </nav>
  );
}
