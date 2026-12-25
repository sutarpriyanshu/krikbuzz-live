import { percent } from '@cricket/forecast';
import { currentInnings, formatOvers } from '@cricket/scoring';
import { BALLS_PER_OVER, OVERS, type Innings } from '@cricket/types';
import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { liveLink, superLeagueLink } from '../app/route';
import { codeOfTeam } from '../app/teams';
import { groundOf, placeOf } from '../app/venues';
import { LogInDialog, type Account } from '../components/Account';
import { Announcer } from '../components/Announcer';
import { AskPanel, useAsk } from '../components/AskPanel';
import { BallChip } from '../components/BallChip';
import { BallFeed } from '../components/BallFeed';
import { Analysis, RunsPerOver } from '../components/Charts';
import { ChatPanel } from '../components/ChatPanel';
import { Boundary } from '../components/Boundary';
import { Crest } from '../components/Crest';
import { LeaderboardPanel } from '../components/LeaderboardPanel';
import { SECTIONS, type SectionName } from '../components/sections';
import { PredictionCard } from '../components/PredictionCard';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { Scorecard } from '../components/Scorecard';
import { momentOf, WhatIfDialog, type Moment } from '../components/WhatIf';
import { WinChance } from '../components/WinChance';
import { useChances, type Chances } from '../feed/chances';
import { outcomeOf, plural, shortName, toneOf } from '../feed/describe';
import { MatchFeed } from '../feed/MatchFeed';
import type { Ball, LiveData } from '../feed/types';
import type { CameraName } from './scene/Stadium';
import { fillScreen, leaveFullScreen, useScreenAwake } from './screen';
import { TvView } from './TvView';
import { canSpeak, useCommentary } from './useCommentary';

const Stage = lazy(() => import('./Stage'));

const VIEWS: CameraName[] = ['Auto', 'Bowler', 'Batter', 'Sky', 'Free'];

/** As long as the `welcome` animation in index.css. */
const WELCOME_MS = 4600;

/** The match in a 3D stadium, with everything else about it beside the picture. */
export function CentrePage({ matchId, account }: { matchId: string; account: Account }) {
  const [feed] = useState(() => new MatchFeed(matchId));
  const { status, error, data } = useSyncExternalStore(feed.subscribe, feed.getSnapshot);
  useScreenAwake();
  useEffect(() => leaveFullScreen, []);
  useEffect(() => {
    if (data) document.title = `${data.state.fixture.battingFirst.name} v ${data.state.fixture.bowlingFirst.name}: match centre | Krikbuzz Live`;
  }, [data?.state.fixture]);

  if (data) return <Centre matchId={matchId} account={account} feed={feed} live={data} />;
  return (
    <main className="band grid min-h-dvh place-content-center justify-items-center gap-4 p-6 text-center">
      {status === 'error' ? (
        <div role="alert">
          <h1 className="title">The match didn't load</h1>
          <p className="mt-1">{error}</p>
          <button onClick={feed.retry} className="button mt-4">
            Try again
          </button>
        </div>
      ) : (
        <p role="status" className="font-display text-4xl">
          Opening the gates…
        </p>
      )}
      <a href={liveLink(matchId)} className="font-semibold underline underline-offset-4">
        Back to the match page
      </a>
    </main>
  );
}

