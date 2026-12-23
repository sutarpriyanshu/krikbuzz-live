import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, runMigrations } from '../src/db/client.js';
import { realScores } from '../src/db/schema.js';
import { gapAfter, readMatches, RealScoresService } from '../src/realScores/service.js';

const { pool, db } = connect(process.env.TEST_DATABASE_URL!);
beforeAll(() => runMigrations(pool));
beforeEach(() => db.delete(realScores).then(() => {}));
afterAll(() => pool.end());

const live = {
  id: 'a',
  name: 'India Women vs India A, 2nd T20',
  matchType: 't20',
  status: 'India A need 34 runs in 20 balls',
  venue: 'Chennai',
  dateTimeGMT: '2026-12-24T13:30:00',
  teams: ['India Women', 'India'],
  teamInfo: [{ name: 'India Women', shortname: 'INDW' }],
  score: [
    { r: 172, w: 5, o: 20, inning: 'India Women Inning 1' },
    { r: 139, w: 4, o: 16.4, inning: 'India Inning 1' },
  ],
  matchStarted: true,
  matchEnded: false,
};

function service(respond: () => Response | Promise<Response>) {
  const calls: string[] = [];
  const fetcher = (async (url: string) => (calls.push(url), respond())) as unknown as typeof fetch;
  return { calls, create: (key: string | undefined = 'secret-key') => new RealScoresService(db, key, fetcher) };
}
const ok = (data: unknown[]) => () => Response.json({ status: 'success', data });

describe('reading real matches', () => {
  it('gives each score to the right team', () => {
    expect(readMatches([live])[0]).toMatchObject({
      format: 'T20',
      phase: 'live',
      startsAt: '2026-12-24T13:30:00.000Z',
      teams: [
        { short: 'INDW', scores: ['172/5 (20)'] },
        { short: 'India', scores: ['139/4 (16.4)'] },
      ],
    });
  });

  it('skips a broken match, and puts live ones first', () => {
    const done = { ...live, id: 'b', status: 'India won by 3 wickets', matchStarted: undefined, matchEnded: undefined };
    const next = { ...live, id: 'c', status: 'Match not started', score: null, matchStarted: false, dateTimeGMT: 'soon' };
    expect(readMatches([next, { id: 5 }, null, done, live]).map(({ id, phase }) => [id, phase])).toEqual([
      ['a', 'live'],
      ['b', 'finished'],
      ['c', 'upcoming'],
    ]);
  });
});

describe('the daily limit', () => {
  it('is never passed, however long people watch', () => {
    let now = Date.UTC(2026, 11, 24);
    const end = now + 86_400_000;
    let asked = 0;
    while (now < end) {
      asked += 1;
      now += gapAfter(asked, new Date(now));
    }
    expect(asked).toBeGreaterThan(80);
    expect(asked).toBeLessThanOrEqual(91);
  });

  it('is shared by all fans and all servers', async () => {
    const { calls, create } = service(ok([live]));
    const servers = [create(), create()];
    await Promise.all(servers.flatMap((server) => Array.from({ length: 20 }, () => server.latest())));
    expect(calls).toHaveLength(1);
    // A server started later uses what is stored.
    const later = await create().latest();
    expect(later.matches).toHaveLength(1);
    expect(later.updatedAt).not.toBeNull();
    expect(calls).toHaveLength(1);
  });
});

describe('when the service fails', () => {
  it('keeps the scores from before, and never shows the key', async () => {
    await service(ok([live])).create().latest();
    await db.update(realScores).set({ askedAt: new Date(0) });
    for (const fail of [
      () => Response.json({ status: 'failure', reason: 'secret-key is blocked' }),
      () => Promise.reject(new Error('https://api/?apikey=secret-key')),
      () => new Response('<html>', { status: 502 }),
    ]) {
      await db.update(realScores).set({ askedAt: new Date(0) });
      const failing = service(fail).create();
      expect((await failing.latest()).matches).toHaveLength(1);
      expect(failing.status().lastError).toBeTruthy();
      expect(JSON.stringify(failing.status())).not.toContain('secret');
    }
  });

  it('shows nothing without a key', async () => {
    const { calls } = service(ok([live]));
    expect(await new RealScoresService(db, undefined).latest()).toEqual({ matches: [], updatedAt: null });
    expect(calls).toHaveLength(0);
  });
});
