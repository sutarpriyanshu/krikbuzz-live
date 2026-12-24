import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, runMigrations } from '../src/db/client.js';
import { realMatches, realTables, realUsage } from '../src/db/schema.js';
import { PER_DAY, scoresDueAt, usageToday, type Usage } from '../src/realCricket/plan.js';
import { readCard, readMatches, readTable } from '../src/realCricket/read.js';
import { RealCricket } from '../src/realCricket/service.js';
import type { RealMatch } from '../src/realCricket/types.js';

/** In the shapes that Highlightly's guide shows. */
const sent = (id: number, description: string, extra: object = {}) => ({
  id,
  startDate: '2026-12-24T00:00:00.000Z',
  startTime: '2026-12-24T08:15:00.000Z',
  format: 'T20',
  dayType: 'SINGLE',
  homeTeam: { id: '1', name: 'Melbourne Renegades', abbreviation: 'MR' },
  awayTeam: { id: '2', name: 'Hobart Hurricanes', abbreviation: 'HH' },
  league: { id: '48513362', season: 2026, name: 'Big Bash League', seriesType: 'domestic' },
  venue: { name: 'Marvel Stadium', city: 'Melbourne' },
  state: { description, report: null, teams: { home: { score: '137/8', info: null }, away: { score: '120/4', info: '17.2/20 ov, T:138' } } },
  ...extra,
});
const person = (name: string) => ({ id: null, name, roles: [] });
const details = {
  ...sent(1, 'In play'),
  statistics: [
    {
      inningNumber: 1,
      team: {
        name: 'Melbourne Renegades',
        runs: 137,
        wickets: 8,
        overs: 20,
        extras: 7,
        inningBatsmen: [
          { player: person('A One'), runs: 40, balls: 30, fours: 4, sixes: 1, dismissalStatus: 'caught', dismissalBowler: { name: 'B Two' }, dismissalFielders: [{ name: 'C Three' }] },
          { player: person('D Four'), runs: 12, balls: 9, fours: 1, sixes: 0, dismissalStatus: null, dismissalBowler: null, dismissalFielders: [] },
          { odd: true },
        ],
        inningBowlers: [{ player: person('B Two'), overs: 4, maidens: 0, wickets: 2, concededRuns: 22, economy: 5.5 }],
        fallOfWickets: [{ runs: 5, order: 1, overs: 1.2, dismissalBatsman: { id: null, name: 'A One' } }],
      },
    },
  ],
  inplayData: {
    batsmen: [{ player: { name: 'E Five', statistics: { runs: 17, balls: 8 } } }],
    bowlers: [{ player: { name: 'F Six', statistics: { overs: 2.1, runsConceded: 21, wickets: 0 } } }],
  },
};
const standings = {
  groups: [
    {
      groupName: null,
      standings: [
        { position: 2, team: { name: 'Hobart Hurricanes' }, matchesPlayed: 3, wins: 1, loses: 2, ties: 0, points: 2, netRunRate: -0.4 },
        { position: 1, team: { name: 'Melbourne Renegades' }, matchesPlayed: 3, wins: 3, loses: 0, ties: 0, points: 6, netRunRate: '1.25' },
      ],
    },
  ],
};
const at = (time: string) => new Date(`2026-12-24T${time}Z`);

