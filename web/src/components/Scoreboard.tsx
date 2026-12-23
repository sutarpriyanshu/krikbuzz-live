import { currentInnings, formatOvers, runRate } from '@cricket/scoring';
import { BALLS_PER_OVER, OVERS, type Innings } from '@cricket/types';
import { Fragment, useEffect, useRef } from 'react';
import type { Chances } from '../feed/chances';
import { plural } from '../feed/describe';
import type { Ball, LiveData } from '../feed/types';
import { BallChip } from './BallChip';
import { Crest } from './Crest';
import { Figure } from './Figure';
import { Moment } from './Moment';
import { ScoreRow, ScoreTable } from './ScoreTable';
import { ChanceBar } from './WinChance';

const LATEST = 18;

export function Scoreboard({ data, chances }: { data: LiveData; chances: Chances | null }) {
  const { state, balls, previousResult } = data;
  const inn = currentInnings(state);
  const first = inn.number === 2 ? state.innings[0]! : null;
  const ballsLeft = OVERS * BALLS_PER_OVER - inn.balls;
  const needed = inn.target === null ? null : inn.target - inn.runs;

  return (
    <section aria-label="Scoreboard" className="relative overflow-hidden border-b border-line">
      <Moment ball={balls.at(-1)} />
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-x-12 gap-y-5 px-4 pt-4 pb-5 md:grid-cols-2 md:px-8 md:pt-7 md:pb-8">
        <div className="min-w-0">
          <p className="flex min-h-8 items-center gap-3 text-muted">
            {first ? (
              <>
                <Crest team={first.battingTeam} className="size-8" />
                <span className="flex-1 font-semibold">{first.battingTeam}</span>
                <span className="text-lg tabular-nums">
                  {first.runs}/{first.wickets} <span className="text-sm">({formatOvers(first.balls)})</span>
                </span>
              </>
            ) : (
              `Batting first against ${inn.bowlingTeam}`
            )}
          </p>
          <div className="mt-3 flex items-center gap-3">
            <Crest team={inn.battingTeam} className="size-8 md:size-11" />
            <h2 className="min-w-0 flex-1 text-lg leading-tight font-bold md:text-2xl">{inn.battingTeam}</h2>
            <p className="font-display text-5xl leading-none tabular-nums md:text-7xl">
              <span key={inn.runs} className="inline-block origin-bottom animate-bump">
                {inn.runs}
              </span>
              /{inn.wickets}
            </p>
          </div>
          <p className="mt-3 min-h-7 text-lg font-bold">
            {state.result ?? (needed !== null ? `Need ${needed} from ${plural(ballsLeft, 'ball')}` : chances?.projected ? `Heading for about ${chances.projected}` : 'Innings 1 of 2')}
          </p>
          <dl className="mt-3 grid grid-cols-4 gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 md:px-4">
            <Figure name="Overs">{formatOvers(inn.balls)}</Figure>
            <Figure name="Run rate">{runRate(inn.runs, inn.balls).toFixed(2)}</Figure>
            <Figure name={needed === null ? 'Extras' : 'Needed'}>{needed === null ? extrasOf(inn) : ballsLeft > 0 ? runRate(Math.max(0, needed), ballsLeft).toFixed(2) : '–'}</Figure>
            <Figure name="Stand">{inn.partnership.runs}</Figure>
          </dl>
          <div className="mt-4">
            <ChanceBar fixture={state.fixture} chance={chances?.now ?? null} />
          </div>
        </div>
        <div className="min-w-0">
          <LatestBalls balls={balls} />
          {!inn.closed && <AtTheCrease inn={inn} />}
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
    <div ref={row} tabIndex={0} role="group" aria-label="Latest balls" className="flex min-h-8 items-center gap-1.5 overflow-x-auto">
      {shown.map((ball, i) => (
        <Fragment key={ball.seq}>
          {i > 0 && shown[i - 1]!.over !== ball.over && <span className="h-5 w-px shrink-0 bg-muted" />}
          <BallChip ball={ball} />
        </Fragment>
      ))}
    </div>
  );
}

function AtTheCrease({ inn }: { inn: Innings }) {
  const batters = inn.batting.filter((b) => b.status === 'batting');
  const bowler = inn.bowling.find((b) => b.name === (inn.bowler ?? inn.lastBowler));
  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-line bg-surface">
      <ScoreTable label="At the crease" columns={['Batter', 'Runs', 'Balls', '4s', '6s', 'Rate']}>
        {batters.map((b) => (
          <ScoreRow
            key={b.name}
            title={
              b.name === inn.striker ? (
                <span className="relative font-bold">
                  {b.name}
                  <span aria-hidden="true" className="absolute top-1/2 -left-2.5 size-1.5 -translate-y-1/2 rounded-full bg-accent" />
                  <span className="sr-only"> on strike</span>
                </span>
              ) : (
                b.name
              )
            }
            cells={[b.runs, b.balls, b.fours, b.sixes, b.balls ? ((b.runs / b.balls) * 100).toFixed(0) : '0']}
          />
        ))}
      </ScoreTable>
      {bowler && (
        <ScoreTable label="Bowling now" columns={['Bowler', 'Overs', 'Mdns', 'Runs', 'Wkts', 'Econ']}>
          <ScoreRow title={bowler.name} cells={[formatOvers(bowler.balls), bowler.maidens, bowler.runs, bowler.wickets, runRate(bowler.runs, bowler.balls).toFixed(1)]} />
        </ScoreTable>
      )}
    </div>
  );
}
