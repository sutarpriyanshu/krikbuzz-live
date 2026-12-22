import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BallMessage } from '../src/match/service.js';
import { Hub, type Connection } from '../src/realtime/hub.js';

const ball = (seq: number, loop = 1) => ({ type: 'ball', matchId: 'demo', seq, loop }) as BallMessage;

/** Stands in for Postgres. */
let stored: BallMessage[];
let load: ReturnType<typeof vi.fn>;
let hub: Hub;

beforeEach(() => {
  vi.useFakeTimers();
  stored = [ball(1), ball(2), ball(3)];
  load = vi.fn(async (_: string, since: number) => ({ balls: stored.filter((b) => b.seq > since) }));
  hub = new Hub(load as never, (error) => {
    throw error;
  });
});
afterEach(() => {
  hub.close();
  vi.useRealTimers();
});

async function join(since?: number) {
  const messages: { type: string; seq: number; replayed: number }[] = [];
  const client = {
    bufferedAmount: 0,
    send: (data: string) => messages.push(JSON.parse(data)),
    terminate: vi.fn(),
  } satisfies Connection;
  (await hub.open('demo')).join(client, since);
  const seqs = () => messages.filter((m) => m.type === 'ball').map((m) => m.seq);
  return { client, messages, seqs };
}

async function bowl(seq: number, options: { lost?: boolean; loop?: number } = {}) {
  const next = ball(seq, options.loop);
  stored.push(next);
  if (!options.lost) hub.receive(next);
  await vi.advanceTimersByTimeAsync(0);
}

describe('hub', () => {
  it('replays missed balls, then says it is up to date, then goes live', async () => {
    const { messages, seqs } = await join(1);
    await bowl(4);
    expect(messages.map((m) => m.type)).toEqual(['ball', 'ball', 'synced', 'ball']);
    expect(messages[2]).toMatchObject({ replayed: 2 });
    expect(seqs()).toEqual([2, 3, 4]);
  });

  it('sends only live balls to a client that gives no since', async () => {
    const { seqs } = await join();
    await bowl(4);
    expect(seqs()).toEqual([4]);
  });

  it('loses nothing bowled while the match is still loading', async () => {
    const joining = join(0);
    hub.receive(ball(4));
    stored.push(ball(4));
    const { seqs } = await joining;
    await vi.advanceTimersByTimeAsync(0);
    expect(seqs()).toEqual([1, 2, 3, 4]);
  });

  it('fetches a ball that was lost on the way, in order', async () => {
    const { seqs } = await join(3);
    await bowl(4, { lost: true });
    await bowl(5);
    expect(seqs()).toEqual([4, 5]);
  });

  it('recovers when every message is lost', async () => {
    const { seqs } = await join(3);
    await bowl(4, { lost: true });
    await vi.advanceTimersByTimeAsync(5000);
    expect(seqs()).toEqual([4]);
  });

  it('ignores repeats and late arrivals', async () => {
    const { seqs } = await join(3);
    stored.push(ball(4), ball(5));
    hub.receive(ball(5));
    hub.receive(ball(4));
    hub.receive(ball(5));
    await vi.advanceTimersByTimeAsync(0);
    expect(seqs()).toEqual([4, 5]);
  });

  it('answers reconnects from memory, keeping the previous loop only', async () => {
    await join();
    await bowl(4, { loop: 2 });
    await bowl(5, { loop: 3 });
    load.mockClear();
    expect((await join(0)).seqs()).toEqual([4, 5]);
    expect(load).not.toHaveBeenCalled();
  });

  it('sends a leaderboard after the ball that ended the over', async () => {
    const { messages } = await join(3);
    hub.receive(ball(4));
    hub.receive({ type: 'leaderboard', matchId: 'demo', loop: 1, leaderboard: [] });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages.map((m) => m.type)).toEqual(['synced', 'ball', 'leaderboard']);
  });

  it('adds commentary to the balls it replays', async () => {
    const { messages } = await join();
    hub.receive({ type: 'commentary', matchId: 'demo', lines: [{ seq: 2, text: 'Lovely.' }] });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages.at(-1)).toMatchObject({ type: 'commentary' });
    expect((await join(1)).messages[0]).toMatchObject({ seq: 2, commentary: 'Lovely.' });
  });

  it('cuts off a client that has stopped reading', async () => {
    const { client, seqs } = await join();
    client.bufferedAmount = 2_000_000;
    await bowl(4);
    expect(client.terminate).toHaveBeenCalled();
    expect(seqs()).toEqual([]);
  });
});
