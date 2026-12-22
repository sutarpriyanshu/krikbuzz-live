import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';
import type { ChatMessage, ChatRemovedMessage } from '../chat/service.js';
import type { BallMessage } from '../match/service.js';
import type { LeaderboardMessage } from '../predictions/service.js';

/** Something every fan of a match should receive. */
export type MatchEvent = BallMessage | LeaderboardMessage | ChatMessage | ChatRemovedMessage;

type Listener = (event: MatchEvent) => void;

interface Logger {
  info(message: string): void;
  warn(message: string): void;
}

const CHANNEL = 'krikbuzz:events';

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
  private publisher?: ReturnType<typeof newClient>;
  private subscriber?: ReturnType<typeof newClient>;

  constructor(redisUrl: string | undefined, private log: Logger) {
    if (!redisUrl) return;
    this.publisher = this.connect(redisUrl, 'publisher');
    this.subscriber = this.connect(redisUrl, 'subscriber');
    this.subscriber
      .subscribe(CHANNEL, (raw) => {
        const { from, event } = JSON.parse(raw) as { from: string; event: MatchEvent };
        if (from !== this.instance) this.emit(event);
      })
      .catch((error: Error) => log.warn(`Redis subscribe failed: ${error.message}`));
  }

  get mode() {
    if (!this.publisher) return 'single server';
    return this.publisher.isReady && this.subscriber!.isReady ? 'redis' : 'redis unavailable';
  }

  publish(event: MatchEvent) {
    this.emit(event);
    if (!this.publisher?.isReady) return;
    this.publisher
      .publish(CHANNEL, JSON.stringify({ from: this.instance, event }))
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
