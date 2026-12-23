import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { generateRequestDetails, generateVAPIDKeys } from 'web-push';
import { formatOvers } from '../cricket/scoring.js';
import { outcomeOf, plural } from '../cricket/describe.js';
import type { MatchState } from '../cricket/types.js';
import type { Db } from '../db/client.js';
import { alertKeys, alertSubscriptions } from '../db/schema.js';
import { ApiError } from '../errors.js';
import type { BallMessage, MatchService } from '../match/service.js';

/** The demo match never ends, so alerts that never stopped would buzz a phone all day. */
const LASTS = sql`interval '1 hour'`;
/** A wicket is old news after a minute, so a phone that was off doesn't get it. */
const TTL_SECONDS = 60;
const TIMEOUT_MS = 5000;
const PARALLEL = 50;

/**
 * The push services of Chrome, Edge, Firefox and Safari. Anyone can subscribe, so without this list
 * they could make the server call any address.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];

export function isPushService(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port, username } = new URL(endpoint);
  return protocol === 'https:' && port === '' && username === '' && PUSH_HOSTS.some((host) => host.test(hostname));
}

export interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

interface Notice {
  title: string;
  body: string;
}

type Outcome = 'sent' | 'gone' | 'failed';

export function wicketNotice(ball: BallMessage, { innings }: MatchState): Notice {
  const inn = innings[ball.innings - 1]!;
  const out = inn.batting.find(({ name }) => name === ball.wicket!.playerOut)!;
  return {
    title: `Wicket! ${inn.battingTeam} ${inn.runs}/${inn.wickets}`,
    body: `${outcomeOf(ball)}, for ${out.runs} off ${plural(out.balls, 'ball')}. ${formatOvers(inn.balls)} overs bowled.`,
  };
}

/** Sends wickets to phones and browsers through their push services, even when the app is closed. */
export class AlertService {
  private keys: Promise<{ publicKey: string; privateKey: string }> | undefined;
  private counts = { sent: 0, failed: 0, expired: 0 };
  private lastError: string | null = null;

  constructor(
    private db: Db,
    private matches: MatchService,
    /** This site's address. Push services want to know who is sending. */
    private siteUrl: string,
    private send: typeof fetch = fetch,
  ) {}

  status() {
    return { ...this.counts, lastError: this.lastError };
  }

  async publicKey() {
    return (await this.loadKeys()).publicKey;
  }

  /** Turns alerts on for an hour, and proves it by sending the first one. */
  async subscribe(matchId: string, { endpoint, keys }: Subscription): Promise<{ until: string }> {
    await this.matches.requireMatch(matchId);
    const outcome = await this.push({ endpoint, keys }, {
      title: 'Wicket alerts are on',
      body: 'You will hear about every wicket for the next hour, even with the app closed.',
    });
    if (outcome === 'gone') {
      throw new ApiError(422, 'alerts_refused', "Your browser's push service refused the alert. Turn alerts on again.");
    }
    const expiresAt = sql`now() + ${LASTS}`;
    const [row] = await this.db
      .insert(alertSubscriptions)
      .values({ endpoint, matchId, ...keys, expiresAt })
      .onConflictDoUpdate({ target: [alertSubscriptions.endpoint, alertSubscriptions.matchId], set: { ...keys, expiresAt } })
      .returning({ expiresAt: alertSubscriptions.expiresAt });
    return { until: row!.expiresAt.toISOString() };
  }

  /** Only the browser that subscribed knows its endpoint, so knowing it is enough to unsubscribe. */
  async unsubscribe(matchId: string, endpoint: string) {
    await this.db
      .delete(alertSubscriptions)
      .where(and(eq(alertSubscriptions.matchId, matchId), eq(alertSubscriptions.endpoint, endpoint)));
  }

  /** Called by the one server that bowled the ball, so nobody is alerted twice. */
  async onWicket(ball: BallMessage, after: MatchState) {
    await this.db.delete(alertSubscriptions).where(lte(alertSubscriptions.expiresAt, sql`now()`));
    const fans = await this.db
      .select()
      .from(alertSubscriptions)
      .where(and(eq(alertSubscriptions.matchId, ball.matchId), gt(alertSubscriptions.expiresAt, sql`now()`)));
    const notice = wicketNotice(ball, after);
    const queue = fans.values();
    const work = async () => {
      for (const { endpoint, p256dh, auth } of queue) {
        const outcome = await this.push({ endpoint, keys: { p256dh, auth } }, notice);
        if (outcome === 'gone') await this.unsubscribe(ball.matchId, endpoint);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, fans.length) }, work));
  }

  private async push(subscription: Subscription, notice: Notice): Promise<Outcome> {
    const { publicKey, privateKey } = await this.loadKeys();
    let request;
    try {
      request = generateRequestDetails(subscription, JSON.stringify(notice), {
        vapidDetails: { subject: this.siteUrl, publicKey, privateKey },
        TTL: TTL_SECONDS,
        urgency: 'high',
        // An undelivered wicket is replaced by the next one.
        topic: 'wicket',
      });
    } catch {
      // The browser's keys aren't valid, so nothing can ever be sent to it.
      return 'gone';
    }
    try {
      const { status } = await this.send(request.endpoint, {
        method: request.method,
        headers: Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name, String(value)])),
        body: new Uint8Array(request.body),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (status >= 200 && status < 300) {
        this.counts.sent += 1;
        return 'sent';
      }
      if (status === 404 || status === 410) {
        this.counts.expired += 1;
        return 'gone';
      }
      this.lastError = `HTTP ${status}`;
    } catch (error) {
      this.lastError = (error as Error).name;
    }
    this.counts.failed += 1;
    return 'failed';
  }

  /** One key pair for all servers, made on first use. Browsers accept alerts only from its owner. */
  private loadKeys() {
    this.keys ??= (async () => {
      await this.db.insert(alertKeys).values(generateVAPIDKeys()).onConflictDoNothing();
      const [row] = await this.db.select().from(alertKeys);
      return row!;
    })().catch((error) => {
      this.keys = undefined;
      throw error;
    });
    return this.keys;
  }
}
