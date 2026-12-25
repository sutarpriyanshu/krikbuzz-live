import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, runMigrations } from '../src/db/client.js';
import { realMatches, realTables, realUsage } from '../src/db/schema.js';
import { PER_DAY, scoresDueAt, usageToday, type CardState, type Usage } from '../src/realCricket/plan.js';
import { isComplete, readCard, readMatches, readTable, withScoreOf } from '../src/realCricket/read.js';
import { RealCricket } from '../src/realCricket/service.js';
import { isWithoutScore, type RealMatch } from '../src/realCricket/types.js';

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
    ['Match delayed', '09:00:00', 'live'],
    // Without coverage no score will come, so it isn't waited for.
    ['No live coverage', '07:00:00', 'upcoming'],
    ['No live coverage', '09:00:00', 'finished'],
  ])('takes "%s" at %s as %s', (status, time, phase) => {
    expect(readMatches([sent(1, status)], at(time))[0]!.phase).toBe(phase);
  });

  it('takes a delay before the first ball as still to come', () => {
    const teams = { home: { score: null, info: null }, away: { score: null, info: null } };
    expect(readMatches([sent(1, 'x', { state: { description: 'Match delayed', report: null, teams } })], at('09:00:00'))[0]!.phase).toBe('upcoming');
  });

  it('names formats and venues as fans know them', () => {
    const [oneDay] = readMatches([sent(1, 'In play', { format: 'ODI', venue: { name: 'Junction Oval, Melbourne', city: 'Melbourne' } })]);
    expect([oneDay!.format, oneDay!.venue]).toEqual(['One-day', 'Junction Oval, Melbourne']);
  });

  it('takes the score from the scorecard, which can be a few balls ahead', () => {
    // As it came on 24 December 2026.
    const teams = { home: { score: '85/3', info: '7.4/16 ov, T:131' }, away: { score: '153/8', info: null } };
    const [match] = readMatches([sent(1, 'In play', { state: { description: 'In play', report: 'Renegades need 46 runs in 50 balls.', teams } })]);
    const innings = (name: string, runs: number, wickets: number, overs: number) => ({ team: { name, runs, wickets, overs } });
    const read = (...items: object[]) => readCard([{ statistics: items.map((item, i) => ({ inningNumber: i + 1, ...item })) }], false)!;
    const first = innings('Hobart Hurricanes', 153, 8, 20);
    const card = read(first, innings('Melbourne Renegades', 87, 3, 8));
    const synced = withScoreOf(match!, card);
    expect(synced.teams[0]).toMatchObject({ score: '87/3', info: '8/16 ov, T:131' });
    expect(synced.teams[1]!.score).toBe('153/8');
    expect(synced.report).toBe('Renegades need 44 runs in 48 balls.');
    expect([isComplete(match!, card), isComplete(synced, card)]).toEqual([false, true]);

    // In a Test, only the innings that goes on changes.
    const test = { ...match!, report: null, teams: [{ ...match!.teams[0], score: '261 & 8/1', info: null }, { ...match!.teams[1], score: '206' }] as RealMatch['teams'] };
    const long = read(innings('Melbourne Renegades', 261, 10, 80), innings('Hobart Hurricanes', 206, 10, 70), innings('Melbourne Renegades', 12, 1, 5));
    expect(withScoreOf(test, long).teams.map(({ score }) => score)).toEqual(['261 & 12/1', '206']);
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

const stateOf = (item: RealMatch): CardState => ({ match: item, askedAt: null, hasCard: false, isFinal: false });

/** Plays a day through, with a fan always looking, and gives the times of the requests. */
function dayOfRequests(matches: (now: Date) => RealMatch[], spend = { cards: 0, tables: 5 }) {
  let usage: Usage = usageToday(undefined, at('00:00:00'));
  usage = { ...usage, asked: spend.cards + spend.tables, askedFor: { scores: 0, ...spend } };
  const asked: Date[] = [];
  for (let now = at('00:00:00'); now < new Date('2026-12-25T00:00:00Z'); now = new Date(now.getTime() + 60_000)) {
    // Only what the last answer said is known.
    if (now < scoresDueAt(usage, matches(asked.at(-1) ?? now).map(stateOf), now)) continue;
    asked.push(now);
    // A followed match takes one more.
    const live = matches(now).filter(({ phase, status }) => phase === 'live' && status !== 'Stumps').length;
    usage = { ...usage, asked: usage.asked + 1 + live, scoresAskedAt: now };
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
    // Each result arrives soon after the end, and scores are never more than 45 minutes apart until then.
    for (const end of ['08:00:00', '12:00:00', '17:00:00', '23:00:00']) {
      const late = asked.find((time) => time >= at(end))!.getTime() - at(end).getTime();
      expect(late).toBeLessThanOrEqual(45 * 60_000);
    }
    // The two hours without a match are at 12 and 17.
    const longAfter = asked.filter((_, i) => (gaps[i] ?? 0) > 45 && asked[i]! < at('23:00:00')).map((time) => time.getUTCHours());
    expect([12, 17]).toEqual(expect.arrayContaining(longAfter));
  });

  it('asks every five minutes for one short match, and rarely when nothing is on', () => {
    const game = playedFrom('08:15:00', 3.5);
    const { asked } = dayOfRequests((now) => [game(now)]);
    const during = asked.filter((time) => time >= at('08:15:00') && time < at('11:45:00'));
    expect(during.length).toBeGreaterThanOrEqual(30);
    expect(asked.length - during.length).toBeLessThan(10);
  });

  it('leaves a Test alone at night', () => {
    const test: RealMatch = { ...match!, isMultiDay: true, format: 'TEST', startsAt: '2026-12-22T00:00:00.000Z', phase: 'live', status: 'Stumps' };
    const { asked } = dayOfRequests((now) => [{ ...test, status: now < at('07:00:00') ? 'In play' : 'Stumps' }]);
    expect(asked.filter((time) => time < at('07:00:00')).length).toBeGreaterThan(20);
    expect(asked.filter((time) => time >= at('08:00:00')).length).toBeLessThan(8);
  });
});

