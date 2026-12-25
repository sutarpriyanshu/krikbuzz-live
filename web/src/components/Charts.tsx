import { currentInnings, runRate } from '@cricket/scoring';
import { OVERS, type Innings } from '@cricket/types';
import { useLayoutEffect, useState, type PointerEvent } from 'react';
import { plural } from '../feed/describe';
import { oversOfInnings, phasesOf, type Over } from '../feed/overs';
import type { LiveData } from '../feed/types';
import { BallChip } from './BallChip';

const HEIGHT = 150;
/** Room for the numbers on the left. */
const LEFT = 26;
const EMPTY = 'The first ball is on its way.';

interface Side {
  team: string;
  colour: string;
  overs: Over[];
}
const colourOf = ({ number }: Innings) => `var(--color-${number === 1 ? 'first' : 'second'})`;
const sidesOf = ({ state, balls }: LiveData): Side[] => state.innings.map((inn) => ({ team: inn.battingTeam, colour: colourOf(inn), overs: oversOfInnings(balls, inn.number) }));

/** Runs in each over of both innings side by side, which commentators call a Manhattan. */
export function RunsPerOver({ data }: { data: LiveData }) {
  const sides = sidesOf(data);
  return (
    <section aria-labelledby="runs-heading" className="card p-4 md:p-5">
      <h2 id="runs-heading" className="title">
        Runs in each over
      </h2>
      <OverChart sides={sides} kind="bars" />
    </section>
  );
}

