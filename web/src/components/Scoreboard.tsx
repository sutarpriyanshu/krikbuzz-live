import { currentInnings, formatOvers, runRate } from '@cricket/scoring';
import { BALLS_PER_OVER, OVERS, type Innings } from '@cricket/types';
import { percent } from '@cricket/forecast';
import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import { groundLink } from '../app/route';
import { useTheme } from '../app/theme';
import { groundOf, pictureOf, placeOf } from '../app/venues';
import type { Chances } from '../feed/chances';
import { CentreLink } from '../centre/CentreLink';
import { plural, shortName } from '../feed/describe';
import type { Ball, LiveData } from '../feed/types';
import { BallChip } from './BallChip';
import { Crest } from './Crest';
import { Moment } from './Moment';

const LATEST = 18;

export function Scoreboard({ matchId, data, chances }: { matchId: string; data: LiveData; chances: Chances | null }) {
  const { state, balls } = data;
  const [board, isPast] = useIsPast();
  const inn = currentInnings(state);
  const first = inn.number === 2 ? state.innings[0]! : null;
  const ballsLeft = OVERS * BALLS_PER_OVER - inn.balls;
  const needed = inn.target === null ? null : inn.target - inn.runs;
  const score = `${inn.runs}/${inn.wickets}`;
  const rates = [
    ['overs', formatOvers(inn.balls)],
    ['an over', runRate(inn.runs, inn.balls).toFixed(2)],
    needed === null ? ['extras', extrasOf(inn)] : ['needed', ballsLeft > 0 ? runRate(Math.max(0, needed), ballsLeft).toFixed(2) : '–'],
  ] as const;
  const story = state.result ?? (needed !== null ? `Need ${needed} from ${plural(ballsLeft, 'ball')}` : chances?.projected ? `Heading for about ${chances.projected}` : 'Innings 1 of 2');

  const ground = groundOf(state.fixture);
  const theme = useTheme();
  return (
    <>
    {isPast && <MiniScore inn={inn} story={story} />}
    <section ref={board} aria-label="Scoreboard" className="relative isolate overflow-hidden md:pb-6">
      {/* The ground, seen from outside. Drawn by the 3D match centre. */}
      <div aria-hidden="true" style={{ '--ground': ground ? `url(${pictureOf(ground.id, theme)})` : 'none' } as CSSProperties} className="absolute inset-x-0 top-0 -z-10 h-46 bg-(image:--ground) mask-b-from-60% bg-size-[auto_10.500rem] bg-top bg-no-repeat md:left-auto md:bg-cover md:bg-center md:h-full md:w-3/5 md:mask-l-from-60% md:mask-b-from-70%" />
      <Moment ball={balls.at(-1)} />
      <div className="mx-auto grid max-w-7xl grid-cols-1 px-4 md:min-h-100 md:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] md:items-end md:gap-12 md:px-8">
        <div className="max-md:pt-25 max-md:text-center md:pt-8">
          <CentreLink matchId={matchId} className="rounded-full! shadow-lg md:mb-10" />
          <div className="mt-3 flex items-center justify-between md:mt-4 gap-2 md:justify-start md:gap-6">
            <Side team={inn.battingTeam} note="Batting" />
            <p className={`font-display leading-[0.85] whitespace-nowrap tabular-nums ${score.length > 5 ? 'text-[min(17vw,5rem)] md:text-[min(9vw,8rem)]' : 'text-[min(20vw,5.500rem)] md:text-[min(11vw,9rem)]'}`}>
              <span key={inn.runs} className="inline-block origin-bottom animate-bump">
                {inn.runs}
              </span>
              <span className="text-muted">/{inn.wickets}</span>
            </p>
            <Side team={inn.bowlingTeam} note={first ? `${first.runs}/${first.wickets}` : 'Bowling'} />
          </div>
          <h2 className="sr-only">
            {inn.battingTeam} batting, {inn.bowlingTeam} bowling
          </h2>
          {ground && (
            <a href={groundLink(ground.id)} className="mt-1 inline-flex min-h-11 md:mt-2 items-center gap-1.5 font-semibold underline decoration-line underline-offset-4 hover:decoration-current md:text-lg">
              <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-accent-text" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M12 21.500c4.500-5 7-8.500 7-12a7 7 0 0 0-14 0c0 3.500 2.500 7 7 12Z" strokeLinejoin="round" />
                <circle cx="12" cy="9.500" r="2.300" />
              </svg>
              {placeOf(ground)}
            </a>
          )}
          <dl className="flex justify-center gap-x-5 md:mt-2 md:justify-start md:text-lg">
            {rates.map(([name, value]) => (
              <div key={name} className="whitespace-nowrap">
                <dt className="sr-only">{name}</dt>
                <dd>
                  <span className="font-bold tabular-nums">{value}</span>
                  <span aria-hidden="true" className="text-muted"> {name}</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-2xl font-bold tracking-tight md:text-3xl">{story}</p>
          <Tug data={data} chances={chances} />
        </div>
        <div className="min-w-0 pt-4 max-md:hidden">
          <InTheMiddle data={data} />
        </div>
      </div>
    </section>
    </>
  );
}

/** Who is batting and bowling, and the latest balls. */
export function InTheMiddle({ data: { state, balls, previousResult } }: { data: LiveData }) {
  const inn = currentInnings(state);
  return (
    <div className="card">
      {!inn.closed && <FaceOff inn={inn} />}
      <LatestBalls balls={balls} />
      <p className="border-t border-line px-4 py-2.5 text-sm text-muted">
        {previousResult && <>Last match: {previousResult}. </>}
        This is a simulation, not a real match.
      </p>
    </div>
  );
}

/** One line at the top of the screen while the scoreboard is out of sight. */
function MiniScore({ inn, story }: { inn: Innings; story: string }) {
  return (
    <button aria-hidden="true" tabIndex={-1} onClick={() => window.scrollTo({ top: 0 })} className="fixed inset-x-0 top-0 z-30 h-11 border-b border-line bg-page">
      <span className="mx-auto flex max-w-7xl items-center gap-2 px-4 md:px-8">
        <Crest team={inn.battingTeam} className="size-6" />
        <span className="font-display text-xl tabular-nums">
          {inn.runs}/{inn.wickets}
        </span>
        <span className="text-sm text-muted tabular-nums">{formatOvers(inn.balls)} ov</span>
        <span className="ml-auto truncate text-sm font-semibold">{story}</span>
      </span>
    </button>
  );
}

/** Whether an element has scrolled past the top of the screen. */
function useIsPast() {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [isPast, setIsPast] = useState(false);
  useEffect(() => {
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setIsPast(!entry!.isIntersecting && entry!.boundingClientRect.top < 0), { rootMargin: '-44px 0px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, isPast] as const;
}

function Side({ team, note }: { team: string; note: string }) {
  return (
    <p className="grid w-19 shrink-0 justify-items-center text-center leading-tight font-bold md:w-24 md:text-lg">
      <Crest team={team} className="mb-1.5 size-11 md:size-14" />
      <span className="max-w-full truncate">{shortName(team)}</span>
      <span className="text-sm font-medium text-muted tabular-nums">{note}</span>
    </p>
  );
}

/** Who is winning: the two sides pull a bar towards themselves. */
function Tug({ data, chances }: { data: LiveData; chances: Chances | null }) {
  const { battingFirst, bowlingFirst } = data.state.fixture;
  const chance = chances ? percent(chances.now) : null;
  return (
    <div className="mt-2 md:mt-3 md:max-w-xl">
      <div aria-hidden="true" className="flex h-2.5 gap-1 overflow-hidden rounded-full">
        <span className="rounded-full bg-first transition-[width] duration-700" style={{ width: `${chance ?? 50}%` }} />
        <span className="flex-1 rounded-full bg-second" />
      </div>
      <p className="mt-1.5 flex justify-between text-sm text-muted">
        <span>
          {shortName(battingFirst.name)} {chance !== null && <b className="text-ink tabular-nums">{chance}%</b>}
          <span className="sr-only"> to win, </span>
        </span>
        <span>
          {chance !== null && <b className="text-ink tabular-nums">{100 - chance}%</b>} {shortName(bowlingFirst.name)}
        </span>
      </p>
    </div>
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
    <div ref={row} tabIndex={0} role="group" aria-label="Latest balls" className="relative flex min-h-15 items-center gap-1.5 overflow-x-auto border-t border-line px-4">
      {shown.map((ball, i) => (
        <Fragment key={ball.seq}>
          {i > 0 && shown[i - 1]!.over !== ball.over && <span className="mx-1 h-6 w-px shrink-0 bg-muted/60" />}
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
      <div className="grid grid-cols-2 divide-x divide-line py-3.5">
        <div className="min-w-0 px-4">
          {striker && (
            <>
              <p className="text-sm text-muted">On strike</p>
              <p className="truncate font-bold">{striker.name}</p>
              <p className="text-muted">
                <span className="font-display text-3xl text-ink tabular-nums md:text-4xl">{striker.runs}</span> off {striker.balls}
              </p>
            </>
          )}
        </div>
        <div className="min-w-0 px-4 text-right">
          {bowler && (
            <>
              <p className="text-sm text-muted">Bowling</p>
              <p className="truncate font-bold">{bowler.name}</p>
              <p className="text-muted">
                <span className="font-display text-3xl text-ink tabular-nums md:text-4xl">
                  {bowler.wickets}/{bowler.runs}
                </span>{' '}
                in {formatOvers(bowler.balls)}
              </p>
            </>
          )}
        </div>
      </div>
      {partner && (
        <p className="flex justify-between gap-3 border-t border-line px-4 py-2.5 text-sm">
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
