import type { BallMessage } from '../match/service.js';
import type { MatchEvent } from './bus.js';

/** The part of a WebSocket the hub needs. */
export interface Connection {
  readonly bufferedAmount: number;
  send(data: string): void;
  terminate(): void;
}

/** Reads stored balls after `since`, reaching back no further than the previous loop. */
export type LoadBalls = (matchId: string, since: number) => Promise<{ balls: BallMessage[] }>;

/** With a ball due every 2.5 seconds, or 3.5 in a league match, silence this long means a message was lost. */
const SILENCE_MS = 4000;
/** A match that is over stays silent, so the checks become rarer. */
const MAX_SILENCE_MS = 60_000;
/** About 2,500 unsent balls. Cutting a client off is safe, because it reconnects with its last seq. */
const MAX_BUFFERED_BYTES = 1_000_000;

interface StoredBall {
  seq: number;
  loop: number;
  json: string;
}

class Room {
  readonly clients = new Set<Connection>();
  /** Every ball since the start of the previous loop, already serialised. */
  private balls: StoredBall[] = [];
  private lastSeq = 0;
  private lastBallAt = 0;
  private silenceMs = SILENCE_MS;
  /** Balls are handled one at a time, so a slow read from Postgres can't reorder them. */
  private queue: Promise<void>;
  readonly ready: Promise<void>;

  constructor(
    private matchId: string,
    private load: LoadBalls,
    private onError: (error: unknown) => void,
  ) {
    this.ready = this.fill();
    this.queue = this.ready.catch(() => {});
  }

  /** Sends what the client missed and adds it to the live feed in one uninterrupted step. */
  join(client: Connection, since: number | undefined) {
    const missed = since === undefined ? [] : this.balls.filter((ball) => ball.seq > since);
    for (const ball of missed) client.send(ball.json);
    client.send(
      JSON.stringify({
        type: 'synced',
        matchId: this.matchId,
        firstSeq: this.balls[0]?.seq ?? 1,
        lastSeq: this.lastSeq,
        replayed: missed.length,
      }),
    );
    this.clients.add(client);
  }

  receive(event: MatchEvent) {
    this.enqueue(async () => {
      if (event.type === 'commentary') this.annotate(event.lines);
      if (event.type !== 'ball') return this.broadcast(JSON.stringify(event));
      const ball = event;
      if (ball.seq <= this.lastSeq) return;
      if (ball.seq === this.lastSeq + 1) this.deliver(ball);
      else await this.fill();
    });
  }

  checkSilence(now: number) {
    if (now - this.lastBallAt < this.silenceMs) return;
    this.lastBallAt = now;
    this.silenceMs = Math.min(this.silenceMs * 2, MAX_SILENCE_MS);
    this.enqueue(() => this.fill());
  }

  private enqueue(task: () => Promise<void>) {
    this.queue = this.queue.then(task).catch(this.onError);
  }

  private async fill() {
    const { balls } = await this.load(this.matchId, this.lastSeq);
    for (const ball of balls) this.deliver(ball);
    this.lastBallAt = Date.now();
  }

  private deliver(ball: BallMessage) {
    const json = JSON.stringify(ball);
    const isNewLoop = ball.loop !== this.balls.at(-1)?.loop;
    if (isNewLoop) this.balls = this.balls.filter((old) => old.loop >= ball.loop - 1);
    this.balls.push({ seq: ball.seq, loop: ball.loop, json });
    this.lastSeq = ball.seq;
    this.silenceMs = SILENCE_MS;
    this.lastBallAt = Date.now();
    this.broadcast(json);
  }

  /** Nobody is here, and nothing has happened for a while. */
  get isIdle() {
    return this.clients.size === 0 && this.silenceMs === MAX_SILENCE_MS;
  }

  /** Adds commentary to the balls kept for replay, so a returning fan gets it with them. */
  private annotate(lines: { seq: number; text: string }[]) {
    for (const { seq, text } of lines) {
      const stored = this.balls.find((ball) => ball.seq === seq);
      if (stored) stored.json = JSON.stringify({ ...JSON.parse(stored.json), commentary: text });
    }
  }

  private broadcast(json: string) {
    for (const client of this.clients) {
      if (client.bufferedAmount > MAX_BUFFERED_BYTES) client.terminate();
      else client.send(json);
    }
  }
}

/** Sends every event of a match to every fan connected to this server. */
export class Hub {
  private rooms = new Map<string, Room>();
  private timer = setInterval(() => {
    for (const [matchId, room] of this.rooms) {
      if (room.isIdle) this.rooms.delete(matchId);
      else room.checkSilence(Date.now());
    }
  }, 1000);

  constructor(
    private load: LoadBalls,
    private onError: (error: unknown) => void,
  ) {
    this.timer.unref();
  }

  get viewers() {
    return [...this.rooms.values()].reduce((total, room) => total + room.clients.size, 0);
  }

  viewersOf(matchId: string) {
    return this.rooms.get(matchId)?.clients.size ?? 0;
  }

  /** Loads the match if needed. Rejects if it doesn't exist. */
  async open(matchId: string): Promise<Pick<Room, 'join'>> {
    let room = this.rooms.get(matchId);
    if (!room) {
      room = new Room(matchId, this.load, this.onError);
      this.rooms.set(matchId, room);
      room.ready.catch(() => this.rooms.delete(matchId));
    }
    await room.ready;
    return room;
  }

  leave(matchId: string, client: Connection) {
    this.rooms.get(matchId)?.clients.delete(client);
  }

  receive(event: MatchEvent) {
    this.rooms.get(event.type === 'summary' ? event.summary.matchId : event.matchId)?.receive(event);
  }

  close() {
    clearInterval(this.timer);
  }
}
