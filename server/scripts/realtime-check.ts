/**
 * Connects many fans to a running server and checks that each gets every ball in time.
 *
 *   npm run check:realtime -- https://your-app.example [fans=50] [seconds=40]
 *
 * One extra fan drops out part-way and reconnects with its last seq. Exits with 1 on failure.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import { connectFan, isUnbroken } from '../test/fan.js';

const [url = 'http://localhost:3000', fanCount = '50', seconds = '40'] = process.argv.slice(2);
/** Deliveries slower than this are counted, to tell a slow server from a few bad connections. */
const SLOW_MS = 400;
const duration = Number(seconds) * 1000;

/** How far the clock that stamps balls is ahead of ours, from the quickest of several requests. */
async function clockOffset() {
  const samples = [];
  for (let i = 0; i < 8; i++) {
    const sent = Date.now();
    const { time } = (await (await fetch(`${url}/api/status`)).json()) as { time: number };
    const received = Date.now();
    samples.push({ roundTrip: received - sent, offset: time - (sent + received) / 2 });
  }
  return samples.sort((a, b) => a.roundTrip - b.roundTrip)[0]!;
}

async function dropAndReconnect() {
  const before = await connectFan(url);
  await sleep(duration * 0.3);
  before.close();
  const lastSeq = before.balls.at(-1)!.seq;
  await sleep(duration * 0.3);
  const after = await connectFan(url, { since: lastSeq });
  await sleep(duration * 0.3);
  after.close();
  const seqs = [...before.balls, ...after.balls].map((ball) => ball.seq);
  return { replayed: after.synced!.replayed, unbroken: isUnbroken(seqs) };
}

const readResends = async () => ((await (await fetch(`${url}/api/status`)).json()) as { packetResends?: number | null }).packetResends ?? null;

const { offset, roundTrip } = await clockOffset();
const resendsBefore = await readResends();
const fans = await Promise.all(Array.from({ length: Number(fanCount) }, () => connectFan(url)));
const [reconnect] = await Promise.all([dropAndReconnect(), sleep(duration)]);
const dropped = fans.filter((fan) => fan.closed);
const resendsAfter = await readResends();
fans.forEach((fan) => fan.close());

// Judge balls that every fan was connected for, leaving out the last, which may still be in flight.
const from = Math.max(...fans.map((fan) => fan.balls[0]?.seq ?? Infinity));
const to = Math.max(...fans.map((fan) => fan.balls.at(-1)?.seq ?? 0)) - 1;
const delays: number[] = [];
const slow: { fan: number; seq: number; delay: number }[] = [];
let missing = 0;
for (const [i, fan] of fans.entries()) {
  const bySeq = new Map(fan.balls.map((ball) => [ball.seq, ball]));
  for (let seq = from; seq <= to; seq++) {
    const ball = bySeq.get(seq);
    if (!ball) {
      missing += 1;
      continue;
    }
    const delay = ball.receivedAt + offset - Date.parse(ball.bowledAt);
    delays.push(delay);
    if (delay > SLOW_MS) slow.push({ fan: i, seq, delay });
  }
}
delays.sort((a, b) => a - b);
const at = (share: number) => Math.round(delays[Math.min(delays.length - 1, Math.floor(delays.length * share))] ?? NaN);
const allInOrder = fans.every((fan) => isUnbroken(fan.balls.map((ball) => ball.seq)));

console.log(`Fans: ${fans.length}, balls checked: ${to - from + 1}, deliveries: ${delays.length}, missing: ${missing}`);
console.log(`Delay from ball to fan: median ${at(0.5)} ms, 95% within ${at(0.95)} ms, slowest ${at(1)} ms`);
const distinct = (key: 'fan' | 'seq') => new Set(slow.map((s) => s[key])).size;
console.log(`Over ${SLOW_MS} ms: ${slow.length} deliveries, on ${distinct('fan')} fans and ${distinct('seq')} balls`);
if (dropped.length > 0) console.log(`Connections lost: ${dropped.length}, with close codes ${dropped.map((fan) => fan.closeCode).join(', ')}`);
if (slow.length > 0) {
  console.log(`Slow ones: ${slow.slice(0, 20).map((s) => `ball ${s.seq} fan ${s.fan} ${Math.round(s.delay)} ms`).join('; ')}`);
}
if (resendsBefore !== null && resendsAfter !== null) console.log(`Packets the server had to send again: ${resendsAfter - resendsBefore}`);
console.log(`Clock error is at most ${Math.ceil(roundTrip / 2)} ms`);
console.log(`Reconnect: ${reconnect.replayed} missed balls replayed, in order with none lost: ${reconnect.unbroken}`);

const passed = delays.length > 0 && missing === 0 && allInOrder && at(1) < 1000 && reconnect.unbroken && reconnect.replayed > 0;
console.log(passed ? 'PASS' : 'FAIL');
process.exit(passed ? 0 : 1);