describe('reading the service', () => {
  it('reads a match, and leaves out one in another shape', () => {
    expect(readMatches([sent(1, 'In play'), { id: 2 }], at('09:00:00'))).toEqual([
      expect.objectContaining({
        id: '1',
        contest: 'Big Bash League',
        startsAt: '2026-12-24T08:15:00.000Z',
        venue: 'Marvel Stadium, Melbourne',
        phase: 'live',
        isMultiDay: false,
        teams: [
          { name: 'Melbourne Renegades', short: 'MR', score: '137/8', info: null, isChasing: false },
          { name: 'Hobart Hurricanes', short: 'HH', score: '120/4', info: '17.2/20 ov, T:138', isChasing: true },
        ],
      }),
    ]);
    expect(readMatches('nonsense')).toEqual([]);
  });

  it.each([
    ['Innings break', '09:00:00', 'live'],
    ['Finished', '09:00:00', 'finished'],
    ['Abandoned', '09:00:00', 'finished'],
    ['Scheduled', '07:00:00', 'upcoming'],
    ['Match delayed', '09:00:00', 'upcoming'],
    // Without coverage no score will come, so it isn't waited for.
    ['No live coverage', '07:00:00', 'upcoming'],
    ['No live coverage', '09:00:00', 'finished'],
  ])('takes "%s" at %s as %s', (status, time, phase) => {
    expect(readMatches([sent(1, status)], at(time))[0]!.phase).toBe(phase);
  });

  it('names formats and venues as fans know them', () => {
    const [oneDay] = readMatches([sent(1, 'In play', { format: 'ODI', venue: { name: 'Junction Oval, Melbourne', city: 'Melbourne' } })]);
    expect([oneDay!.format, oneDay!.venue]).toEqual(['One-day', 'Junction Oval, Melbourne']);
  });

  it('tells those at the crease from those who have not been in', () => {
    // The service lists all eleven, and those without a dismissal have the same figures.
    const eleven = Array.from({ length: 11 }, (_, i) => ({ player: person(`P${i + 1}`), runs: 0, balls: 0, fours: 0, sixes: 0, dismissalStatus: i ? null : 'bowled', dismissalBowler: null, dismissalFielders: [] }));
    const [innings] = readCard([{ statistics: [{ inningNumber: 1, team: { name: 'A', runs: 0, wickets: 1, overs: 0.2, inningBatsmen: eleven } }] }], false)!.innings;
    expect(innings!.batting.map(({ name }) => name)).toEqual(['P1', 'P2', 'P3']);
    expect(innings!.notBatted).toHaveLength(8);
  });

  it('reads a scorecard and a table', () => {
    const card = readCard([details], false)!;
    expect(card.innings[0]!.batting.map(({ name, howOut }) => [name, howOut])).toEqual([['A One', 'c C Three b B Two'], ['D Four', 'not out']]);
    expect(card.innings[0]!.fallOfWickets).toEqual([{ runs: 5, wicket: 1, overs: 1.2, name: 'A One' }]);
    expect(card.innings[0]!.bowling[0]).toEqual({ name: 'B Two', overs: 4, maidens: 0, runs: 22, wickets: 2, economy: 5.5 });
    expect(card.batters).toEqual([{ name: 'E Five', runs: 17, balls: 8 }]);
    expect(card.bowlers).toEqual([{ name: 'F Six', overs: 2.1, runs: 21, wickets: 0 }]);
    expect(readTable(standings)![0]!.rows.map(({ team, netRunRate }) => [team, netRunRate])).toEqual([['Melbourne Renegades', 1.25], ['Hobart Hurricanes', -0.4]]);
  });
});

/** Plays a day through, with a fan always looking, and gives the times of the requests. */
function dayOfRequests(matches: (now: Date) => RealMatch[], spend = { cards: 20, tables: 5 }) {
  let usage: Usage = usageToday(undefined, at('00:00:00'));
  usage = { ...usage, asked: spend.cards + spend.tables, askedFor: { scores: 0, ...spend } };
  const asked: Date[] = [];
  for (let now = at('00:00:00'); now < new Date('2026-12-25T00:00:00Z'); now = new Date(now.getTime() + 60_000)) {
    // Only what the last answer said is known.
    if (now < scoresDueAt(usage, matches(asked.at(-1) ?? now), now)) continue;
    asked.push(now);
    usage = { ...usage, asked: usage.asked + 1, scoresAskedAt: now };
  }
  return { asked, usage };
}
const [match] = readMatches([sent(1, 'In play')], at('09:00:00'));
const playedFrom = (start: string, hours: number, extra: Partial<RealMatch> = {}) => (now: Date): RealMatch => {
  const starts = at(start).getTime();
  const phase = now.getTime() < starts ? 'upcoming' : now.getTime() < starts + hours * 3_600_000 ? 'live' : 'finished';
  return { ...match!, startsAt: at(start).toISOString(), phase, ...extra };
};

describe('the plan for a day', () => {
  it('makes 100 requests last through a day full of cricket', () => {
    const games = [playedFrom('00:00:00', 8, { format: 'ODI' }), playedFrom('08:00:00', 4), playedFrom('13:00:00', 4), playedFrom('18:00:00', 5)];
    const { asked, usage } = dayOfRequests((now) => games.map((game) => game(now)));
    expect(usage.asked).toBeLessThanOrEqual(PER_DAY);
    const gaps = asked.slice(1).map((time, i) => (time.getTime() - asked[i]!.getTime()) / 60_000);
    // Each result arrives soon after the end, and scores are never more than half an hour apart until then.
    for (const end of ['08:00:00', '12:00:00', '17:00:00', '23:00:00']) {
      const late = asked.find((time) => time >= at(end))!.getTime() - at(end).getTime();
      expect(late).toBeLessThanOrEqual(30 * 60_000);
    }
    // The two hours without a match are at 12 and 17.
    const longAfter = asked.filter((_, i) => (gaps[i] ?? 0) > 30 && asked[i]! < at('23:00:00')).map((time) => time.getUTCHours());
    expect([12, 17]).toEqual(expect.arrayContaining(longAfter));
  });

  it('asks every five minutes for one short match, and rarely when nothing is on', () => {
    const game = playedFrom('08:15:00', 3.5);
    const { asked } = dayOfRequests((now) => [game(now)]);
    const during = asked.filter((time) => time >= at('08:15:00') && time < at('11:45:00'));
    expect(during.length).toBeGreaterThanOrEqual(38);
    expect(asked.length - during.length).toBeLessThan(10);
  });

  it('leaves a Test alone at night', () => {
    const test: RealMatch = { ...match!, isMultiDay: true, format: 'TEST', startsAt: '2026-12-22T00:00:00.000Z', phase: 'live', status: 'Stumps' };
    const { asked } = dayOfRequests((now) => [{ ...test, status: now < at('07:00:00') ? 'In play' : 'Stumps' }]);
    expect(asked.filter((time) => time < at('07:00:00')).length).toBeGreaterThan(30);
    expect(asked.filter((time) => time >= at('08:00:00')).length).toBeLessThan(8);
  });
});

