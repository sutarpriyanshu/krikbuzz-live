import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { shortName } from '../src/cricket/describe.js';
import { fixtureFor, TEAMS } from '../src/cricket/teams.js';
import { isVenue, leagueVenue, venueOf } from '../src/cricket/venues.js';
import { connect, runMigrations } from '../src/db/client.js';
import { balls, matches, matchLoops, superMatches } from '../src/db/schema.js';
import { MatchService } from '../src/match/service.js';
import { PredictionService } from '../src/predictions/service.js';
import { drawSeason } from '../src/superLeague/schedule.js';
import { SuperLeague } from '../src/superLeague/service.js';
import { standingsOf } from '../src/superLeague/standings.js';
import { seeded } from './random.js';

const NAMES = TEAMS.map(({ name }) => name);

it('has eight teams of eleven, and no two players share a short name', () => {
  const names = TEAMS.flatMap(({ name, players }) => [name, ...players]);
  expect(TEAMS.map(({ players }) => players.length)).toEqual(Array(8).fill(11));
  expect(new Set(names).size).toBe(names.length);
  expect(new Set(names.map(shortName)).size).toBe(names.length);
  for (const { keeper, players } of TEAMS) expect(players).toContain(keeper);
  expect(new Set(TEAMS.map(({ short }) => short)).size).toBe(8);
});

it('gives every team a home ground of its own, and every match a real one', () => {
  expect(new Set(NAMES.map((name) => leagueVenue('League', name))).size).toBe(8);
  expect(venueOf(leagueVenue('Final', null))).toMatchObject({ name: 'Narendra Modi Stadium', country: 'India' });
  const tour = Array.from({ length: 12 }, (_, loop) => fixtureFor(loop).venue);
  expect(new Set(tour).size).toBe(6);
  expect(tour.every(isVenue)).toBe(true);
});

describe('the schedule', () => {
  it.each([1, 2, 3, 4, 5])('has everyone play everyone once, and never two matches at once (draw %i)', (seed) => {
    const slots = drawSeason(NAMES, seeded(seed));
    const league = slots.filter(({ stage }) => stage === 'League');
    expect(new Set(league.map(({ home, away }) => [home, away].sort().join())).size).toBe(28);
    expect(slots.slice(28).map(({ stage }) => stage)).toEqual(['Semi-final 1', 'Semi-final 2', 'Final']);
    for (const team of NAMES) {
      const starts = league.filter(({ home, away }) => home === team || away === team).map(({ startsAfter }) => startsAfter);
      expect(starts).toHaveLength(7);
      for (const [i, start] of starts.entries()) if (i > 0) expect(start - starts[i - 1]!).toBeGreaterThanOrEqual(270);
    }
    expect(slots.map(({ startsAfter }) => startsAfter)).toEqual(slots.map(({ startsAfter }) => startsAfter).sort((a, b) => a - b));
  });

  it('is different every time', () => {
    expect(drawSeason(NAMES, seeded(1))).not.toEqual(drawSeason(NAMES, seeded(2)));
  });
});

describe('the points table', () => {
  const line = (team: string, runs: number, wickets: number, balls: number) => ({ team, runs, wickets, balls });

  it('gives two points for a win and one for a tie, and counts 20 overs for a side that is all out', () => {
    const table = standingsOf(['A', 'B', 'C'], [
      { winner: 'A', innings: [line('A', 160, 5, 120), line('B', 100, 10, 90)] },
      { winner: null, innings: [line('B', 140, 6, 120), line('C', 140, 8, 120)] },
    ]);
    expect(table).toEqual([
      // 160 off 20 overs, against 100 off what counts as 20.
      { team: 'A', played: 1, won: 1, lost: 0, tied: 0, points: 2, netRunRate: 3, form: ['W'] },
      { team: 'C', played: 1, won: 0, lost: 0, tied: 1, points: 1, netRunRate: 0, form: ['T'] },
      // 240 off 40 overs, against 300 off 40.
      { team: 'B', played: 2, won: 0, lost: 1, tied: 1, points: 1, netRunRate: -1.5, form: ['L', 'T'] },
    ]);
  });

  it('counts only the balls that a successful chase needed', () => {
    const [first] = standingsOf(['A', 'B'], [{ winner: 'A', innings: [line('B', 120, 7, 120), line('A', 121, 2, 60)] }]);
    expect(first).toMatchObject({ team: 'A', netRunRate: 6.1 });
  });
});

