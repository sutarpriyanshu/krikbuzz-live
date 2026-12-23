import { currentInnings, formatOvers, runRate } from '@cricket/scoring';
import { BALLS_PER_OVER, OVERS, type BatterLine, type Innings } from '@cricket/types';
import { useEffect, useRef, type ReactNode } from 'react';
import type { Chances } from '../feed/chances';
import { plural } from '../feed/describe';
import type { LiveData } from '../feed/types';
import { BallChip } from './BallChip';
import { Crest } from './Crest';
import { Moment } from './Moment';
import { Stadium } from './Stadium';
import { ChanceBar } from './WinChance';

export function Scoreboard({ data, chances }: { data: LiveData; chances: Chances | null }) {
  const { state, balls, previousResult } = data;
  const inn = currentInnings(state);
  const first = inn.number === 2 ? state.innings[0]! : null;
  const latest = balls.at(-1);
  const thisOver = latest ? balls.filter((b) => b.innings === latest.innings && b.over === latest.over) : [];
  // Extras can make an over too long for a phone, so keep the newest ball in view.
  const overRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    overRow.current?.scrollTo({ left: overRow.current.scrollWidth });
  }, [thisOver.length]);

  return (
    <section aria-label="Scoreboard" className="on-team relative isolate overflow-hidden bg-team text-ink">
      <div className="absolute inset-0 -z-10">
        <Stadium />
      </div>
      <Moment ball={latest} />
      <div className="mx-auto grid max-w-7xl gap-x-10 px-4 pt-3 pb-6 md:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] md:items-end md:px-8 md:pt-8 md:pb-10">
        <div>
          <h2 className="flex items-center gap-3 font-display text-[1.75rem] leading-tight md:text-5xl">
            <Crest team={inn.battingTeam} className="h-11 w-10 md:h-16 md:w-15" />
            {inn.battingTeam}
          </h2>
          <div className="mt-2 flex items-end gap-5 md:mt-4 md:gap-8">
            <p className="font-display text-[clamp(6.5rem,31vw,8.5rem)] leading-[0.92] tabular-nums md:text-[13rem]">
              <span key={inn.runs} className="inline-block origin-bottom animate-bump">
                {inn.runs}
              </span>
              <span className="text-[0.55em]">/{inn.wickets}</span>
            </p>
            <dl className="grid gap-1 pb-2 md:gap-3 md:pb-5">
              <Figure name="Overs">{formatOvers(inn.balls)}</Figure>
              <Figure name="Run rate">{runRate(inn.runs, inn.balls).toFixed(2)}</Figure>
            </dl>
          </div>
          <p className="mt-3 min-h-7 font-semibold md:text-2xl">
            {state.result ?? chaseText(inn) ?? (chances?.projected ? `Heading for about ${chances.projected}` : `Innings 1 of 2`)}
          </p>
          <p className="text-sm text-muted md:text-base">
            {first
              ? `${first.battingTeam} made ${first.runs}/${first.wickets} in ${formatOvers(first.balls)} overs`
              : `Batting first against ${inn.bowlingTeam}`}
          </p>
        </div>

        <div className="mt-4 rounded-xl bg-team-deep p-4 md:mt-0">
          <div className="flex min-h-10 flex-col gap-1 md:flex-row md:items-center md:gap-3">
            <span className="shrink-0 text-sm text-muted">This over</span>
            <div ref={overRow} tabIndex={thisOver.length > 6 ? 0 : undefined} className="flex min-h-10 gap-0.5 overflow-x-auto">
              {thisOver.map((ball) => (
                <BallChip key={ball.seq} ball={ball} />
              ))}
            </div>
          </div>
          {!inn.closed && <AtTheCrease inn={inn} />}
          {previousResult && <p className="mt-3 text-sm text-muted">Last match: {previousResult}</p>}
        </div>
      </div>
      <ChanceBar fixture={state.fixture} chance={chances?.now ?? null} />
    </section>
  );
}

function Figure({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{name}</dt>
      <dd className="font-display text-[1.75rem] leading-none tabular-nums md:text-5xl">{children}</dd>
    </div>
  );
}

function chaseText(inn: Innings): string | null {
  if (inn.target === null) return null;
  const ballsLeft = OVERS * BALLS_PER_OVER - inn.balls;
  const needed = inn.target - inn.runs;
  return `Need ${needed} from ${plural(ballsLeft, 'ball')}, at ${runRate(needed, ballsLeft).toFixed(2)} an over`;
}

function AtTheCrease({ inn }: { inn: Innings }) {
  const batters = inn.batting.filter((b) => b.status === 'batting');
  const bowler = inn.bowling.find((b) => b.name === (inn.bowler ?? inn.lastBowler));
  return (
    <dl className="mt-3 grid gap-1.5">
      {batters.map((batter) => (
        <div key={batter.name} className="flex items-baseline justify-between gap-3">
          <dt className={`truncate ${batter.name === inn.striker ? 'font-semibold' : ''}`}>
            {batter.name}
            {batter.name === inn.striker && <span className="text-sm font-normal text-muted"> on strike</span>}
          </dt>
          <dd className="shrink-0 tabular-nums">{battingFigures(batter)}</dd>
        </div>
      ))}
      {bowler && (
        <div className="flex items-baseline justify-between gap-3">
          <dt className="truncate">
            {bowler.name} <span className="text-sm text-muted">bowling</span>
          </dt>
          <dd className="shrink-0 tabular-nums">
            <Big>
              {bowler.wickets}/{bowler.runs}
            </Big>{' '}
            <span className="text-sm text-muted">in {formatOvers(bowler.balls)}</span>
          </dd>
        </div>
      )}
    </dl>
  );
}

const Big = ({ children }: { children: ReactNode }) => <span className="font-score text-2xl leading-none font-semibold">{children}</span>;

const battingFigures = ({ runs, balls }: BatterLine) => (
  <>
    <Big>{runs}</Big> <span className="text-sm text-muted">off {balls}</span>
  </>
);
