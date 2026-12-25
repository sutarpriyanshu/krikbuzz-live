import { percent } from '@cricket/forecast';
import type { Fixture } from '@cricket/types';
import { Fragment, useId, useState, type PointerEvent } from 'react';
import type { Chances } from '../feed/chances';
import { outcomeOf, shortName, toneOf } from '../feed/describe';
import type { Ball, LiveData } from '../feed/types';
import { BallChip } from './BallChip';
import { useWidth } from './Charts';
import { WhatIfButton } from './WhatIf';

const COLOURS = ['var(--color-first)', 'var(--color-second)'] as const;
const BALLS_IN_INNINGS = 120;
/** Where the chart starts, how tall it is, and the line on which both sides are level. */
const TOP = 8;
const HEIGHT = 144;
const BOTTOM = TOP + HEIGHT;
const MIDDLE = TOP + HEIGHT / 2;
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
      {chances ? <Graph data={data} chances={chances} /> : <div className="h-66" />}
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

/** A line that is above the middle while the side batting first is ahead, and below it while the other side is. */
function Graph({ data, chances }: { data: LiveData; chances: Chances }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [plot, width] = useWidth();
  const id = useId();
  const { fixture, innings } = data.state;
  const teams = sides(fixture);
  // The second innings gets its half of the chart when it starts, not an empty space before that.
  const span = innings.length > 1 ? BALLS_IN_INNINGS * 2 : BALLS_IN_INNINGS;
  // Wides and no-balls share their place with the next ball.
  const places = [0, ...data.situations.map((s, i) => (data.balls[i]!.innings - 1) * BALLS_IN_INNINGS + legalBalls(s.innings, s.balls, data.balls[i]!))];
  const points = chances.all.map((chance, i) => ({ x: (places[i]! / span) * width, y: TOP + (1 - chance) * HEIGHT }));
  const last = points.length - 1;
  const at = Math.min(chosen ?? last, last);
  const shown = points[at]!;
  const first = percent(chances.all[at]!);
  const ball = chosen === null || at === last ? null : data.balls[at - 1];
  const when = at === last ? (data.state.result ? 'At the end' : 'Now') : ball ? headline(ball) : 'Before the first ball';
  const line = points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const halves = [
    { y: 0, colour: COLOURS[0] },
    { y: MIDDLE, colour: COLOURS[1] },
  ];

  return (
    <>
      <p className="mt-1 truncate text-sm text-muted">{when}</p>
      <ul className="mt-1 flex justify-between gap-4">
        {teams.map((team, i) => (
          <li key={team.name} className={`min-w-0 ${i ? 'text-right' : ''}`}>
            <span className={`flex items-center gap-1.5 text-sm font-medium ${i ? 'flex-row-reverse' : ''}`}>
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: COLOURS[i] }} />
              <span className="truncate">{team.name}</span>
            </span>
            <span className="font-display text-3xl leading-tight">{i ? 100 - first : first}%</span>
          </li>
        ))}
      </ul>
      <div ref={plot} className="relative mt-2 mr-9">
        <svg width={width} height={BOTTOM + 20} aria-hidden="true" className="block overflow-visible">
          <defs>
            {halves.map(({ y, colour }, i) => (
              <Fragment key={i}>
                <clipPath id={`${id}clip${i}`}>
                  <rect x="-8" y={y} width={width + 16} height={MIDDLE + 8} />
                </clipPath>
                <linearGradient id={`${id}wash${i}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={i ? BOTTOM : TOP} y2={MIDDLE}>
                  <stop stopColor={colour} stopOpacity=".45" />
                  <stop offset="1" stopColor={colour} stopOpacity=".06" />
                </linearGradient>
              </Fragment>
            ))}
          </defs>
          {[TOP, BOTTOM].map((y) => (
            <path key={y} d={`M0 ${y}H${width}`} stroke="var(--color-line)" />
          ))}
          <path d={`M0 ${MIDDLE}H${width}`} stroke="var(--color-muted)" strokeDasharray="6 4" />
          {innings.length > 1 && <path d={`M${width / 2} ${TOP}V${BOTTOM}`} stroke="var(--color-line)" strokeWidth="2" />}
          {halves.map(({ colour }, i) => (
            <g key={i} clipPath={`url(#${id}clip${i})`}>
              <polygon points={`0,${MIDDLE} ${line} ${points[last]!.x},${MIDDLE}`} fill={`url(#${id}wash${i})`} />
              <polyline points={line} fill="none" stroke={colour} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          ))}
          {data.balls.map(
            (each, i) =>
              toneOf(each) === 'wicket' && <circle key={each.seq} cx={points[i + 1]!.x} cy={points[i + 1]!.y} r="4.5" fill="var(--color-wicket)" stroke="var(--color-surface)" strokeWidth="2" />,
          )}
          {at !== last && <path d={`M${shown.x} ${TOP}V${BOTTOM}`} stroke="var(--color-ink)" />}
          <circle cx={shown.x} cy={shown.y} r="6.5" fill={COLOURS[shown.y > MIDDLE ? 1 : 0]} stroke="var(--color-surface)" strokeWidth="2.5" />
          {[
            [TOP, '100%'],
            [MIDDLE, 'Even'],
            [BOTTOM, '100%'],
          ].map(([y, text]) => (
            <text key={y} x={width + 6} y={Number(y) + 4} fontSize="12" fill="var(--color-muted)">
              {text}
            </text>
          ))}
          {innings.map(({ number }) =>
            (span === BALLS_IN_INNINGS ? [5, 10, 15, 20] : [10, 20]).map((over) => (
              <text key={`${number} ${over}`} x={(((number - 1) * BALLS_IN_INNINGS + over * 6) / span) * width} y={BOTTOM + 17} textAnchor="middle" fontSize="12" fill="var(--color-muted)">
                {over}
              </text>
            )),
          )}
        </svg>
        <div className="absolute inset-0 touch-pan-y" onPointerMove={chooseAt} onPointerDown={chooseAt} onPointerLeave={() => setChosen(null)} />
        <input
          type="range"
          min={0}
          max={last}
          value={at}
          onChange={(event) => setChosen(Number(event.target.value))}
          onBlur={() => setChosen(null)}
          aria-label="Win chance after each ball"
          aria-valuetext={`${when}. ${teams[0].name} ${first}%, ${teams[1].name} ${100 - first}%`}
          className="pointer-events-none absolute inset-0 size-full appearance-none bg-transparent opacity-0 focus-visible:opacity-100 [&::-webkit-slider-thumb]:opacity-0"
        />
      </div>
      <p className="mt-1 flex items-center justify-between gap-3 text-sm text-muted">
        Overs
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-wicket" />
          Wicket
        </span>
      </p>
    </>
  );

  function chooseAt({ clientX, currentTarget }: PointerEvent<HTMLDivElement>) {
    const x = clientX - currentTarget.getBoundingClientRect().left;
    const next = points.findIndex((point) => point.x >= x);
    if (next < 1) return setChosen(next === 0 ? 0 : null);
    setChosen(x - points[next - 1]!.x < points[next]!.x - x ? next - 1 : next);
  }
}

/** The last ball of the first innings leaves a situation that belongs to the second. */
const legalBalls = (innings: number, balls: number, ball: Ball) => (innings === ball.innings ? balls : BALLS_IN_INNINGS);