describe('a whole season', () => {
  const admin = connect(process.env.TEST_DATABASE_URL!);
  // Its own database, because the servers in other tests play their own league.
  const name = `super_${Date.now()}`;
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  let own: ReturnType<typeof connect>;

  beforeAll(async () => {
    await admin.pool.query(`create database ${name}`);
    own = connect(url.href);
    await runMigrations(own.pool);
  });
  afterAll(async () => {
    await own.pool.end();
    await admin.pool.query(`drop database ${name}`);
    await admin.pool.end();
  });

  it('is played to the end, and the next one follows', async () => {
    const { db } = own;
    const random = seeded(7);
    const service = new MatchService(db, { random });
    const league = new SuperLeague(db, service, { ballMs: 0, random });
    const opening = await league.liveMatches();
    expect(opening.length).toBeGreaterThan(0);
    const start = await league.read();
    expect(start).toMatchObject({ season: 1, results: [], champions: [], leaders: { runs: [], wickets: [] } });
    expect(start.live.length + start.upcoming.length).toBe(31);
    expect(start.upcoming.at(-1)).toMatchObject({ stage: 'Final', home: null, away: null });

    let most = 0;
    const playSeason = async (season: number) => {
      for (;;) {
        const ids = await league.liveMatches();
        most = Math.max(most, ids.length);
        if (!ids[0]?.startsWith(`super-${season}-`)) return;
        const rows = await db.select().from(superMatches).where(eq(superMatches.season, season));
        const playing = rows.filter(({ id }) => ids.includes(id)).flatMap(({ home, away }) => [home, away]);
        expect(new Set(playing).size).toBe(playing.length);
        for (const id of ids) {
          // Plenty of wickets, so a match is short.
          let last;
          do last = await service.bowl(id, random() < 0.4 ? 'wicket' : undefined);
          while (!(await service.get(id)).endedAt && last.seq < 400);
          await expect(service.bowl(id)).rejects.toMatchObject({ code: 'match_over' });
          await league.settle(id);
        }
      }
    };
    await playSeason(1);
    expect(most).toBe(3);

    const rows = await db.select().from(superMatches).where(eq(superMatches.season, 1)).orderBy(superMatches.number);
    expect(rows.every(({ endedAt, result }) => endedAt && result)).toBe(true);
    const table = standingsOf(NAMES, rows.slice(0, 28).map(({ winner, innings }) => ({ winner, innings: innings! })));
    expect(table.every(({ played }) => played === 7)).toBe(true);
    expect(table.reduce((sum, { points }) => sum + points, 0)).toBe(56);
    const [semi1, semi2, final] = rows.slice(28);
    expect([semi1!.home, semi1!.away, semi2!.home, semi2!.away]).toEqual([0, 3, 1, 2].map((i) => table[i]!.team));
    expect([final!.home, final!.away]).toEqual([semi1!.winner, semi2!.winner]);

    const next = await league.read();
    expect(next.season).toBe(2);
    expect(next.champions).toMatchObject([{ season: 1, team: final!.winner }]);

    // A match that is over can still be opened, but takes no more predictions.
    const old = await service.get(final!.id);
    expect(old.state.result).not.toBeNull();
    const predictions = new PredictionService(db, service);
    await expect(predictions.predict(final!.id, crypto.randomUUID(), { innings: 1, over: 0, bucket: '0-5' })).rejects.toMatchObject({ code: 'match_over' });
    expect((await service.list()).map(({ id }) => id).every((id) => id.startsWith('super-2-'))).toBe(true);

    // Two seasons later, only the results are left.
    await playSeason(2);
    const count = async (table: typeof balls | typeof matchLoops) => (await db.select({ id: table.matchId }).from(table).where(eq(table.matchId, final!.id))).length;
    expect([await count(balls), await count(matchLoops)]).toEqual([0, 0]);
    expect(await db.select().from(matches).where(eq(matches.id, final!.id))).toEqual([]);
    expect((await league.read()).champions.map(({ season }) => season)).toEqual([2, 1]);
  }, 120_000);
});

it('moves the rest of the schedule when a match starts late', async () => {
  const { pool } = connect(process.env.TEST_DATABASE_URL!);
  const name = `super_late_${Date.now()}`;
  await pool.query(`create database ${name}`);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  const own = connect(url.href);
  await runMigrations(own.pool);
  const league = new SuperLeague(own.db, new MatchService(own.db), { ballMs: 1000, random: seeded(3) });
  await league.liveMatches();
  // The server was away for ten hours.
  await own.db.execute(`update super_matches set starts_at = starts_at - interval '10 hours'`);
  await league.liveMatches();
  const { live, upcoming } = await league.read();
  expect(live.length).toBeLessThanOrEqual(3);
  expect(new Date(upcoming[0]!.startsAt).getTime()).toBeGreaterThan(Date.now() - 5000);
  await own.pool.end();
  await pool.query(`drop database ${name}`);
  await pool.end();
}, 30_000);
