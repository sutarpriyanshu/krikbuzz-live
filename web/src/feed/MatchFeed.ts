import { situationOf } from '@cricket/forecast';
import { applyDelivery, startMatch } from '@cricket/scoring';
import { fixtureFor } from '@cricket/teams';
import { request } from '../api';
import { saved } from './saved';
import type { Ball, ChatMessage, FeedSnapshot, InningsSummary, Leaderboard, LiveData, MatchInfo } from './types';

/** A ball is due every 2.5 to 3.5 seconds, so a quiet socket has died without telling us. */
const SILENCE_MS = 10_000;
const MAX_RETRY_MS = 10_000;
/** Browsers often claim to be online when nothing gets through. After this many tries, don't believe it. */
const TRIES_BEFORE_OFFLINE = 3;
const MAX_CHAT = 200;
const SAVE_EVERY_MS = 10_000;
/** After this long without an answer, the saved scorecard is shown while the match loads. */
const SHOW_SAVED_AFTER_MS = 3000;

/** Follows one match: loads it, keeps the socket open, and recovers every ball after a drop. */
export class MatchFeed {
  private snapshot: FeedSnapshot = {
    status: 'loading',
    error: '',
    connection: 'connecting',
    data: null,
    catchUp: null,
    leaderboard: null,
    chat: [],
    summary: null,
  };
  private listeners = new Set<() => void>();
  private socket: WebSocket | null = null;
  private retries = 0;
  private retryTimer = 0;
  private silenceTimer = 0;
  private running = false;
  /** Balls received since the socket opened, until the server says the replay is complete. */
  private replay: Ball[] | null = null;
  private wasLive = false;
  private savedAt = 0;

