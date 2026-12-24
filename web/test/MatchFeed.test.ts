import { applyDelivery, currentInnings, scoreOf, startMatch, totalRuns } from '@cricket/scoring';
import { nextDelivery } from '@cricket/simulator';
import { fixtureFor } from '@cricket/teams';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchFeed } from '../src/feed/MatchFeed';
import type { Ball } from '../src/feed/types';

/** Enough balls for more than one loop of the demo match. */
function simulate(count: number): Ball[] {
  const balls: Ball[] = [];
  let loop = 1;
  let state = startMatch(fixtureFor(loop));
  while (balls.length < count) {
    if (state.result) state = startMatch(fixtureFor(++loop));
    const delivery = nextDelivery(state, Math.random);
    state = applyDelivery(state, delivery);
    const score = scoreOf(currentInnings(state));
    balls.push({ type: 'ball', matchId: 'demo', seq: balls.length + 1, loop, ...delivery, runs: totalRuns(delivery), score, bowledAt: '', commentary: null });
  }
  return balls;
}

class FakeSocket {
  static all: FakeSocket[] = [];
  static get last() {
    return this.all.at(-1)!;
  }
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  since: number;
  constructor(url: string) {
    this.since = Number(new URL(url).searchParams.get('since'));
    FakeSocket.all.push(this);
  }
  send(...balls: Ball[]) {
    for (const ball of balls) this.onmessage?.({ data: JSON.stringify(ball) });
  }
  sync() {
    this.onmessage?.({ data: JSON.stringify({ type: 'synced' }) });
  }
  close() {}
}

const history = simulate(400);
const upTo = (seq: number) => history.slice(0, seq);
const between = (after: number, seq: number) => history.slice(after, seq);