function Centre({ matchId, account, feed, live }: { matchId: string; account: Account; feed: MatchFeed; live: LiveData }) {
  const { connection, leaderboard, chat, summary } = useSyncExternalStore(feed.subscribe, feed.getSnapshot);
  const asking = useAsk(matchId);
  /** The match up to the ball that the fan has seen, which is a moment behind the server. */
  const [seen, setSeen] = useState<LiveData | null>(null);
  const [has3d, setHas3d] = useState(true);
  /** The ground whose name has been shown, so that it doesn't come back after a six or a replay. */
  const [welcomed, setWelcomed] = useState<string | null>(null);
  const [camera, setCamera] = useState<CameraName>('Auto');
  const [hasShots, setHasShots] = useState(false);
  const [hasSound, setHasSound] = useState(false);
  const [isTv, setIsTv] = useState(false);
  const [hasVoice, setHasVoice] = useState(true);
  const [replay, setReplay] = useState<Ball | null>(null);
  const [big, setBig] = useState<{ ball: Ball; metres: number | null } | null>(null);
  const [panel, setPanel] = useState<SectionName | null>(() => (matchMedia('(min-width: 1024px), (orientation: portrait)').matches ? 'Score' : null));
  const [moment, setMoment] = useState<Moment | null>(null);
  const isFull = useSyncExternalStore(onFullScreen, () => Boolean(document.fullscreenElement));

  const data = (has3d && seen) || live;
  const chances = useChances(data);
  const call = useCommentary(data, isTv, hasVoice);
  const { state } = data;
  const inn = currentInnings(state);
  const { battingFirst, bowlingFirst } = state.fixture;
  const ground = groundOf(state.fixture);
  const isOpen = has3d && seen !== null;
  useEffect(() => {
    if (!isOpen || !ground) return;
    const timer = setTimeout(() => setWelcomed(ground.id), WELCOME_MS);
    return () => clearTimeout(timer);
  }, [isOpen, ground?.id]);
  const lastBig = data.balls.findLast((ball) => ball.innings === (data.balls.at(-1)?.innings ?? 1) && isBig(ball));
  function look(view: CameraName) {
    setCamera(view);
    // From close by, the lines of all the shots would hide the players.
    if (view !== 'Sky' && view !== 'Free') setHasShots(false);
  }
  function showShots(isOn: boolean) {
    setHasShots(isOn);
    setCamera(isOn ? 'Sky' : 'Auto');
  }
  function showAgain(ball: Ball) {
    look('Auto');
    setBig(null);
    setReplay(ball);
  }
  /** Sound may start only with a tap, and this is one. */
  function openTv() {
    setIsTv(true);
    setHasSound(true);
    setHasVoice(true);
    setHasShots(false);
    if (matchMedia('(pointer: coarse)').matches) void fillScreen();
  }
  function closeTv() {
    setIsTv(false);
    setHasSound(false);
  }
  const lose3d = useCallback(() => {
    setIsTv(false);
    setHas3d(false);
    setPanel((open) => open ?? 'Score');
  }, []);

  const content: Record<SectionName, () => ReactNode> = {
    Score: () => <Scorecard state={state} />,
    Balls: () => <BallFeed key={data.loop} balls={data.balls} summary={summary} onWhatIf={(ball) => setMoment(momentOf(data, ball))} />,
    Chat: () => <ChatPanel matchId={matchId} messages={chat} addMessages={feed.addChat} loadMessages={feed.loadChat} connection={connection} account={account} />,
    Predict: () => (
      <>
        <PredictionCard matchId={matchId} state={live.state} loop={live.loop} account={account} isOffline={connection === 'offline'} isOnce={live.isOnce} />
        <h2 className="title px-4 pt-4">Leaderboard</h2>
        <LeaderboardPanel matchId={matchId} loop={live.loop} pushed={leaderboard} userId={account.user?.id} />
      </>
    ),
    Stats: () => (
      <>
        <WinChance data={data} chances={chances} onWhatIf={(ball) => setMoment(momentOf(data, ball))} />
        <RunsPerOver data={data} />
        <Analysis data={data} />
      </>
    ),
    Ask: () => <AskPanel {...asking} />,
  };

  const soundButton = (
    <button aria-pressed={hasSound} aria-label="Crowd sound" title="Crowd sound" onClick={() => setHasSound(!hasSound)} className={CONTROL}>
      <Icon path={hasSound ? 'M4 9v6h4l5 4V5L8 9zM16 9c1.500 2 1.500 4 0 6M19 7c2.500 3 2.500 7 0 10' : 'M4 9v6h4l5 4V5L8 9zM17 10l4 4M21 10l-4 4'} />
    </button>
  );
  const fullButton = document.fullscreenEnabled && (
    <button aria-pressed={isFull} aria-label="Full screen" title="Full screen" onClick={() => (isFull ? leaveFullScreen() : void fillScreen())} className={CONTROL}>
      <Icon path={isFull ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
    </button>
  );

  return (
    <main className={`fixed inset-0 grid grid-rows-[minmax(0,1fr)] overflow-hidden landscape:grid-cols-[minmax(0,1fr)_auto_auto] ${isTv ? 'portrait:grid-rows-[56.25vw_auto_minmax(0,1fr)]' : 'portrait:grid-rows-[minmax(16rem,46dvh)_auto_minmax(0,1fr)]'}`}>
      <h1 className="sr-only">
        Match centre: {battingFirst.name} against {bowlingFirst.name}
        {ground && ` at ${placeOf(ground)}`}
      </h1>

      <section aria-label="Stadium" className="@container flex min-w-0 flex-col overflow-hidden">
        <div className="band relative min-h-0 flex-1 overflow-hidden">
          {has3d && (
            <Boundary onError={lose3d}>
              <Suspense fallback={null}>
                <Stage
                  live={live}
                  onShow={(shown) => (shown ? setSeen(shown) : lose3d())}
                  onMoment={(ball, metres) => {
                    setBig({ ball, metres });
                    setWelcomed(ground?.id ?? null);
                  }}
                  camera={isTv ? 'TV' : camera}
                  onDrag={() => look('Free')}
                  hasShots={hasShots}
                  hasSound={hasSound}
                  replay={replay}
                  onReplayEnd={() => setReplay(null)}
                />
              </Suspense>
            </Boundary>
          )}
          {!(has3d && seen) && (
            <p role="status" className="band absolute inset-0 grid place-content-center p-6 text-center font-display text-3xl">
              {has3d ? 'Opening the stadium…' : "This browser can't draw the 3D stadium. The match goes on beside it."}
            </p>
          )}

          <div className="pointer-events-none absolute inset-0 flex flex-col">
            {isTv ? (
              <TvView data={data} story={storyOf(data, chances, inn)} call={call} isBehind={connection !== 'live'}>
                <button onClick={closeTv} className={CONTROL}>
                  <Icon path="M15 5l-7 7 7 7" />
                  Leave<span className="@max-md:sr-only"> TV mode</span>
                </button>
                <div className="flex gap-1">
                  {canSpeak && (
                    <button aria-pressed={hasVoice} onClick={() => setHasVoice(!hasVoice)} className={CONTROL}>
                      <Icon path="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5 11a7 7 0 0 0 14 0M12 18v3" />
                      <span className="@max-md:sr-only">Commentary</span>
                    </button>
                  )}
                  {soundButton}
                  {fullButton}
                </div>
              </TvView>
            ) : (
              <div className="flex items-start justify-between gap-2 p-2 [&>*]:pointer-events-auto">
                <a href={liveLink(matchId)} aria-label="Match page" title="Match page" className={CONTROL}>
                  <Icon path="M15 5l-7 7 7 7" />
                </a>
                {has3d && (
                  <div className="flex flex-wrap justify-end gap-1">
                    <button disabled={!isOpen} onClick={openTv} className={`${CONTROL} bg-accent! text-on-accent`}>
                      <Icon path="M3 7h18v12H3zM8 3l4 4 4-4" />
                      TV mode
                    </button>
                    <ThemeSwitch className={CONTROL} />
                    {soundButton}
                    {fullButton}
                  </div>
                )}
              </div>
            )}

            {has3d && seen && ground && ground.id !== welcomed && !replay && !big && (
              // Says where the camera has just flown in.
              <div key={ground.id} aria-hidden="true" className="absolute inset-x-0 top-16 animate-welcome px-4 text-center">
                <p className="mx-auto w-fit rounded-2xl bg-surface/90 px-5 py-2 @md:px-6 @md:py-3">
                  <span className="block font-display text-[clamp(1.25rem,6cqw,3.6rem)] leading-none text-balance">{ground.name}</span>
                  <span className="mt-1 block font-semibold text-muted">
                    {ground.city}, {ground.country}
                  </span>
                </p>
              </div>
            )}
            {replay && (
              <p className="mx-auto rounded-full bg-wicket px-5 py-1 font-display text-lg text-on-wicket">
                Replay, {replay.over}.{replay.ball}
              </p>
            )}
            {big && <BigWord key={big.ball.seq} {...big} isTv={isTv} onEnd={() => setBig(null)} />}

            <div className={isTv ? 'mt-auto mb-24' : 'mt-auto'}>
              {state.result && <Result data={data} />}
              {has3d && !isTv && (
                <div className="flex items-end justify-between gap-2 p-2 [&>*]:pointer-events-auto">
                  <div role="group" aria-label="Camera" className="flex gap-0.5 rounded-lg bg-surface/85">
                    {VIEWS.map((view) => (
                      <button key={view} aria-pressed={camera === view} onClick={() => look(view)} className={`${CONTROL} bg-transparent! aria-pressed:bg-accent! aria-pressed:text-on-accent! max-sm:px-2.5 ${view === 'Free' ? '@max-md:hidden' : ''}`}>
                        {view}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1">
                    <button aria-pressed={hasShots} aria-label="Shots" title="Shots" onClick={() => showShots(!hasShots)} className={CONTROL}>
                      <Icon path="M12 20L4 8M12 20V4M12 20l8-11" />
                    </button>
                    {lastBig && (
                      <button disabled={Boolean(replay)} aria-label={`Replay the ${wordOf(lastBig).toLowerCase()}`} onClick={() => showAgain(lastBig)} className={CONTROL}>
                        <Icon path="M4 5v5h5M4.500 10a8 8 0 1 1-.5 5" />
                        <span className="@max-xl:hidden">Replay</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        {!isTv && <ScoreStrip data={data} chances={chances} inn={inn} isBehind={connection !== 'live'} />}
      </section>

      <nav aria-label="Beside the stadium" className={`flex bg-surface ${isTv ? 'landscape:hidden' : ''} landscape:order-last landscape:w-16 landscape:flex-col landscape:border-l landscape:border-line lg:landscape:w-20`}>
        {SECTIONS.map(({ name, icon }) => (
          <button
            key={name}
            aria-expanded={panel === name}
            aria-controls="centre-panel"
            // In portrait there is always one open, below the stadium.
            onClick={() => setPanel(panel === name && matchMedia('(orientation: landscape)').matches ? null : name)}
            className="group flex min-h-11 flex-1 flex-col items-center justify-center text-sm leading-tight font-bold text-muted -outline-offset-3! hover:text-ink aria-expanded:text-ink lg:landscape:text-base"
          >
            <span className="rounded-full px-3 py-0.5 group-aria-expanded:bg-accent group-aria-expanded:text-on-accent">
              <Icon path={icon} />
            </span>
            {name}
          </button>
        ))}
      </nav>
      <section
        id="centre-panel"
        aria-label={panel ?? 'Details'}
        tabIndex={panel ? 0 : undefined}
        hidden={!panel}
        className={`@container min-h-0 overflow-y-auto overscroll-contain bg-surface ${isTv ? 'landscape:hidden' : ''} -outline-offset-3! landscape:w-80 xl:landscape:w-100`}
      >
        {panel && <h2 className="sr-only">{panel}</h2>}
        {panel && content[panel]()}
      </section>

      {moment && <WhatIfDialog key={moment.ball.seq} matchId={matchId} moment={moment} onClose={() => setMoment(null)} />}
      <LogInDialog {...account} />
      <Announcer latest={data.balls.at(-1)} />
    </main>
  );
}

const CONTROL =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg bg-surface/85 px-3 text-sm font-bold whitespace-nowrap hover:bg-raised disabled:opacity-60 aria-pressed:bg-ink aria-pressed:text-page';

const Icon = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);

const isBig = (ball: Ball) => ['four', 'six', 'wicket'].includes(toneOf(ball));
const wordOf = (ball: Ball) => (ball.wicket ? 'Wicket' : ball.batRuns === 6 ? 'Six' : 'Four');

const onFullScreen = (onChange: () => void) => {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
};

const BIG_SECONDS = 2.6;
const BIG_STYLES = { six: 'bg-accent text-on-accent', four: 'bg-first text-on-first', wicket: 'bg-wicket text-on-wicket' } as Record<string, string>;

/** The word for a boundary or a wicket, over the picture for a moment. */
function BigWord({ ball, metres, isTv, onEnd }: { ball: Ball; metres: number | null; isTv: boolean; onEnd: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onEnd, BIG_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div aria-hidden="true" className="mt-1 ml-4 w-fit animate-slam @3xl:ml-8">
      <p className={`w-fit rounded-2xl px-6 pb-[0.08em] font-display leading-none ${isTv ? 'text-[clamp(2rem,9cqw,6rem)]' : 'text-[clamp(3.5rem,13cqw,9rem)]'} ${BIG_STYLES[toneOf(ball)]}`}>
        {ball.wicket ? 'Out' : wordOf(ball)}
        {metres && <span className="ml-3 text-[0.4em] tabular-nums">{metres} m</span>}
      </p>
      {/* On TV the commentary says it. */}
      {!isTv && (
        <p className="mt-1.5 w-fit rounded-lg bg-surface/90 px-3.5 py-1 font-bold @3xl:text-lg">
          {ball.wicket ? outcomeOf(ball) : ball.striker}
        </p>
      )}
    </div>
  );
}

function Result({ data }: { data: LiveData }) {
  return (
    <div className="pointer-events-auto mx-auto mb-1 flex w-fit max-w-[95%] flex-wrap rounded-2xl items-center justify-center gap-x-4 gap-y-1 bg-ink px-5 py-2 text-center text-page">
      <p className="font-display text-xl @3xl:text-3xl">{data.state.result}</p>
      {data.isOnce ? (
        <a href={superLeagueLink} className="font-bold underline underline-offset-4">
          Table and next matches
        </a>
      ) : (
        <p>The next match starts in a moment.</p>
      )}
    </div>
  );
}

function storyOf({ state }: LiveData, chances: Chances | null, inn: Innings): string {
  if (state.result) return 'Match over';
  if (inn.target !== null) return `Need ${Math.max(0, inn.target - inn.runs)} from ${plural(OVERS * BALLS_PER_OVER - inn.balls, 'ball')}`;
  return chances?.projected ? `Heading for about ${chances.projected}` : 'First innings';
}

/** The bar along the bottom, as on television: score, batters, bowler, this over, and who is winning. */
function ScoreStrip({ data, chances, inn, isBehind }: { data: LiveData; chances: Chances | null; inn: Innings; isBehind: boolean }) {
  const { balls, state } = data;
  const batters = inn.batting.filter(({ status }) => status === 'batting');
  const striker = batters.find(({ name }) => name === inn.striker);
  const partner = batters.find((batter) => batter !== striker);
  const bowler = inn.bowling.find(({ name }) => name === (inn.bowler ?? inn.lastBowler));
  const last = balls.at(-1);
  const over = last ? balls.filter((ball) => ball.innings === last.innings && ball.over === last.over) : [];
  const { battingFirst, bowlingFirst } = state.fixture;
  const chance = chances && percent(chances.now);
  const story = storyOf(data, chances, inn);

  return (
    <section aria-label="Live score" className="bg-surface">
      {isBehind && <p className="bg-ink px-3 py-1 text-center text-sm font-bold text-page">Reconnecting. This score may be a little old.</p>}
      <div className="flex items-stretch">
        <div className="flex shrink-0 items-center gap-2 py-2 pr-4 pl-3 @3xl:gap-3 @3xl:pr-6">
          <Crest team={inn.battingTeam} className="size-8 @3xl:size-11" />
          <div className="leading-none">
            <p className="font-display text-[1.75rem] leading-none tabular-nums @3xl:text-4xl">
              <span key={inn.runs} className="inline-block origin-bottom animate-bump">
                {inn.runs}
              </span>
              /{inn.wickets}
            </p>
            <p className="mt-0.5 text-sm font-bold whitespace-nowrap tabular-nums">
              <abbr title={inn.battingTeam} className="no-underline">
                {codeOfTeam(inn.battingTeam)}
              </abbr>{' '}
              {formatOvers(inn.balls)} ov
            </p>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-x-4 px-1 text-sm leading-snug @3xl:gap-x-6 @3xl:text-base">
          <div className="min-w-0">
            {[striker, partner].map(
              (batter, i) =>
                batter && (
                  <div key={i} className={`flex gap-1.5 whitespace-nowrap ${i === 0 ? 'font-bold' : 'text-muted'}`}>
                    <p className="truncate">
                      {shortName(batter.name)}
                      {i === 0 && (
                        <span className="text-accent-text" title="On strike">
                          *
                        </span>
                      )}
                    </p>
                    <p className="ml-auto shrink-0 tabular-nums">
                      {batter.runs} <span className="font-medium text-muted">({batter.balls})</span>
                    </p>
                  </div>
                ),
            )}
          </div>
          {bowler && (
            <div className="hidden min-w-0 whitespace-nowrap @lg:block">
              <p className="truncate font-bold">{shortName(bowler.name)}</p>
              <p className="text-muted tabular-nums">
                {bowler.wickets}/{bowler.runs} <span>({formatOvers(bowler.balls)})</span>
              </p>
            </div>
          )}
        </div>
        <p className="hidden shrink-0 items-center px-3 text-center font-bold @2xl:flex">{story}</p>
        <ul aria-label="This over" className="flex shrink-0 items-center justify-end gap-0.5 pr-3 @max-xs:hidden">
          {over.slice(-9).map((ball, i, all) => (
            <li key={ball.seq} className={i < all.length - 6 ? 'hidden @3xl:block' : i < all.length - 3 ? 'hidden @lg:block' : i < all.length - 2 ? 'hidden @sm:block' : undefined}>
              <BallChip ball={ball} />
            </li>
          ))}
        </ul>
      </div>
      <p className="-mt-1 truncate px-3 pb-0.5 text-center text-sm font-bold @2xl:hidden">{story}</p>
      <div className="flex items-center gap-3 px-3 pb-2 text-sm @3xl:pb-3 @3xl:text-base">
        <span className="whitespace-nowrap tabular-nums">
          {codeOfTeam(battingFirst.name)} {chance !== null && <b>{chance}%</b>}
        </span>
        {/* The two sides pull the bar towards themselves. */}
        <span aria-hidden="true" className="flex h-2 min-w-6 flex-1 gap-1 overflow-hidden rounded-full">
          <span className="rounded-full bg-first transition-[width] duration-700" style={{ width: `${chance ?? 50}%` }} />
          <span className="flex-1 rounded-full bg-second" />
        </span>
        <span className="whitespace-nowrap tabular-nums">
          {chance !== null && <b>{100 - chance}%</b>} {codeOfTeam(bowlingFirst.name)}
        </span>
      </div>
    </section>
  );
}
