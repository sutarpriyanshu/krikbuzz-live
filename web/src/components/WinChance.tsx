import { percent } from '@cricket/forecast';
import type { Fixture } from '@cricket/types';
import type { Chances } from '../feed/chances';
import { outcomeOf, shortName, toneOf } from '../feed/describe';
import type { Ball, LiveData } from '../feed/types';
import { BallChip } from './BallChip';
import { WhatIfButton } from './WhatIf';

const COLOURS = ['var(--color-first)', 'var(--color-second)'] as const;
const BALLS_IN_MATCH = 240;
const sides = ({ battingFirst, bowlingFirst }: Fixture) => [battingFirst, bowlingFirst] as const;

/** How the win chance moved over the match, and the balls that moved it most. */
export function WinChance({ data, chances, onWhatIf }: { data: LiveData; chances: Chances | null; onWhatIf: (ball: Ball) => void }) {
  const { fixture } = data.state;
  const [first, second] = sides(fixture);
  const leader = !chances || percent(chances.now) === 50 ? null : chances.now > 0.5 ? first : second;
  return (
    <section aria-labelledby="chance-heading" className="card p-4 md:p-5">
      <h2 id="chance-heading" className="title">
        {data.state.result ? 'How the match turned' : leader ? `${leader.name} are ahead` : 'Nothing between them'}
      </h2>
      {chances && <Graph data={data} chances={chances} />}
      <ul className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm font-medium">
        {[first, second].map((team, i) => (
          <li key={team.name} className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="size-3.5 rounded-sm" style={{ background: COLOURS[i] }} />
            {team.name}
            {chances && <span className="font-bold tabular-nums">{i === 0 ? percent(chances.now) : 100 - percent(chances.now)}%</span>}
          </li>
        ))}
      </ul>
      {chances && chances.swings.length > 0 && (
        <>
          <h3 className="mt-5 font-semibold">Balls that changed it most</h3>
          <ul className="mt-1 divide-y divide-line">
            {chances.swings.map(({ ball, by }) => {
              const points = Math.round(Math.abs(by) * 100);
              return (
                <li key={ball.seq} className="flex items-center gap-3 py-2.5">
                  <BallChip ball={ball} />
                  <p className="min-w-0 flex-1 text-sm">
                    <span className="block truncate font-semibold">{headline(ball)}</span>
                    <span className="text-muted">
                      {points > 0 ? `+${points}% for ${shortName((by > 0 ? first : second).name)}` : 'Hardly moved it'}
                    </span>
                  </p>
                  <WhatIfButton ball={ball} onClick={onWhatIf} />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function headline(ball: Ball) {
  const over = `${ball.over}.${ball.ball}`;
  if (ball.wicket) return `${over} ${shortName(ball.wicket.playerOut)} out`;
  const outcome = outcomeOf(ball);
  return `${over} ${outcome[0]!.toUpperCase()}${outcome.slice(1)}, ${shortName(ball.striker)}`;
}

function Graph({ data, chances }: { data: LiveData; chances: Chances }) {
  const { fixture, innings } = data.state;
  const [first, second] = sides(fixture);
  // Wides and no-balls share their place with the next ball.
  const places = [0, ...data.situations.map((s, i) => (data.balls[i]!.innings - 1) * 120 + legalBalls(s.innings, s.balls, data.balls[i]!))];
  const points = chances.all.map((chance, i) => ({ x: places[i]!, y: (1 - chance) * 100 }));
  const end = points.at(-1)!;
  const line = points.map(({ x, y }) => `${x},${y.toFixed(1)}`).join(' ');
  const label = `Win chance over the match. ${first.name} now have ${percent(chances.now)}%, ${second.name} ${100 - percent(chances.now)}%.`;
  return (
    <div role="img" aria-label={label} className="relative mt-3 h-36 overflow-hidden rounded-md bg-page">
      <svg viewBox={`0 0 ${BALLS_IN_MATCH} 100`} preserveAspectRatio="none" className="absolute inset-0 size-full">
        <rect width={end.x} height="100" fill={COLOURS[1]} opacity=".9" />
        <polygon points={`0,100 ${line} ${end.x},100`} fill={COLOURS[0]} />
        <polyline points={line} fill="none" stroke="var(--color-surface)" strokeWidth="4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        <path d="M0 50H240" stroke="var(--color-muted)" strokeOpacity=".5" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
        {innings.length > 1 && <path d="M120 0V100" stroke="#fff" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
      </svg>
      {data.balls.map((ball, i) =>
        toneOf(ball) === 'wicket' ? (
          <span
            key={ball.seq}
            className="absolute size-2.5 -translate-1/2 rounded-full border-2 border-surface bg-wicket"
            style={{ left: `${(points[i + 1]!.x / BALLS_IN_MATCH) * 100}%`, top: `${points[i + 1]!.y}%` }}
          />
        ) : null,
      )}
    </div>
  );
}

/** The last ball of the first innings leaves a situation that belongs to the second. */
const legalBalls = (innings: number, balls: number, ball: Ball) => (innings === ball.innings ? balls : 120);