describe('the store', () => {
  const own = connect(process.env.TEST_DATABASE_URL!);
  let now = at('09:00:00');
  let status = 'In play';
  let paths: string[] = [];
  let answer: () => Response | undefined = () => undefined;
  let games = () => [sent(1, status)];
  /** The first innings follows the score of the home side. */
  const detailsOf = (game: ReturnType<typeof sent>) => {
    const [runs, wickets] = (game.state.teams.home.score ?? '0/0').split('/').map(Number);
    return { ...details, ...game, statistics: details.statistics.map((item) => ({ ...item, team: { ...item.team, name: game.homeTeam.name, runs, wickets } })) };
  };
  const fetcher = (async (url: string, init: RequestInit) => {
    expect((init.headers as Record<string, string>)['x-rapidapi-key']).toBe('key');
    const { pathname, searchParams } = new URL(url);
    paths.push(`${pathname}${searchParams.get('date') ?? ''}`);
    const body = pathname === '/matches' ? { data: games(), pagination: { totalCount: 1 } } : pathname === '/standings' ? standings : [detailsOf(games().find(({ id }) => pathname.endsWith(`/${id}`))!)];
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
    games = () => [sent(1, status)];
  });
  afterAll(() => own.pool.end());

  it('shows a match without a score for some hours, so that nobody has to wonder', async () => {
    const teams = { home: { score: null, info: null }, away: { score: null, info: null } };
    games = () => [sent(7, 'No live coverage', { state: { description: 'No live coverage', report: null, teams } }) as ReturnType<typeof sent>];
    await server().tick();
    const [match] = (await server().overview()).matches;
    expect(match).toMatchObject({ id: '7', phase: 'finished' });
    expect(isWithoutScore(match!)).toBe(true);
    now = at('17:00:00');
    expect((await server().overview()).matches).toEqual([]);
  });

  it('makes no request when fans open pages', async () => {
    const one = server();
    expect((await one.overview()).matches).toEqual([]);
    await one.tick();
    const made = paths.length;
    now = at('12:00:00');
    await Promise.all(Array.from({ length: 20 }, () => Promise.all([server().overview(), server().detail('1')])));
    expect(paths).toHaveLength(made);
  });

  it('makes each request once with two servers', async () => {
    const servers = [server(), server()];
    await Promise.all(servers.map((one) => one.tick()));
    await Promise.all(servers.map((one) => one.tick()));
    expect(paths.toSorted()).toEqual(['/matches/1', '/matches2026-12-24', '/standings']);
    const detail = await server().detail('1');
    expect(detail.card!.innings).toHaveLength(1);
    expect(detail.table![0]!.rows).toHaveLength(2);
    expect(await server().status()).toMatchObject({ asked: 3, askedFor: { scores: 1, cards: 1, tables: 1 } });
  });

  it('gets the scorecard once more after the end', async () => {
    await server().tick();
    status = 'Finished';
    for (const time of ['09:20:00', '09:40:00', '10:30:00', '12:00:00']) {
      now = at(time);
      await server().tick();
    }
    expect((await server().detail('1')).card!.isFinal).toBe(true);
    expect(paths.filter((path) => path === '/matches/1')).toHaveLength(2);
  });

  it('gets through a day like 24 December 2026 on 100 requests', async () => {
    // Eighteen one-day matches, a Big Bash match and India in the evening.
    const game = (id: number, start: string, hours: number, extra: object) => {
      const starts = at(start).getTime();
      const passed = (now.getTime() - starts) / 3_600_000;
      const state = { report: null, teams: { home: { score: passed < 0 ? null : `${Math.floor(Math.min(passed, hours) * 60)}/1`, info: null }, away: { score: null, info: null } } };
      return sent(id, '', { startTime: at(start).toISOString(), ...extra, state: { ...state, description: passed < 0 ? 'Scheduled' : passed < hours ? 'In play' : 'Finished' } });
    };
    games = () => [
      ...Array.from({ length: 18 }, (_, i) => game(100 + i, '03:30:00', 7, { format: 'ODI', league: { id: '5', season: 2026, name: 'Vijay Hazare Trophy', seriesType: 'domestic' } })),
      game(1, '08:15:00', 3.5, {}),
      game(2, '13:30:00', 3.5, { homeTeam: { id: '7', name: 'India' }, league: { id: '6', season: 2026, name: 'Sri Lanka in India', seriesType: 'bilateral' } }),
    ];
    const one = server();
    for (now = at('00:00:00'); now <= at('23:58:00'); now = new Date(now.getTime() + 120_000)) await one.tick();
    now = at('23:59:00');
    const { asked, askedFor } = await one.status();
    expect(asked).toBeLessThanOrEqual(PER_DAY);
    expect(askedFor).toMatchObject({ tables: 4 });
    const { matches } = await one.overview();
    expect(matches.every(({ phase }) => phase === 'finished')).toBe(true);
    const final = await Promise.all(matches.map(async ({ id }) => ((await one.detail(id)).card?.isFinal ? id : null)));
    // The two big matches were followed during play too, and nearly everyone else got a final scorecard.
    expect(final).toEqual(expect.arrayContaining(['1', '2']));
    expect(final.filter(Boolean).length).toBeGreaterThanOrEqual(18);
    for (const id of [1, 2]) expect(paths.filter((path) => path === `/matches/${id}`).length).toBeGreaterThanOrEqual(4);
  });

  it('shows a scorecard only with the score of the same moment', async () => {
    await server().tick();
    const first = await server().detail('1');
    expect(first.cardAt).toBe(first.updatedAt);

    // The score moves on, but its scorecard doesn't come.
    const later = { home: { score: '137/8', info: null }, away: { score: '131/5', info: '18.4/20 ov, T:138' } };
    games = () => [sent(1, status, { state: { description: 'In play', report: null, teams: later } })];
    answer = () => (paths.at(-1) === '/matches/1' ? new Response('no', { status: 500 }) : undefined);
    now = at('09:45:00');
    await server().tick();
    expect(await server().detail('1')).toMatchObject({ match: { teams: [{}, { score: '131/5' }] }, card: null, cardAt: null });

    answer = () => undefined;
    now = at('10:30:00');
    await server().tick();
    const last = await server().detail('1');
    expect(last.card).not.toBeNull();
    expect(last.cardAt).toBe(last.updatedAt);
  });

  it('waits for a final scorecard that has every ball', async () => {
    status = 'Finished';
    const complete = detailsOf(games()[0]!);
    const [first] = complete.statistics;
    answer = () => (paths.at(-1) === '/matches/1' && now < at('09:30:00') ? Response.json([{ ...complete, statistics: [{ ...first, team: { ...first!.team, runs: 131 } }] }]) : undefined);
    await server().tick();
    expect((await server().detail('1')).card).toBeNull();
    now = at('09:31:00');
    await server().tick();
    expect((await server().detail('1')).card).toMatchObject({ isFinal: true, innings: [{ runs: 137 }] });
  });

  it('uses no request for a scorecard while the score stands still', async () => {
    await server().tick();
    now = at('09:45:00');
    await server().tick();
    expect(paths.filter((path) => path === '/matches/1')).toHaveLength(1);
    const detail = await server().detail('1');
    expect([detail.cardAt, detail.updatedAt]).toEqual([now.toISOString(), now.toISOString()]);
  });

  it('keeps the old scores when the service fails, and stops for the day when the limit is reached', async () => {
    await server().tick();
    answer = () => new Response('no', { status: 429 });
    now = at('09:30:00');
    await server().tick();
    const { matches, updatedAt } = await server().overview();
    expect([matches.length, updatedAt]).toEqual([1, at('09:00:00').toISOString()]);
    now = at('15:00:00');
    await server().tick();
    expect(paths).toHaveLength(4);
    answer = () => undefined;
    now = new Date('2026-12-25T00:01:00Z');
    await server().tick();
    expect(paths.slice(4)).toContain('/matches2026-12-25');
  });

  it('follows the count of the service when it is ahead', async () => {
    answer = () => Response.json({ data: [] }, { headers: { 'x-ratelimit-requests-remaining': '40' } });
    await server().tick();
    expect(await server().status()).toMatchObject({ asked: 60 });
  });

  it('asks for yesterday as well while a match from then goes on', async () => {
    now = at('00:00:00');
    await own.db.insert(realMatches).values({ id: '9', day: '2026-12-23', match: { ...match!, id: '9', startsAt: '2026-12-23T22:00:00.000Z' }, seenAt: new Date('2026-12-23T23:55:00Z') });
    await server().tick();
    now = at('00:40:00');
    await server().tick();
    expect(paths.filter((path) => path.startsWith('/matches2026'))).toEqual(['/matches2026-12-24', '/matches2026-12-23']);
  });

  it('does nothing without a key', async () => {
    const off = new RealCricket(own.db, undefined, { fetcher });
    off.start().close();
    expect(await off.overview()).toEqual({ isOn: false, updatedAt: null, matches: [] });
    await expect(off.detail('1')).rejects.toThrow();
    expect(paths).toEqual([]);
  });
});