let bowled: number;
let online: boolean;
let feed: MatchFeed;
let unsubscribe: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  bowled = 20;
  online = true;
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { protocol: 'https:', host: 'example.com' });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('removeEventListener', () => {});
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
  vi.stubGlobal('navigator', { get onLine() { return online; } });
  vi.stubGlobal('fetch', async (path: string) => {
    if (!online) throw new TypeError('Failed to fetch');
    if (path.endsWith('/summary')) return Response.json({ summary: null });
    const { loop } = history[bowled - 1]!;
    const body = path.endsWith('/balls')
      ? { balls: upTo(bowled).filter((b) => b.loop === loop) }
      : { match: { id: 'demo', loop, lastSeq: bowled, fixture: fixtureFor(loop), previousResult: null } };
    return Response.json(body);
  });
  feed = new MatchFeed('demo');
});
afterEach(() => {
  unsubscribe();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const start = async () => {
  unsubscribe = feed.subscribe(() => {});
  await vi.advanceTimersByTimeAsync(0);
};
const data = () => feed.getSnapshot().data!;
const shownScore = () => scoreOf(currentInnings(data().state));

it('loads the match, then follows it live', async () => {
  await start();
  expect(FakeSocket.last.since).toBe(20);
  FakeSocket.last.sync();
  FakeSocket.last.send(history[20]!);
  expect(feed.getSnapshot()).toMatchObject({ status: 'ready', connection: 'live', catchUp: null });
  expect(data().lastSeq).toBe(21);
  expect(shownScore()).toEqual(history[20]!.score);
});

it('reconnects from the last ball it saw and sums up what was missed', async () => {
  await start();
  FakeSocket.last.sync();
  FakeSocket.last.onclose!();
  expect(feed.getSnapshot().connection).toBe('connecting');
  await vi.advanceTimersByTimeAsync(600);

  expect(FakeSocket.all).toHaveLength(2);
  expect(FakeSocket.last.since).toBe(20);
  const missed = between(20, 32);
  FakeSocket.last.send(...missed);
  expect(data().lastSeq).toBe(20);
  FakeSocket.last.sync();
  expect(data().lastSeq).toBe(32);
  expect(feed.getSnapshot()).toMatchObject({
    connection: 'live',
    catchUp: {
      balls: 12,
      runs: missed.reduce((sum, b) => sum + b.runs, 0),
      wickets: missed.filter((b) => b.wicket).length,
    },
  });
});

it('replaces a socket that has gone silent', async () => {
  await start();
  FakeSocket.last.sync();
  await vi.advanceTimersByTimeAsync(11_000);
  expect(FakeSocket.all.length).toBeGreaterThan(1);
});

it('moves on to the next match and keeps the last result', async () => {
  const secondLoop = history.findIndex((b) => b.loop === 2);
  bowled = secondLoop;
  await start();
  const result = data().state.result;
  expect(result).toBeTruthy();
  FakeSocket.last.sync();
  FakeSocket.last.send(history[secondLoop]!);
  expect(data()).toMatchObject({ loop: 2, previousResult: result });
  expect(data().balls).toHaveLength(1);
});

it('ignores repeats, and reloads if balls are missing', async () => {
  await start();
  FakeSocket.last.sync();
  FakeSocket.last.send(history[19]!, history[20]!, history[20]!);
  expect(data().lastSeq).toBe(21);
  bowled = 40;
  FakeSocket.last.send(history[39]!);
  await vi.advanceTimersByTimeAsync(0);
  expect(data().lastSeq).toBe(40);
  expect(shownScore()).toEqual(history[39]!.score);
});

it('keeps the latest leaderboard the server sends', async () => {
  await start();
  FakeSocket.last.sync();
  const board = { type: 'leaderboard', matchId: 'demo', loop: 1, leaderboard: [] };
  FakeSocket.last.onmessage!({ data: JSON.stringify(board) });
  expect(feed.getSnapshot().leaderboard).toEqual(board);
});

it('adds commentary to balls it already shows and to balls being replayed', async () => {
  await start();
  const say = (...seqs: number[]) =>
    FakeSocket.last.onmessage!({ data: JSON.stringify({ type: 'commentary', lines: seqs.map((seq) => ({ seq, text: `Line ${seq}` })) }) });
  FakeSocket.last.send(history[20]!);
  say(20, 21);
  FakeSocket.last.sync();
  expect(data().balls.slice(-2).map((b) => b.commentary)).toEqual(['Line 20', 'Line 21']);
  expect(shownScore()).toEqual(history[20]!.score);
});

it('merges chat from the socket and the history without repeats', async () => {
  await start();
  const message = (id: number) => ({ id, userId: 'u', name: 'Asha', text: `Message ${id}`, sentAt: '' });
  FakeSocket.last.onmessage!({ data: JSON.stringify({ type: 'chat', ...message(3) }) });
  feed.addChat([message(1), message(2), message(3)]);
  expect(feed.getSnapshot().chat.map((m) => m.id)).toEqual([1, 2, 3]);
  FakeSocket.last.onmessage!({ data: JSON.stringify({ type: 'chat_removed', id: 2 }) });
  expect(feed.getSnapshot().chat.map((m) => m.id)).toEqual([1, 3]);
});

it('drops chat that was removed while disconnected', async () => {
  await start();
  const message = (id: number) => ({ id, userId: 'u', name: 'Asha', text: `Message ${id}`, sentAt: '' });
  feed.addChat([1, 5, 6, 7].map(message));
  vi.stubGlobal('fetch', async () => {
    // Arrives over the socket while the history is on its way.
    feed.addChat([message(9)]);
    return Response.json({ messages: [message(5), message(6), message(8)] });
  });
  await feed.loadChat();
  expect(feed.getSnapshot().chat.map((m) => m.id)).toEqual([1, 5, 6, 8, 9]);
});

it('reports a failed first load and recovers on retry', async () => {
  online = false;
  await start();
  expect(feed.getSnapshot()).toMatchObject({ status: 'error', error: expect.stringContaining('connection') });
  online = true;
  feed.retry();
  await vi.advanceTimersByTimeAsync(0);
  expect(feed.getSnapshot().status).toBe('ready');
});

describe('opening without a connection', () => {
  const reopen = async () => {
    unsubscribe();
    feed = new MatchFeed('demo');
    await start();
  };

  it('shows the last scorecard this phone saw, then catches up', async () => {
    await start();
    FakeSocket.last.sync();
    FakeSocket.last.send(...between(20, 25));
    online = false;
    await reopen();
    expect(feed.getSnapshot()).toMatchObject({ status: 'ready', connection: 'offline' });
    expect(shownScore()).toEqual(history[24]!.score);

    online = true;
    bowled = 40;
    await vi.advanceTimersByTimeAsync(10_000);
    FakeSocket.last.sync();
    expect(feed.getSnapshot().connection).toBe('live');
    expect(shownScore()).toEqual(history[39]!.score);
  });

  it('says so if this phone has never seen the match', async () => {
    online = false;
    await start();
    expect(feed.getSnapshot()).toMatchObject({ status: 'error', data: null });
  });

  it('shows the saved scorecard while a slow connection loads the match', async () => {
    await start();
    unsubscribe();
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    await reopen();
    expect(data()).toBeNull();
    await vi.advanceTimersByTimeAsync(3000);
    expect(data().lastSeq).toBe(20);
  });
});

it('stops claiming to reconnect when nothing gets through', async () => {
  await start();
  FakeSocket.last.sync();
  for (let i = 0; i < 3; i++) {
    expect(feed.getSnapshot().connection).not.toBe('offline');
    FakeSocket.last.onclose!();
    await vi.advanceTimersByTimeAsync(5000);
  }
  expect(feed.getSnapshot().connection).toBe('offline');
  FakeSocket.last.sync();
  expect(feed.getSnapshot().connection).toBe('live');
});

it('stays connected quietly once a league match is over', async () => {
  const match = history.filter(({ loop }) => loop === 1);
  vi.stubGlobal('fetch', async (path: string) => {
    if (path.endsWith('/summary')) return Response.json({ summary: null });
    if (path.endsWith('/balls')) return Response.json({ balls: match });
    return Response.json({ match: { id: 'super-1-01', isOnce: true, loop: 1, lastSeq: match.length, fixture: fixtureFor(1), previousResult: null } });
  });
  feed = new MatchFeed('super-1-01');
  await start();
  FakeSocket.last.sync();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(data().state.result).not.toBeNull();
  expect(FakeSocket.all).toHaveLength(1);
  expect(feed.getSnapshot().connection).toBe('live');
});
