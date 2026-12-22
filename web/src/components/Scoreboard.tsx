import { currentInnings, formatOvers, runRate } from '@cricket/scoring';
import { BALLS_PER_OVER, OVERS, type BatterLine, type Innings } from '@cricket/types';
import { useEffect, useRef } from 'react';
import { plural } from '../feed/describe';
import type { LiveData } from '../feed/types';
import { BallChip } from './BallChip';

export function Scoreboard({ data }: { data: LiveData }) {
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
    <section aria-label="Scoreboard" className="on-board bg-board px-4 pb-4 pt-3 text-board-ink md:rounded-xl">
      {first && (
        <p className="text-sm text-board-muted">
          {first.battingTeam} made {first.runs}/{first.wickets} in {formatOvers(first.balls)} overs
        </p>
      )}
      <h2 className="mt-1 font-semibold">{inn.battingTeam}</h2>
      <div className="flex items-end justify-between gap-3">
        <p className="font-score text-7xl font-semibold leading-[0.95] tabular-nums">
          {inn.runs}
          <span className="text-board-muted">/{inn.wickets}</span>
        </p>
        <dl className="grid grid-cols-[auto_auto] items-baseline gap-x-2 pb-1 text-right">
          <dt className="text-sm text-board-muted">Overs</dt>
          <dd className="font-score text-2xl font-medium tabular-nums">{formatOvers(inn.balls)}</dd>
          <dt className="text-sm text-board-muted">Run rate</dt>
          <dd className="font-score text-2xl font-medium tabular-nums">{runRate(inn.runs, inn.balls).toFixed(2)}</dd>
        </dl>
      </div>
      <p className="mt-1 min-h-6 font-medium">{state.result ?? chaseText(inn) ?? `Innings 1 of 2, against ${inn.bowlingTeam}`}</p>

      <div className="mt-3 flex min-h-9 items-center gap-2.5">
        <span className="shrink-0 text-sm text-board-muted">This over</span>
        <div ref={overRow} tabIndex={thisOver.length > 6 ? 0 : undefined} className="flex gap-1.5 overflow-x-auto">
          {thisOver.map((ball) => (
            <BallChip key={ball.seq} ball={ball} />
          ))}
        </div>
      </div>

      {!inn.closed && <AtTheCrease inn={inn} />}
      {previousResult && (
        <p className="mt-3 border-t border-board-ink/20 pt-3 text-sm text-board-muted">Last match: {previousResult}</p>
      )}
    </section>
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
    <dl className="mt-3 grid gap-1 border-t border-board-ink/20 pt-3 text-sm">
      {batters.map((batter) => (
        <div key={batter.name} className="flex justify-between gap-3">
          <dt className="truncate">
            {batter.name}
            {batter.name === inn.striker && <span className="text-board-muted"> on strike</span>}
          </dt>
          <dd className="shrink-0 tabular-nums">{battingFigures(batter)}</dd>
        </div>
      ))}
      {bowler && (
        <div className="flex justify-between gap-3">
          <dt className="truncate">
            {bowler.name} <span className="text-board-muted">bowling</span>
          </dt>
          <dd className="shrink-0 tabular-nums">
            {bowler.wickets}/{bowler.runs} <span className="text-board-muted">in {formatOvers(bowler.balls)}</span>
          </dd>
        </div>
      )}
    </dl>
  );
}

const battingFigures = ({ runs, balls }: BatterLine) => (
  <>
    {runs} <span className="text-board-muted">off {balls}</span>
  </>
);
