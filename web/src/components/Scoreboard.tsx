import { currentInnings, formatOvers, runRate } from '@cricket/scoring';
import { BALLS_PER_OVER, OVERS, type Innings } from '@cricket/types';
import { percent } from '@cricket/forecast';
import { Fragment, useEffect, useRef } from 'react';
import type { Chances } from '../feed/chances';
import { plural } from '../feed/describe';
import type { Ball, LiveData } from '../feed/types';
import { BallChip } from './BallChip';
import { Crest } from './Crest';
import { Moment } from './Moment';

const LATEST = 18;
/** Lines up with the page below, while the colours run to the edge of the screen. */
const LEFT = 'px-4 md:pr-0 md:pl-[max(2rem,calc(50vw-38rem))]';
const RIGHT = 'px-4 md:pl-0 md:pr-[max(2rem,calc(50vw-38rem))]';

export function Scoreboard({ data, chances }: { data: LiveData; chances: Chances | null }) {
  const { state, balls, previousResult } = data;
  const inn = currentInnings(state);
  const first = inn.number === 2 ? state.innings[0]! : null;
  const ballsLeft = OVERS * BALLS_PER_OVER - inn.balls;
  const needed = inn.target === null ? null : inn.target - inn.runs;
  const score = `${inn.runs}/${inn.wickets}`;
  const rates = [
    ['Overs', formatOvers(inn.balls)],
    ['Run rate', runRate(inn.runs, inn.balls).toFixed(2)],
    needed === null ? ['Extras', extrasOf(inn)] : ['Needed', ballsLeft > 0 ? runRate(Math.max(0, needed), ballsLeft).toFixed(2) : '–'],
  ] as const;

  return (
    <section aria-label="Scoreboard" className="band relative overflow-hidden">
      <Moment ball={balls.at(-1)} />
      <div className="grid grid-cols-1 md:grid-cols-2 md:gap-x-12">
        <div className={`pt-4 pb-5 md:pt-8 md:pb-9 ${LEFT}`}>
          <p className="flex min-h-7 items-baseline justify-between gap-3 text-muted">
            {first ? (
              <>
                <span className="font-semibold">{first.battingTeam}</span>
                <span className="text-lg font-bold tabular-nums">
                  {first.runs}/{first.wickets} <span className="text-sm font-medium">({formatOvers(first.balls)})</span>
                </span>
              </>
            ) : (
              `Batting first against ${inn.bowlingTeam}`
            )}
          </p>
          <div className="mt-2 flex items-center gap-3">
            <Crest team={inn.battingTeam} className="size-9 md:size-11" />
            <h2 className="min-w-0 text-[1.625rem] leading-tight font-extrabold md:text-4xl">{inn.battingTeam}</h2>
          </div>
          <div className="mt-3 flex items-end justify-between gap-3">
            {/* A score such as 188/10 is smaller, to leave room for the rates. */}
            <p className={`font-display leading-[0.8] whitespace-nowrap tabular-nums ${score.length > 5 ? 'text-[min(19vw,6rem)] md:text-[min(8vw,8.5rem)]' : 'text-[min(23vw,6.5rem)] md:text-[min(10vw,8.5rem)]'}`}>
              <span key={inn.runs} className="inline-block origin-bottom animate-bump">
                {inn.runs}
              </span>
              /{inn.wickets}
            </p>
            <dl className="text-right leading-tight md:text-lg">
              {rates.map(([name, value]) => (
                <div key={name} className="whitespace-nowrap">
                  <dt className="inline text-muted">{name} </dt>
                  <dd className="inline font-bold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <p className="flex min-h-12 items-center justify-between gap-4 bg-accent px-4 py-2 text-[1.3125rem] leading-tight font-extrabold text-on-accent md:order-last md:col-span-2 md:px-[max(2rem,calc(50vw-38rem))] md:text-2xl">
          <span>
            {state.result ?? (needed !== null ? `Need ${needed} from ${plural(ballsLeft, 'ball')}` : chances?.projected ? `Heading for about ${chances.projected}` : 'Innings 1 of 2')}
          </span>
          {!state.result && chances && <span className="shrink-0 tabular-nums">{inn.number === 1 ? percent(chances.now) : 100 - percent(chances.now)}% to win</span>}
        </p>
        <div className={`min-w-0 pt-4 pb-5 md:pt-9 md:pb-9 ${RIGHT}`}>
          {!inn.closed && <FaceOff inn={inn} />}
          <LatestBalls balls={balls} />
          {previousResult && <p className="mt-3 text-sm text-muted">Last match: {previousResult}</p>}
        </div>
      </div>
    </section>
  );
}

const extrasOf = ({ extras }: Innings) => Object.values(extras).reduce((sum, runs) => sum + runs, 0);

/** The last three overs or so, the newest at the end, with a line between overs. */
function LatestBalls({ balls }: { balls: Ball[] }) {
  const innings = balls.at(-1)?.innings;
  const shown = balls.slice(-LATEST).filter((ball) => ball.innings === innings);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current?.scrollTo({ left: row.current.scrollWidth });
  }, [balls.length]);
  return (
    <div ref={row} tabIndex={0} role="group" aria-label="Latest balls" className="mt-4 flex min-h-9 items-center gap-1 overflow-x-auto px-1 [--color-raised:var(--color-surface)]">
      {shown.map((ball, i) => (
        <Fragment key={ball.seq}>
          {i > 0 && shown[i - 1]!.over !== ball.over && <span className="mx-0.5 h-6 w-0.5 shrink-0 -skew-x-10 bg-muted" />}
          <BallChip ball={ball} />
        </Fragment>
      ))}
    </div>
  );
}

/** The batter on strike against the bowler, and who waits at the other end. */
function FaceOff({ inn }: { inn: Innings }) {
  const batters = inn.batting.filter((b) => b.status === 'batting');
  const striker = batters.find((b) => b.name === inn.striker);
  const partner = batters.find((b) => b !== striker);
  const bowler = inn.bowling.find((b) => b.name === (inn.bowler ?? inn.lastBowler));
  return (
    <>
      <div className="grid grid-cols-2">
        <div className="-mr-2 bg-ink py-3 pr-7 pl-4 text-on-accent [clip-path:polygon(0_0,100%_0,calc(100%-1.375rem)_100%,0_100%)]">
          {striker && (
            <>
              <p className="truncate font-bold">
                {striker.name}
                <span className="sr-only"> on strike</span>
              </p>
              <p className="font-display text-5xl leading-none tabular-nums md:text-6xl">{striker.runs}</p>
              <p className="mt-1">
                off {plural(striker.balls, 'ball')}
                {striker.fours + striker.sixes > 0 && <span className="max-md:hidden">{`, ${plural(striker.fours, 'four')}, ${striker.sixes} ${striker.sixes === 1 ? 'six' : 'sixes'}`}</span>}
              </p>
            </>
          )}
        </div>
        <div className="-ml-2 bg-surface py-3 pr-4 pl-7 text-right [clip-path:polygon(1.375rem_0,100%_0,100%_100%,0_100%)]">
          {bowler && (
            <>
              <p className="truncate font-bold">{bowler.name}</p>
              <p className="font-display text-5xl leading-none tabular-nums md:text-6xl">
                {bowler.wickets}/{bowler.runs}
              </p>
              <p className="mt-1 text-muted">
                in {formatOvers(bowler.balls)} overs
                <span className="max-md:hidden">, {runRate(bowler.runs, bowler.balls).toFixed(1)} an over</span>
              </p>
            </>
          )}
        </div>
      </div>
      {partner && (
        <p className="mt-3 flex justify-between gap-3">
          <span className="min-w-0 truncate">
            <span className="text-muted">Other end:</span> <span className="font-bold">{partner.name}</span> {partner.runs} ({partner.balls})
          </span>
          <span className="shrink-0">
            <span className="text-muted">Stand:</span> <span className="font-bold tabular-nums">{inn.partnership.runs}</span> ({inn.partnership.balls})
          </span>
        </p>
      )}
    </>
  );
}