describe('the store', () => {
  const own = connect(process.env.TEST_DATABASE_URL!);
  let now = at('09:00:00');
  let status = 'In play';
  let paths: string[] = [];
  let answer: () => Response | undefined = () => undefined;
  const fetcher = (async (url: string, init: RequestInit) => {
    expect((init.headers as Record<string, string>)['x-rapidapi-key']).toBe('key');
    const { pathname, searchParams } = new URL(url);
    paths.push(`${pathname}${searchParams.get('date') ?? ''}`);
    const body = pathname === '/matches' ? { data: [sent(1, status)], pagination: { totalCount: 1 } } : pathname === '/standings' ? standings : [details];
    return answer() ?? Response.json(body);
  }) as typeof fetch;
  const server = () => new RealCricket(own.db, 'key', { fetcher, now: () => now });

  beforeAll(() => runMigrations(own.pool));
  beforeEach(async () => {
    for (const table of [realUsage, realMatches, realTables]) await own.db.delete(table);
    now = at('09:00:00');
    status = 'In play';
    paths = [];
    answer = () => undefined;
  });
  afterAll(() => own.pool.end());

  it('asks once for all fans and servers', async () => {
    const servers = [server(), server()];
    await Promise.all(Array.from({ length: 20 }, (_, i) => servers[i % 2]!.overview()));
    expect(paths).toEqual(['/matches2026-12-24']);
    now = at('09:01:00');
    expect((await server().overview()).matches).toHaveLength(1);
    expect(paths).toHaveLength(1);
  });

  it('gets one scorecard and one table however many fans open a match', async () => {
    await server().overview();
    const servers = [server(), server()];
    const opened = await Promise.all(Array.from({ length: 20 }, (_, i) => servers[i % 2]!.detail('1')));
    // On the server that asks, every fan waits for the answer.
    expect(opened.filter(({ card }) => card).length).toBeGreaterThanOrEqual(10);
    expect(paths.toSorted()).toEqual(['/matches/1', '/matches2026-12-24', '/standings']);
    const detail = await server().detail('1');
    expect(detail.card!.innings).toHaveLength(1);
    expect(detail.table![0]!.rows).toHaveLength(2);
    expect(await server().status()).toMatchObject({ asked: 3, askedFor: { scores: 1, cards: 1, tables: 1 } });
  });

  it('gets the scorecard once more after the end', async () => {
    await server().overview();
    await server().detail('1');
    status = 'Finished';
    now = at('09:20:00');
    await server().overview();
    for (const time of ['09:20:30', '10:30:00', '12:00:00']) {
      now = at(time);
      expect((await server().detail('1')).card!.isFinal).toBe(true);
    }
    expect(paths.filter((path) => path === '/matches/1')).toHaveLength(2);
  });

  it('keeps the old scores when the service fails, and stops for the day when the limit is reached', async () => {
    await server().overview();
    answer = () => new Response('no', { status: 429 });
    now = at('09:30:00');
    const { matches, updatedAt } = await server().overview();
    expect([matches.length, updatedAt]).toEqual([1, at('09:00:00').toISOString()]);
    now = at('15:00:00');
    await server().overview();
    await server().detail('1');
    expect(paths).toHaveLength(2);
    answer = () => undefined;
    now = new Date('2026-12-25T00:01:00Z');
    await server().overview();
    expect(paths).toHaveLength(3);
  });

  it('follows the count of the service when it is ahead', async () => {
    answer = () => Response.json({ data: [] }, { headers: { 'x-ratelimit-requests-remaining': '40' } });
    await server().overview();
    expect(await server().status()).toMatchObject({ asked: 60 });
  });

  it('asks for yesterday as well while a match from then goes on', async () => {
    now = at('00:00:00');
    await own.db.insert(realMatches).values({ id: '9', day: '2026-12-23', match: { ...match!, id: '9', startsAt: '2026-12-23T22:00:00.000Z' }, seenAt: new Date('2026-12-23T23:55:00Z') });
    await server().overview();
    now = at('00:40:00');
    await server().overview();
    expect(paths).toEqual(['/matches2026-12-24', '/matches2026-12-23']);
  });

  it('does nothing without a key', async () => {
    const off = new RealCricket(own.db, undefined, { fetcher });
    expect(await off.overview()).toEqual({ isOn: false, updatedAt: null, matches: [] });
    await expect(off.detail('1')).rejects.toThrow();
    expect(paths).toEqual([]);
  });
});
