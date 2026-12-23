import { currentInnings, formatOvers } from '@cricket/scoring';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { plural } from '../feed/describe';
import { MatchFeed } from '../feed/MatchFeed';
import type { CatchUp, FeedSnapshot } from '../feed/types';
import type { Account } from './Account';
import { AdminPanel } from './AdminPanel';
import { Announcer } from './Announcer';
import { AppExtras } from './AppExtras';
import { AskPanel, useAsk } from './AskPanel';
import { BallFeed } from './BallFeed';
import { ChatPanel } from './ChatPanel';
import { LeaderboardPanel } from './LeaderboardPanel';
import { PredictionCard } from './PredictionCard';
import { Scoreboard } from './Scoreboard';
import { Scorecard } from './Scorecard';
import { Tabs } from './Tabs';

export function MatchScreen({ matchId, account }: { matchId: string; account: Account }) {
  const [feed] = useState(() => new MatchFeed(matchId));
  const { status, error, connection, data, catchUp, leaderboard, chat, summary } = useSyncExternalStore(feed.subscribe, feed.getSnapshot);

  const asking = useAsk(matchId);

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
        <button onClick={feed.retry} className="mt-4 rounded-lg bg-board px-5 py-2.5 font-medium text-board-ink">
          Try again
        </button>
      </div>
    );
  }
  if (!data) return <Skeleton />;

  return (
    <div className="md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-start md:gap-4">
      <div className="md:sticky md:top-4">
        <ConnectionNote connection={connection} lastBallAt={data.balls.at(-1)?.bowledAt} />
        <Scoreboard data={data} />
        {catchUp && <CatchUpCard catchUp={catchUp} onDismiss={feed.dismissCatchUp} />}
        <PredictionCard matchId={matchId} state={data.state} loop={data.loop} account={account} isOffline={connection === 'offline'} />
        <AppExtras matchId={matchId} />
      </div>
      <div className="bg-surface md:rounded-xl">
        <Tabs
          label="Match details"
          tabs={[
            { name: 'Ball by ball', content: <BallFeed key={data.loop} balls={data.balls} summary={summary} /> },
            { name: 'Scorecard', content: <Scorecard state={data.state} /> },
            {
              name: 'Leaderboard',
              content: <LeaderboardPanel matchId={matchId} loop={data.loop} pushed={leaderboard} userId={account.user?.id} />,
            },
            { name: 'Ask', content: <AskPanel {...asking} /> },
            {
              name: 'Chat',
              content: (
                <ChatPanel
                  matchId={matchId}
                  messages={chat}
                  addMessages={feed.addChat}
                  loadMessages={feed.loadChat}
                  connection={connection}
                  account={account}
                />
              ),
            },
            ...(account.user?.role === 'admin' ? [{ name: 'Admin', content: <AdminPanel matchId={matchId} /> }] : []),
          ]}
        />
      </div>
      <Announcer latest={data.balls.at(-1)} />
    </div>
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
        <p className="border-b border-line bg-surface px-4 py-2 text-sm font-medium md:mb-2 md:rounded-xl md:border">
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
    <div role="status" className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2 text-sm md:mt-2 md:rounded-xl md:border">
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
    <div role="status" className="md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-4">
      <span className="sr-only">Loading the match</span>
      <div className="h-80 animate-pulse bg-board/80 md:rounded-xl" />
      <div className="space-y-3 bg-surface p-4 md:rounded-xl">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-9 animate-pulse rounded-lg bg-page" />
        ))}
      </div>
    </div>
  );
}
