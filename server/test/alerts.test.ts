import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AlertService, isPushService, wicketNotice, type Subscription } from '../src/alerts/service.js';
import { connect, runMigrations } from '../src/db/client.js';
import { alertSubscriptions, matches } from '../src/db/schema.js';
import { MatchService, type BallMessage } from '../src/match/service.js';
import type { MatchState } from '../src/cricket/types.js';

const { pool, db } = connect(process.env.TEST_DATABASE_URL!);
const id = `alerts-${Date.now()}`;
let wicket: BallMessage;
let after: MatchState;
const service = new MatchService(db, { onBall: (ball, _, state) => ((wicket = ball), (after = state)) });

beforeAll(async () => {
  await runMigrations(pool);
  await db.insert(matches).values({ id, title: 'Alerts' });
  await service.bowl(id, 'four');
  await service.bowl(id, 'wicket');
});
afterAll(async () => {
  await db.delete(alertSubscriptions).where(eq(alertSubscriptions.matchId, id));
  await pool.end();
});

function newBrowser(): Subscription {
  const p256dh = createECDH('prime256v1').generateKeys('base64url');
  return { endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, keys: { p256dh, auth: randomBytes(16).toString('base64url') } };
}

/** Stands in for the browsers' push services, answering with a status for each address. */
function start() {
  const statuses = new Map<string, number>();
  const calls: { endpoint: string; headers: Record<string, string>; body: Uint8Array }[] = [];
  const send = (async (endpoint: string, { headers, body }: any) => {
    calls.push({ endpoint, headers, body });
    return new Response(null, { status: statuses.get(endpoint) ?? 201 });
  }) as unknown as typeof fetch;
  return { alerts: new AlertService(db, service, 'https://example.com', send), statuses, calls };
}
const stored = (endpoint: string) => db.select().from(alertSubscriptions).where(eq(alertSubscriptions.endpoint, endpoint));

it('confirms at once, then sends each wicket, signed and encrypted', async () => {
  const { alerts, calls } = start();
  const browser = newBrowser();
  const { until } = await alerts.subscribe(id, browser);
  expect(new Date(until).getTime() - Date.now()).toBeGreaterThan(3_500_000);
  await alerts.onWicket(wicket, after);
  const mine = calls.filter(({ endpoint }) => endpoint === browser.endpoint);
  expect(mine).toHaveLength(2);
  expect(mine[1]!.headers).toMatchObject({ TTL: '60', Urgency: 'high', 'Content-Encoding': 'aes128gcm' });
  expect(mine[1]!.headers.Authorization).toContain(await alerts.publicKey());
  expect(Buffer.from(mine[1]!.body).toString()).not.toContain('Wicket');
});

it('says who is out, for how many, and the score', () => {
  const inn = after.innings[0]!;
  const { title, body } = wicketNotice(wicket, after);
  expect(title).toBe(`Wicket! ${inn.battingTeam} 4/1`);
  expect(body).toMatch(new RegExp(`^${wicket.wicket!.playerOut} is .*, for \\d+ off \\d+ balls?\\. 0\\.[12] overs bowled\\.$`));
});

it('keeps one alert per browser, and stops when asked', async () => {
  const { alerts, calls } = start();
  const browser = newBrowser();
  await alerts.subscribe(id, browser);
  await alerts.subscribe(id, browser);
  expect(await stored(browser.endpoint)).toHaveLength(1);
  await alerts.unsubscribe(id, browser.endpoint);
  await alerts.onWicket(wicket, after);
  expect(calls.filter(({ endpoint }) => endpoint === browser.endpoint)).toHaveLength(2);
});

it('forgets browsers that are gone or whose hour is over, and keeps those with a passing fault', async () => {
  const { alerts, statuses, calls } = start();
  const [gone, late, faulty] = [newBrowser(), newBrowser(), newBrowser()];
  for (const browser of [gone, late, faulty]) await alerts.subscribe(id, browser);
  statuses.set(gone.endpoint, 410).set(faulty.endpoint, 500);
  await db.update(alertSubscriptions).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(alertSubscriptions.endpoint, late.endpoint));
  await alerts.onWicket(wicket, after);
  expect(await stored(gone.endpoint)).toHaveLength(0);
  expect(await stored(late.endpoint)).toHaveLength(0);
  expect(await stored(faulty.endpoint)).toHaveLength(1);
  expect(calls.filter(({ endpoint }) => endpoint === late.endpoint)).toHaveLength(1);
});

it('refuses a browser that its push service does not know', async () => {
  const { alerts, statuses } = start();
  const browser = newBrowser();
  statuses.set(browser.endpoint, 404);
  await expect(alerts.subscribe(id, browser)).rejects.toMatchObject({ code: 'alerts_refused' });
  expect(await stored(browser.endpoint)).toHaveLength(0);
});

it('uses one key pair, even when two servers start together', async () => {
  const keys = await Promise.all([start(), start()].map(({ alerts }) => alerts.publicKey()));
  expect(keys[0]).toBe(keys[1]);
});

it.each([
  ['https://fcm.googleapis.com/fcm/send/x', true],
  ['https://wns2-pn1p.notify.windows.com/w/?token=x', true],
  ['https://updates.push.services.mozilla.com/wpush/v2/x', true],
  ['https://web.push.apple.com/x', true],
  ['http://fcm.googleapis.com/x', false],
  ['https://fcm.googleapis.com:8080/x', false],
  ['https://fcm.googleapis.com.evil.example/x', false],
  ['https://evilnotify.windows.com/x', false],
  ['https://169.254.169.254/latest', false],
  ['https://fcm.googleapis.com@localhost/x', false],
])('only calls real push services: %s', (endpoint, isAllowed) => {
  expect(isPushService(endpoint)).toBe(isAllowed);
});
