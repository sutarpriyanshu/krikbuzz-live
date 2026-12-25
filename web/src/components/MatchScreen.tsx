import { currentInnings, formatOvers } from '@cricket/scoring';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useIsWide } from '../app/wide';
import { plural } from '../feed/describe';
import { MatchFeed } from '../feed/MatchFeed';
import type { Ball, CatchUp, FeedSnapshot, LiveData } from '../feed/types';
import { useChances } from '../feed/chances';
import type { Account } from './Account';
import { AdminPanel } from './AdminPanel';
import { Announcer } from './Announcer';
import { AppExtras } from './AppExtras';
import { AskPanel, useAsk } from './AskPanel';
import { BallFeed } from './BallFeed';
import { ChatPanel } from './ChatPanel';
import { LeaderboardPanel } from './LeaderboardPanel';
import { OnNow } from './OnNow';
import { PredictionCard } from './PredictionCard';
import { InTheMiddle, Scoreboard } from './Scoreboard';
import { Scorecard } from './Scorecard';
import { SECTIONS, type SectionName } from './sections';
import { Tabs } from './Tabs';
import { momentOf, WhatIfDialog, type Moment } from './WhatIf';
import { WinChance } from './WinChance';
import { Analysis, RunsPerOver } from './Charts';

/** Kept while the app is open, so another match opens on the same tab. */
let lastOpen: string = SECTIONS[0].name;

export function MatchScreen({ matchId, account }: { matchId: string; account: Account }) {
  const [feed] = useState(() => new MatchFeed(matchId));
  const { status, error, data } = useSyncExternalStore(feed.subscribe, feed.getSnapshot);

  useEffect(() => {
    if (!data) return;
    const inn = currentInnings(data.state);
    document.title = `${inn.runs}/${inn.wickets} (${formatOvers(inn.balls)}) ${inn.battingTeam} | Krikbuzz Live`;
  }, [data]);

  if (status === 'error') {
    return (
      <div role="alert" className="px-4 py-16 text-center">
        <h2 className="text-lg font-semibold">The match didn't load</h2>
        <p className="mt-1 text-muted">{error}</p>
        <button onClick={feed.retry} className="button mt-4">
          Try again
        </button>
      </div>
    );
  }
  if (!data) return <Skeleton />;

  return (
    <>
      <OnNow current={matchId} />
      <Live matchId={matchId} account={account} feed={feed} data={data} />
    </>
  );
}