/** Pointing at, touching or tabbing to an over shows its numbers in the line above the chart. */
function OverChart({ sides, kind }: { sides: Side[]; kind: 'bars' | 'lines' }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [plot, width] = useWidth();
  const slot = width / OVERS;
  const latest = sides.at(-1)!.overs.length;
  if (latest === 0 && sides.length === 1) return <p className="py-8 text-center text-muted">{EMPTY}</p>;
  const shown = chosen ?? Math.max(1, latest);
  const isBars = kind === 'bars';
  const values = sides.flatMap(({ overs }) => overs.map((over) => (isBars ? over.runs : over.total)));
  const step = isBars ? 6 : 50;
  const top = Math.max(step * 2, Math.ceil((Math.max(...values) + 1) / step) * step);
  const y = (value: number) => HEIGHT - (value / top) * (HEIGHT - 10);
  const ticks = Array.from({ length: top / step }, (_, i) => (i + 1) * step).filter((tick) => !isBars || top <= 24 || tick % 12 === 0);
  const wide = Math.min(12, sides.length === 1 ? slot - 6 : (slot - 4) / 2);
  const middle = (number: number) => (number - 0.5) * slot;

  return (
    <>
      <div className="mt-1 text-sm">
        <p className="font-semibold">{isBars ? `Over ${shown}` : `After ${plural(shown, 'over')}`}</p>
        <ul aria-live="off" className="flex min-h-5 flex-wrap gap-x-5">
          {sides.map(({ team, colour, overs }) => {
            const over = overs[shown - 1];
            return (
              <li key={team} className="flex items-center gap-1.5">
                <span className="size-3 rounded-sm" style={{ background: colour }} />
                <span className="text-muted">{team}</span>
                <span className="font-semibold tabular-nums">{over ? (isBars ? over.runs : `${over.total}/${over.down}`) : '–'}</span>
              </li>
            );
          })}
          <li className="flex items-center gap-1.5 text-muted">
            <span className="size-2.5 rounded-full bg-wicket" />
            Wicket
          </li>
        </ul>
      </div>
      <div ref={plot} className="relative mt-3" style={{ marginLeft: LEFT }}>
        <svg width={width} height={HEIGHT + 20} aria-hidden="true" className="block overflow-visible">
          {ticks.map((tick) => (
            <path key={tick} d={`M0 ${y(tick)}H${width}`} stroke="var(--color-line)" />
          ))}
          <rect x={(shown - 1) * slot} width={slot} height={HEIGHT} fill="var(--color-raised)" opacity=".7" />
          {isBars
            ? sides.map(({ team, colour, overs }, side) =>
                overs.map(({ number, runs, wickets }) => {
                  const x = middle(number) + (sides.length === 1 ? -wide / 2 : side === 0 ? -wide - 1 : 1);
                  const height = HEIGHT - y(runs);
                  const round = Math.max(0, Math.min(3, height, wide / 2));
                  return (
                    <g key={`${team} ${number}`}>
                      <path d={`M${x} ${HEIGHT}v${round - height}q0 ${-round} ${round} ${-round}h${wide - 2 * round}q${round} 0 ${round} ${round}v${height - round}Z`} fill={colour} />
                      {Array.from({ length: wickets }, (_, i) => (
                        <circle key={i} cx={x + wide / 2} cy={y(runs) - 6 - i * 8} r="3.5" fill="var(--color-wicket)" />
                      ))}
                    </g>
                  );
                }),
              )
            : sides.map(({ team, colour, overs }) => {
                const place = ({ number, total }: Over) => `${middle(number)},${y(total)}`;
                const last = overs.at(-1);
                return (
                  <g key={team}>
                    <polyline points={overs.map(place).join(' ')} fill="none" stroke={colour} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                    {overs
                      .filter(({ wickets }) => wickets > 0)
                      .map((over) => (
                        <circle key={over.number} cx={middle(over.number)} cy={y(over.total)} r="5" fill="var(--color-wicket)" stroke="var(--color-surface)" strokeWidth="2" />
                      ))}
                    {last && last.wickets === 0 && <circle cx={middle(last.number)} cy={y(last.total)} r="6" fill={colour} stroke="var(--color-surface)" strokeWidth="2" />}
                  </g>
                );
              })}
          {ticks.map((tick) => (
            <text key={tick} x="-8" y={y(tick) + 4} textAnchor="end" fontSize="12" fill="var(--color-muted)">
              {tick}
            </text>
          ))}
          {[1, 5, 10, 15, 20].map((over) => (
            <text key={over} x={middle(over)} y={HEIGHT + 17} textAnchor="middle" fontSize="12" fill="var(--color-muted)">
              {over}
            </text>
          ))}
        </svg>
        <div className="absolute inset-0 touch-pan-y" onPointerMove={chooseAt} onPointerDown={chooseAt} onPointerLeave={() => setChosen(null)} />
        <input
          type="range"
          min={1}
          max={OVERS}
          value={shown}
          onChange={(event) => setChosen(Number(event.target.value))}
          onBlur={() => setChosen(null)}
          aria-label={isBars ? 'Over to show' : 'Overs played'}
          aria-valuetext={`Over ${shown}. ${sides.map(({ team, overs }) => valueText(team, overs[shown - 1], isBars)).join('. ')}`}
          className="pointer-events-none absolute inset-0 size-full appearance-none bg-transparent opacity-0 focus-visible:opacity-100 [&::-webkit-slider-thumb]:opacity-0"
        />
      </div>
    </>
  );

  function chooseAt({ clientX, currentTarget }: PointerEvent<HTMLDivElement>) {
    const { left, width } = currentTarget.getBoundingClientRect();
    setChosen(Math.min(OVERS, Math.max(1, Math.ceil(((clientX - left) / width) * OVERS))));
  }
}

/** The width an element has on the page, so that text and dots in a chart keep their size on a phone. */
export function useWidth() {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(300);
  useLayoutEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, width] as const;
}

function valueText(team: string, over: Over | undefined, isBars: boolean) {
  if (!over) return `${team} not bowled yet`;
  return isBars ? `${team} ${plural(over.runs, 'run')}, ${plural(over.wickets, 'wicket')}` : `${team} ${over.total}/${over.down}`;
}

/** For fans who want to know why: the race, the phases, the stands and every ball. */
export function Analysis({ data }: { data: LiveData }) {
  const sides = sidesOf(data);
  return (
    <div className="@container divide-y divide-line">
      <section aria-label="Score after each over" className="p-4 md:p-5">
        <h3 className="title">{sides.length > 1 ? 'How the innings compare' : 'How the innings grew'}</h3>
        <OverChart sides={sides} kind="lines" />
      </section>
      <section aria-label="Phases" className="py-4">
        <h3 className="title px-4 pb-2 md:px-5">Powerplay, middle and death</h3>
        {sides.map((side) => (
          <Phases key={side.team} side={side} />
        ))}
      </section>
      <section aria-label="Partnerships" className="p-4 md:p-5">
        <h3 className="title">Partnerships</h3>
        <Partnerships inn={currentInnings(data.state)} />
      </section>
      <OverByOver sides={sides} />
    </div>
  );
}

