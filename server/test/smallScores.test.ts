import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, runMigrations } from '../src/db/client.js';
import { realMatches, realTables, realUsage, smallUsage } from '../src/db/schema.js';
import { dayOf } from '../src/realCricket/plan.js';
import { readMatches } from '../src/realCricket/read.js';
import { RealCricket } from '../src/realCricket/service.js';
import { gameOf, readGames, readSmallCard, scoreOf, SMALL_PER_DAY } from '../src/realCricket/small.js';

/** As the two services described a real match on 25 December 2026. */
const listed = {
  id: 7,
  startDate: '2026-12-25T00:00:00.000Z',
  startTime: '2026-12-25T06:30:00.000Z',
  format: 'T20',
  dayType: 'SINGLE',
  homeTeam: { name: 'Thailand', abbreviation: 'THA' },
  awayTeam: { name: 'Uzbekistan', abbreviation: 'UZB' },
  league: { id: '1', season: 2026, name: 'Uzbekistan in Thailand T20Is', seriesType: 'bilateral' },
  venue: null,
  state: { description: 'No live coverage', report: null, teams: null },
};
const game = {
  id: 'c36c',
  name: 'Thailand vs Uzbekistan, 4th T20I',
  matchType: 't20',
  status: 'Thailand need 63 runs in 66 balls',
  dateTimeGMT: '2026-12-25T06:30:00',
  teams: ['Thailand', 'Uzbekistan'],
  score: [
    { r: 130, w: 3, o: 20, inning: 'uzbekistan Inning 1' },
    { r: 68, w: 4, o: 9, inning: 'Thailand,Uzbekistan Inning 1' },
  ],
  matchStarted: true,
  matchEnded: false,
};
const over = { ...game, status: 'Thailand won by 5 wkts', score: [game.score[0], { ...game.score[1], r: 131, w: 5, o: 17.2 }] };
const card = {
  ...over,
  scorecard: [
    {
      inning: 'uzbekistan Inning 1',
      batting: [{ batsman: { name: 'Ali Mumtaz' }, 'dismissal-text': 'lbw b Nopphon Senamontree', r: 120, b: 60, '4s': 4, '6s': 0 }, { batsman: { name: 'Asad Ullah' }, r: 4, b: 2, '4s': 1, '6s': 0 }],
      bowling: [{ bowler: { name: 'Nopphon Senamontree' }, o: 4, m: 1, r: 12, w: 3, eco: 3 }],
    },
    { inning: 'Thailand Inning 1', batting: [{ batsman: { name: 'Akshay Yadav' }, 'dismissal-text': 'batting', r: 131, b: 60 }], bowling: [] },
  ],
};
const at = (time: string) => new Date(`2026-12-25T${time}Z`);
const [match] = readMatches([listed], at('09:00:00'));

describe('reading CricketData', () => {
  it('finds the match and gives each team its score', () => {
    const found = gameOf(match!, readGames([{ odd: 1 }, { ...game, dateTimeGMT: '2026-12-25T02:30:00' }, game]))!;
    expect(found.dateTimeGMT).toBe(game.dateTimeGMT);
    const score = scoreOf(match!, found, at('09:00:00'))!;
    expect(score).toMatchObject({ phase: 'live', report: 'Thailand need 63 runs in 66 balls' });
    expect(score.teams).toMatchObject([
      { name: 'Thailand', score: '68/4', info: '9/20 ov, T:131', isChasing: true },
      { name: 'Uzbekistan', score: '130/3', info: null, isChasing: false },
    ]);
  });

  it('takes a result as the end, even before the service does', () => {
    expect(scoreOf(match!, readGames([over])[0]!, at('10:00:00'))).toMatchObject({ phase: 'finished', report: 'Thailand won by 5 wickets' });
    expect(scoreOf(match!, readGames([{ ...game, score: [], status: 'Match not started', matchStarted: false }])[0]!, at('06:40:00'))).toBeNull();
  });

  it('reads a scorecard', () => {
    expect(readSmallCard(card, match!)!.innings[0]).toMatchObject({ team: 'Uzbekistan', runs: 130, wickets: 3, extras: 6, batting: [{ name: 'Ali Mumtaz' }, { name: 'Asad Ullah', howOut: 'not out' }], bowling: [{ wickets: 3 }] });
    expect(readSmallCard({ scorecard: [] }, match!)).toBeNull();
    // The second innings is still missing.
    expect(readSmallCard({ ...card, scorecard: card.scorecard.slice(0, 1) }, match!)).toBeNull();
  });
});

describe('the scores of small matches', () => {
  const own = connect(process.env.TEST_DATABASE_URL!);
  let now = at('07:00:00');
  let current: object = game;
  let paths: string[] = [];
  const fetcher = (async (url: string) => {
    const { hostname, pathname, searchParams } = new URL(url);
    if (hostname !== 'api.cricapi.com') return Response.json({ data: pathname === '/matches' ? [listed] : [] });
    expect(searchParams.get('apikey')).toBe('small');
    paths.push(pathname.split('/').at(-1)!);
    return Response.json({ status: 'success', info: { totalRows: 1 }, data: pathname.endsWith('currentMatches') ? [current] : card });
  }) as typeof fetch;
  const server = () => new RealCricket(own.db, 'key', { smallKey: 'small', fetcher, now: () => now });

  beforeAll(() => runMigrations(own.pool));
  beforeEach(async () => {
    for (const table of [realUsage, realMatches, realTables, smallUsage]) await own.db.delete(table);
    now = at('07:00:00');
    current = game;
    paths = [];
  });
  afterAll(() => own.pool.end());

  it('shows the score, then the result with its scorecard, and then stops asking', async () => {
    const one = server();
    await one.tick();
    expect((await one.overview()).matches).toMatchObject([{ phase: 'live', teams: [{ score: '68/4' }, { score: '130/3' }] }]);
    expect((await one.detail('7')).card).toBeNull();
    current = over;
    now = at('09:50:00');
    await one.tick();
    expect((await one.overview()).matches).toMatchObject([{ phase: 'finished', report: 'Thailand won by 5 wickets' }]);
    expect((await one.detail('7')).card).toBeNull();
    now = at('10:21:00');
    await one.tick();
    expect((await one.detail('7')).card!.innings).toHaveLength(2);
    const made = paths.length;
    for (now = at('10:22:00'); now < at('14:00:00'); now = new Date(now.getTime() + 60_000)) await one.tick();
    expect(paths).toHaveLength(made);
    expect(paths.filter((path) => path === 'match_scorecard')).toHaveLength(1);
  });

  it('asks once with two servers, and never when fans open pages', async () => {
    const servers = [server(), server()];
    await servers[0]!.tick();
    await Promise.all(servers.map((one) => one.tick()));
    await Promise.all(Array.from({ length: 10 }, () => Promise.all([servers[1]!.overview(), servers[1]!.detail('7')])));
    expect(paths).toEqual(['currentMatches']);
  });

  it('stays within the free requests on a long day', async () => {
    await server().tick();
    await own.db.update(smallUsage).set({ asked: 0, day: dayOf(now) });
    for (now = at('07:10:00'); now < at('23:50:00'); now = new Date(now.getTime() + 60_000)) await server().tick();
    const { small } = await server().status();
    expect(small.asked).toBeLessThanOrEqual(SMALL_PER_DAY);
    expect(paths.length).toBeGreaterThan(8);
  }, 30_000);
});