function Live({ matchId, account, feed, data }: { matchId: string; account: Account; feed: MatchFeed; data: LiveData }) {
  const { connection, catchUp, leaderboard, chat, summary } = useSyncExternalStore(feed.subscribe, feed.getSnapshot);
  const asking = useAsk(matchId);
  const chances = useChances(data);
  const isWide = useIsWide();
  const [open, setOpen] = useState(lastOpen);
  const [moment, setMoment] = useState<Moment | null>(null);
  const showWhatIf = (ball: Ball) => setMoment(momentOf(data, ball));

  const newest = chat.at(-1)?.id ?? 0;
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    if (open === 'Chat') setSeen(newest);
  }, [open, newest]);

  const prediction = <PredictionCard matchId={matchId} state={data.state} loop={data.loop} account={account} isOffline={connection === 'offline'} isOnce={data.isOnce} />;
  const chance = <WinChance data={data} chances={chances} onWhatIf={showWhatIf} />;
  const extras = <AppExtras matchId={matchId} />;
  /** On a wide screen, the prediction and the win chance always stand beside the tabs. */
  const content: Record<SectionName, ReactNode> = {
    Balls: (
      <>
        {!isWide && <InTheMiddle data={data} />}
        {!isWide && prediction}
        <div className="card">
          <BallFeed key={data.loop} balls={data.balls} summary={summary} onWhatIf={showWhatIf} />
        </div>
        {!isWide && extras}
      </>
    ),
    Score: (
      <div className="card">
        <Scorecard state={data.state} />
      </div>
    ),
    Stats: (
      <>
        {!isWide && chance}
        <RunsPerOver data={data} />
        <div className="card">
          <Analysis data={data} />
        </div>
      </>
    ),
    Predict: (
      <>
        {!isWide && prediction}
        <section aria-labelledby="leaders-heading" className="card">
          <h2 id="leaders-heading" className="title px-4 pt-4">
            Leaderboard
          </h2>
          <LeaderboardPanel matchId={matchId} loop={data.loop} pushed={leaderboard} userId={account.user?.id} />
        </section>
      </>
    ),
    Chat: (
      <div className="card">
        <ChatPanel matchId={matchId} messages={chat} addMessages={feed.addChat} loadMessages={feed.loadChat} connection={connection} account={account} />
      </div>
    ),
    Ask: (
      <div className="card">
        <AskPanel {...asking} />
      </div>
    ),
  };
  const tabs = [
    ...SECTIONS.map(({ name, icon }) => ({ name, icon, hasNews: name === 'Chat' && open !== 'Chat' && newest > seen, content: <div className="grid grid-cols-1 gap-4 md:gap-6">{content[name]}</div> })),
    ...(account.user?.role === 'admin' ? [{ name: 'Admin', icon: 'M12 3l7 3v5c0 5-3 8-7 10c-4-2-7-5-7-10V6z', content: <div className="card"><AdminPanel matchId={matchId} /></div> }] : []),
  ];

  return (
    <>
      <ConnectionNote connection={connection} lastBallAt={data.balls.at(-1)?.bowledAt} />
      <Scoreboard matchId={matchId} data={data} chances={chances} />
      {catchUp && <CatchUpCard catchUp={catchUp} onDismiss={feed.dismissCatchUp} />}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 px-3 pt-3 pb-4 md:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] md:items-start md:gap-6 md:px-8 md:pb-6">
        <Tabs
          label="Parts of the match"
          tabs={tabs}
          startAt={open}
          onOpen={(name) => {
            lastOpen = name;
            setOpen(name);
          }}
        />
        {isWide && (
          <div className="grid gap-6">
            {prediction}
            {chance}
            {extras}
          </div>
        )}
      </div>
      {moment && <WhatIfDialog key={moment.ball.seq} matchId={matchId} moment={moment} onClose={() => setMoment(null)} />}
      <Announcer latest={data.balls.at(-1)} />
    </>
  );
}

function ConnectionNote({ connection, lastBallAt }: { connection: FeedSnapshot['connection']; lastBallAt: string | undefined }) {
  // A quick reconnect isn't worth mentioning, so wait a moment before showing anything.
  const [visible, setVisible] = useState(false);
  const isLive = connection === 'live';
  useEffect(() => {
    if (isLive) return setVisible(false);
    const timer = setTimeout(() => setVisible(true), 1500);
    return () => clearTimeout(timer);
  }, [isLive]);

  return (
    <div role="status">
      {visible && !isLive && (
        <p className="bg-ink px-4 py-3 text-center font-semibold text-page">
          {connection === 'offline' ? 'No connection. ' : 'Reconnecting. '}
          {lastBallAt ? `This is the score at ${timeOf(lastBallAt)}.` : 'The score will catch up.'}
        </p>
      )}
    </div>
  );
}

/** Just the time for today, and the date as well for a scorecard saved on another day. */
function timeOf(iso: string): string {
  const date = new Date(iso);
  const isToday = date.toDateString() === new Date().toDateString();
  return date.toLocaleString([], { hour: 'numeric', minute: '2-digit', ...(!isToday && { day: 'numeric', month: 'short' }) });
}

function CatchUpCard({ catchUp, onDismiss }: { catchUp: CatchUp; onDismiss: () => void }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 bg-ink px-4 py-2 text-page">
      <p>
        <span className="font-semibold">You missed {plural(catchUp.balls, 'ball')}:</span> {plural(catchUp.runs, 'run')},{' '}
        {plural(catchUp.wickets, 'wicket')}. You're up to date now.
      </p>
      <button onClick={onDismiss} className="-mr-2 shrink-0 rounded-lg px-2 py-2 font-medium underline underline-offset-4">
        Dismiss
      </button>
    </div>
  );
}

function Skeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading the match</span>
      <div className="band h-80 animate-pulse" />
      <div className="mx-auto max-w-7xl space-y-3 px-4 py-6 md:px-8">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-surface" />
        ))}
      </div>
    </div>
  );
}