function Phases({ side: { team, overs } }: { side: Side }) {
  return (
    <table className="mb-3 w-full table-fixed text-sm last:mb-0">
      <thead className="border-y border-line text-muted">
        <tr>
          <th scope="col" className="py-2 pl-4 text-left font-semibold text-ink @lg:pl-5">
            {team}
          </th>
          {['Score', 'Rate', '4s, 6s', 'Dots'].map((name) => (
            <th key={name} scope="col" className="w-14 py-2 text-right font-medium last:pr-4 @lg:w-20 @lg:last:pr-5">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {phasesOf(overs).map(({ name, note, runs, wickets, legal, boundaries, dots }) => (
          <tr key={name}>
            <th scope="row" className="py-2 pl-4 text-left font-medium @lg:pl-5">
              {name}
              <span className="block font-normal text-muted">{note}</span>
            </th>
            {[`${runs}/${wickets}`, runRate(runs, legal).toFixed(2), boundaries, dots].map((cell, i) => (
              <td key={i} className={`text-right tabular-nums last:pr-4 @lg:last:pr-5 ${i === 0 ? 'font-bold' : ''}`}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];

function Partnerships({ inn }: { inn: Innings }) {
  const stands = inn.fallOfWickets.map(({ runs, balls, player }, i) => {
    const before = inn.fallOfWickets[i - 1];
    return { runs: runs - (before?.runs ?? 0), balls: balls - (before?.balls ?? 0), end: `${player} out` };
  });
  if (!inn.closed && stands.length < 10) stands.push({ ...inn.partnership, end: 'Still batting' });
  const most = Math.max(1, ...stands.map(({ runs }) => runs));
  return (
    <>
      <p className="text-sm text-muted">{inn.battingTeam}</p>
      <ol className="mt-2 space-y-2.5">
        {stands.map(({ runs, balls, end }, i) => (
          <li key={i} className="flex items-center gap-3 text-sm">
            <span className="w-8 shrink-0 text-muted">{ORDINALS[i]}</span>
            <span className="min-w-0 flex-1">
              <span className="block h-3 min-w-1 rounded-full" style={{ width: `${(runs / most) * 100}%`, background: colourOf(inn) }} />
              <span className="mt-1 block truncate text-muted">{end}</span>
            </span>
            <span className="w-20 shrink-0 text-right tabular-nums">
              <span className="font-bold">{runs}</span> <span className="text-muted">off {balls}</span>
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

function OverByOver({ sides }: { sides: Side[] }) {
  return (
    <section aria-label="Every ball" className="py-4">
      <h3 className="title px-4 pb-2 @lg:px-5">Every ball</h3>
      {sides.toReversed().map(({ team, overs }) => (
        <table key={team} className="mb-3 w-full text-sm last:mb-0">
          <caption className="px-4 pb-1 text-left font-semibold @lg:px-5">{team}</caption>
          <thead className="border-y border-line text-muted">
            <tr>
              <th scope="col" className="w-14 py-2 pl-4 text-left font-medium @lg:w-16 @lg:pl-5">
                Over
              </th>
              <th scope="col" className="py-2 text-left font-medium">
                Balls
              </th>
              <th scope="col" className="w-11 py-2 text-right font-medium">
                Runs
              </th>
              <th scope="col" className="w-18 py-2 pr-4 text-right font-medium @lg:pr-5">
                Score
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {overs.toReversed().map(({ number, balls, runs, total, down }) => (
              <tr key={number}>
                <th scope="row" className="pl-4 text-left font-medium @lg:pl-5">
                  {number}
                </th>
                <td className="py-1.5">
                  <span className="flex flex-wrap gap-1 [&>span]:h-7 [&>span]:w-auto [&>span]:min-w-6 [&>span]:px-0.5 [&>span]:text-sm @lg:[&>span]:h-8 @lg:[&>span]:w-7.5">
                    {balls.map((ball) => (
                      <BallChip key={ball.seq} ball={ball} />
                    ))}
                  </span>
                </td>
                <td className="text-right font-bold tabular-nums">{runs}</td>
                <td className="pr-4 text-right tabular-nums @lg:pr-5">
                  {total}/{down}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </section>
  );
}