  constructor(private matchId: string) {}

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.start();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.stop();
    };
  };

  retry = () => void this.load();

  dismissCatchUp = () => this.update({ catchUp: null });

  /** Loads the latest messages, and drops any that were removed while this page was disconnected. */
  loadChat = async () => {
    const before = new Set(this.snapshot.chat.map((message) => message.id));
    const { messages } = await request<{ messages: ChatMessage[] }>(`/api/matches/${this.matchId}/chat`);
    const oldest = messages[0]?.id ?? 0;
    const current = new Set(messages.map((message) => message.id));
    const isRemoved = ({ id }: ChatMessage) => before.has(id) && id >= oldest && !current.has(id);
    this.update({ chat: this.snapshot.chat.filter((message) => !isRemoved(message)) });
    this.addChat(messages);
  };

  /** Merges messages from the socket, the history and the fan's own replies, which can overlap. */
  addChat = (messages: ChatMessage[]) => {
    const byId = new Map([...this.snapshot.chat, ...messages].map((message) => [message.id, message]));
    this.update({ chat: [...byId.values()].sort((a, b) => a.id - b.id).slice(-MAX_CHAT) });
  };

  private start() {
    this.running = true;
    addEventListener('online', this.wake);
    addEventListener('offline', this.onOffline);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    void this.load();
  }

  private stop() {
    this.running = false;
    removeEventListener('online', this.wake);
    removeEventListener('offline', this.onOffline);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.save();
    this.disconnect();
  }

  private async load() {
    this.disconnect();
    if (!this.snapshot.data) this.update({ status: 'loading', connection: 'connecting' });
    const slow = window.setTimeout(this.showSaved, SHOW_SAVED_AFTER_MS);
    try {
      const path = `/api/matches/${this.matchId}`;
      // Balls are read second, so they always reach at least as far as the match details.
      const { match } = await request<{ match: MatchInfo }>(path);
      const { balls } = await request<{ balls: Ball[] }>(`${path}/balls`);
      if (!this.running) return;
      this.update({ status: 'ready', data: buildData(match, balls) });
      this.connect();
    } catch (error) {
      if (!this.running) return;
      this.showSaved();
      if (this.snapshot.data) this.scheduleReconnect(() => this.load());
      else this.update({ status: 'error', error: (error as Error).message });
    } finally {
      clearTimeout(slow);
    }
  }

  /** Without a connection, a fan still gets the last scorecard this phone saw. */
  private showSaved = () => {
    if (!this.running || this.snapshot.data) return;
    const match = saved.read(this.matchId);
    if (match) this.update({ status: 'ready', ...match });
  };

  private save() {
    const { data, summary } = this.snapshot;
    if (!data) return;
    this.savedAt = Date.now();
    saved.write(this.matchId, { data, summary });
  }

  private connect = () => {
    this.disconnect();
    const { data } = this.snapshot;
    if (!this.running || !data) return;
    const { protocol, host } = location;
    const url = `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws?matchId=${this.matchId}&since=${data.lastSeq}`;
    const socket = new WebSocket(url);
    this.socket = socket;
    this.replay = [];
    this.showConnecting();
    this.watchForSilence();

    socket.onmessage = ({ data: raw }) => {
      this.watchForSilence();
      const message = JSON.parse(raw as string);
      if (message.type === 'ball') this.receive(message as Ball);
      if (message.type === 'commentary') this.addCommentary(message.lines as { seq: number; text: string }[]);
      if (message.type === 'summary') this.update({ summary: message.summary as InningsSummary });
      if (message.type === 'leaderboard') this.update({ leaderboard: message as Leaderboard });
      if (message.type === 'chat') this.addChat([message as ChatMessage]);
      if (message.type === 'chat_removed') this.update({ chat: this.snapshot.chat.filter((m) => m.id !== message.id) });
      if (message.type === 'synced') this.finishReplay();
    };
    socket.onclose = () => {
      this.socket = null;
      this.scheduleReconnect(this.connect);
    };
  };

  private receive(ball: Ball) {
    if (this.replay) this.replay.push(ball);
    else this.apply([ball]);
  }

  private finishReplay() {
    const missed = this.replay ?? [];
    this.replay = null;
    this.retries = 0;
    if (!this.apply(missed)) return;
    const catchUp =
      this.wasLive && missed.length > 1
        ? {
            balls: missed.length,
            runs: missed.reduce((total, ball) => total + ball.runs, 0),
            wickets: missed.filter((ball) => ball.wicket).length,
          }
        : this.snapshot.catchUp;
    this.wasLive = true;
    this.update({ connection: 'live', catchUp });
    void this.loadSummary();
  }

  private addCommentary(lines: { seq: number; text: string }[]) {
    const bySeq = new Map(lines.map(({ seq, text }) => [seq, text]));
    const annotate = (ball: Ball) => (bySeq.has(ball.seq) ? { ...ball, commentary: bySeq.get(ball.seq)! } : ball);
    // During a replay the balls may not have been added yet.
    if (this.replay) this.replay = this.replay.map(annotate);
    const { data } = this.snapshot;
    if (data) this.update({ data: { ...data, balls: data.balls.map(annotate) } });
  }

  /** A recap sent while this page was away isn't replayed, so ask for the latest one. */
  private async loadSummary() {
    try {
      const { summary } = await request<{ summary: InningsSummary | null }>(`/api/matches/${this.matchId}/summary`);
      if (summary) this.update({ summary });
    } catch {
      // The recap is an extra. The match goes on without it.
    }
  }

  /** Adds balls in order. Returns false if they don't follow on, in which case the match is reloaded. */
  private apply(balls: Ball[]): boolean {
    try {
      const data = balls.reduce(addBall, this.snapshot.data!);
      if (data !== this.snapshot.data) this.update({ data });
      if (Date.now() - this.savedAt > SAVE_EVERY_MS) this.save();
      return true;
    } catch {
      void this.load();
      return false;
    }
  }

  private showConnecting() {
    const isOffline = !navigator.onLine || this.retries >= TRIES_BEFORE_OFFLINE;
    this.update({ connection: isOffline ? 'offline' : 'connecting' });
  }

  private scheduleReconnect(action: () => void) {
    if (!this.running) return;
    this.disconnect();
    this.showConnecting();
    // The random part stops every fan from reconnecting at the same moment after an outage.
    const delay = Math.min(500 * 2 ** this.retries++, MAX_RETRY_MS) * (0.5 + Math.random() / 2);
    this.retryTimer = window.setTimeout(action, delay);
  }

  private wake = () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine || this.socket) return;
    this.retries = 0;
    if (this.snapshot.data) this.connect();
    else if (this.snapshot.status === 'error') void this.load();
  };

  private onVisibilityChange = () => {
    // A phone may close a hidden app at any moment, without another chance to save.
    if (document.visibilityState === 'hidden') this.save();
    else this.wake();
  };

  private onOffline = () => {
    this.save();
    if (this.snapshot.data) this.scheduleReconnect(this.connect);
  };

  private watchForSilence() {
    clearTimeout(this.silenceTimer);
    const { data } = this.snapshot;
    // Nothing more comes from a league match that is over, except the odd chat message.
    if (data?.isOnce && data.state.result) return;
    this.silenceTimer = window.setTimeout(() => this.scheduleReconnect(this.connect), SILENCE_MS);
  }

  private disconnect() {
    clearTimeout(this.retryTimer);
    clearTimeout(this.silenceTimer);
    this.replay = null;
    if (!this.socket) return;
    this.socket.onclose = null;
    this.socket.onmessage = null;
    this.socket.close();
    this.socket = null;
  }

  private update(change: Partial<FeedSnapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }
}

function buildData(match: MatchInfo, balls: Ball[]): LiveData {
  // A new loop may have started between the two requests.
  const loop = balls[0]?.loop ?? match.loop;
  const isSameLoop = loop === match.loop;
  const empty: LiveData = {
    isOnce: match.isOnce,
    loop,
    lastSeq: balls[0] ? balls[0].seq - 1 : match.lastSeq,
    state: startMatch(isSameLoop ? match.fixture : fixtureFor(loop)),
    balls: [],
    situations: [],
    previousResult: isSameLoop ? match.previousResult : null,
  };
  return balls.reduce(addBall, empty);
}

function addBall(data: LiveData, ball: Ball): LiveData {
  if (ball.seq <= data.lastSeq) return data;
  if (ball.seq !== data.lastSeq + 1) throw new Error('A ball is missing.');
  const current: LiveData =
    ball.loop === data.loop
      ? data
      : { ...data, loop: ball.loop, state: startMatch(fixtureFor(ball.loop)), balls: [], situations: [], previousResult: data.state.result };
  const state = applyDelivery(current.state, ball);
  return {
    ...current,
    lastSeq: ball.seq,
    state,
    balls: [...current.balls, ball],
    situations: [...current.situations, situationOf(state)],
  };
}
