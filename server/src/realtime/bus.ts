import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';
import type { ChatMessage, ChatRemovedMessage } from '../chat/service.js';
import type { CommentaryMessage } from '../commentary/service.js';
import type { SummaryMessage } from '../commentary/summary.js';
import type { BallMessage } from '../match/service.js';
import type { LeaderboardMessage } from '../predictions/service.js';

/** Something every fan of a match should receive. */
export type MatchEvent =
  | BallMessage
  | CommentaryMessage
  | SummaryMessage
  | LeaderboardMessage
  | ChatMessage
  | ChatRemovedMessage;

/** What servers send each other: an event for fans, or how many fans the sender has. */
interface Envelope {
  from: string;
  event?: MatchEvent;
  viewers?: number;
}

type Listener = (event: MatchEvent) => void;

interface Logger {
  info(message: string): void;
  warn(message: string): void;
}

const CHANNEL = 'krikbuzz:events';
/** Three missed reports in a row mean the other server's fans have gone. */
const WATCHED_FOR_MS = 15_000;

const newClient = (url: string) =>
  createClient({
    url,
    socket: { connectTimeout: 5000, reconnectStrategy: (retries) => Math.min(100 * 2 ** retries, 5000) },
  });

/**
 * Carries events to the hub on every server. Fans on this server get them directly, so a Redis
 * failure only affects other servers, and their hubs recover missing balls from Postgres.
 */
export class Bus {
  readonly instance = randomUUID().slice(0, 8);
  private listeners = new Set<Listener>();
  private lastWatchedElsewhere = 0;
  private publisher?: ReturnType<typeof newClient>;
  private subscriber?: ReturnType<typeof newClient>;

  constructor(redisUrl: string | undefined, private log: Logger) {
    if (!redisUrl) return;
    this.publisher = this.connect(redisUrl, 'publisher');
    this.subscriber = this.connect(redisUrl, 'subscriber');
    this.subscriber
      .subscribe(CHANNEL, (raw) => {
        const { from, event, viewers } = JSON.parse(raw) as Envelope;
        if (from === this.instance) return;
        if (event) this.emit(event);
        if (viewers) this.lastWatchedElsewhere = Date.now();
      })
      .catch((error: Error) => log.warn(`Redis subscribe failed: ${error.message}`));
  }

  get mode() {
    if (!this.publisher) return 'single server';
    return this.publisher.isReady && this.subscriber!.isReady ? 'redis' : 'redis unavailable';
  }

  publish(event: MatchEvent) {
    this.emit(event);
    this.send({ from: this.instance, event });
  }

  /** Call every few seconds, so that the server that bowls knows whether anyone is watching anywhere. */
  reportViewers(viewers: number) {
    this.send({ from: this.instance, viewers });
  }

  get isWatchedElsewhere() {
    return Date.now() - this.lastWatchedElsewhere < WATCHED_FOR_MS;
  }

  private send(envelope: Envelope) {
    if (!this.publisher?.isReady) return;
    this.publisher
      .publish(CHANNEL, JSON.stringify(envelope))
      .catch((error: Error) => this.log.warn(`Redis publish failed: ${error.message}`));
  }

  onEvent(listener: Listener) {
    this.listeners.add(listener);
  }

  close() {
    this.publisher?.destroy();
    this.subscriber?.destroy();
  }

  private emit(event: MatchEvent) {
    for (const listener of this.listeners) listener(event);
  }

  private connect(url: string, role: string) {
    const client = newClient(url);
    let healthy = true;
    client.on('ready', () => {
      healthy = true;
      this.log.info(`Redis ${role} connected`);
    });
    // Reported once per outage, not once per retry.
    client.on('error', (error: Error) => {
      if (healthy) this.log.warn(`Redis ${role} is unavailable: ${error.message || error.name}`);
      healthy = false;
    });
    client.connect().catch(() => {});
    return client;
  }
}
