import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, runMigrations } from '../src/db/client.js';
import { leagueLoads, leagueMatches, playerNames, playerPhotos } from '../src/db/schema.js';
import { PLANNED_SERIES, SCHEDULES } from '../src/leagues/fixtures.js';
import { SOURCES } from '../src/leagues/leagues.js';
import { loadMatches, loadNames } from '../src/leagues/loader.js';
import { loadPhotos, plainText, readRegister } from '../src/leagues/photos.js';
import { RANKED_PLAYERS, RANKINGS } from '../src/leagues/rankings.js';
import { openFixtures, openSeriesFixtures } from '../src/leagues/schedule.js';
import { readMatch, scoreText } from '../src/leagues/scorecard.js';
import { outcomeFor } from '../src/leagues/teams.js';
import { fullName, isNamed, LeagueService, wordsOf } from '../src/leagues/service.js';
import { ball, matchFile, squad, zip } from './cricsheet.js';

const H = squad('H') as [string, ...string[]];
const A = squad('A') as [string, ...string[]];
const id = (name: string) => `id-${name.replace(/\W/g, '-')}`;

/** Each side bats twice, and Australia give their second innings away. */
const testMatch = () => {
  const once = (batter: string, bowler: string, partner: string, runs: number) => [{ over: 0, deliveries: [ball([batter, bowler, partner, runs])] }];
  return matchFile({
    date: '2025-01-03',
    season: '2024/25',
    teams: ['India', 'Australia'],
    info: { match_type: 'Test', team_type: 'international', event: { name: 'Border-Gavaskar Trophy' } },
    innings: [
      { team: 'India', declared: true, overs: once(H[0], A[10]!, H[1]!, 4) },
      { team: 'Australia', overs: once(A[0], H[10]!, A[1]!, 0) },
      { team: 'India', overs: once(H[0], A[10]!, H[1]!, 6) },
      { team: 'Australia', forfeited: true },
    ],
  });
};

describe('reading a match', () => {
  const [opener, partner, third] = H as unknown as [string, string, string];
  const [bowler, fielder] = A as unknown as [string, string];
  const card = readMatch(
    matchFile({
      innings: [
        {
          team: 'Perth Scorchers',
          penalty_runs: { pre: 5 },
          overs: [
            {
              over: 0,
              deliveries: [
                ball([opener, bowler, partner, 4]),
                ball([opener, bowler, partner, 4, { non_boundary: true }]),
                ball([opener, bowler, partner, 0, { extras: { wides: 2 } }]),
                ball([opener, bowler, partner, 6, { extras: { noballs: 1 } }]),
                ball([opener, bowler, partner, 0, { extras: { legbyes: 1 } }]),
                ball([partner, bowler, opener, 0, { extras: { byes: 4 } }]),
                ball([partner, bowler, opener, 0, { wickets: [{ kind: 'caught', player_out: partner, fielders: [{ name: fielder }] }] }]),
                ball([third, bowler, opener, 1, { wickets: [{ kind: 'run out', player_out: opener, fielders: [{ name: fielder }, {}] }] }]),
              ],
            },
            { over: 1, deliveries: Array.from({ length: 6 }, () => ball([third, fielder, H[3]!, 0, { extras: { byes: 0 } }])) },
            { over: 2, deliveries: [ball([third, bowler, H[3]!, 0, { wickets: [{ kind: 'retired hurt', player_out: third }] }])] },
          ],
        },
        { team: 'Hobart Hurricanes', super_over: true, overs: [{ over: 0, deliveries: [ball([bowler, opener, fielder, 6])] }] },
      ],
    }),
  );
  const inn = card.card.innings[0]!;

  it('adds up the innings', () => {
    // 5 penalty, then 4 + 4 + 2 + 7 + 1 + 4 + 0 + 1.
    expect(inn).toMatchObject({ runs: 28, wickets: 2, balls: 13, extras: { wides: 2, noballs: 1, byes: 4, legbyes: 1, penalty: 5 } });
    expect(inn.fallOfWickets).toEqual([
      { name: partner, wicket: 1, runs: 27, balls: 5 },
      { name: opener, wicket: 2, runs: 28, balls: 6 },
    ]);
    expect(inn.didNotBat).toHaveLength(7);
  });

  it('counts balls faced and boundaries the way scorers do', () => {
    // The wide isn't faced, the no-ball is, and the four that was run isn't a boundary.
    expect(inn.batting[0]).toMatchObject({ name: opener, runs: 14, balls: 4, fours: 1, sixes: 1, isOut: true, howOut: `run out (${fielder}, substitute)` });
    expect(inn.batting[1]).toMatchObject({ balls: 2, isOut: true, howOut: `c ${fielder} b ${bowler}` });
    expect(inn.batting[2]).toMatchObject({ name: third, isOut: false, howOut: 'retired hurt' });
  });

  it('charges the bowler only for what is theirs', () => {
    expect(inn.bowling[0]).toMatchObject({ name: bowler, runs: 18, wickets: 1, balls: 7, maidens: 0 });
    expect(inn.bowling[1]).toMatchObject({ name: fielder, runs: 0, balls: 6, maidens: 1 });
  });

  it('keeps super overs out of the figures', () => {
    expect(card.card.superOvers).toEqual([{ team: 'Hobart Hurricanes', runs: 6, wickets: 0 }]);
    expect(card.performances.find(({ name }) => name === bowler)).toMatchObject({ batting: null, bowling: { runs: 18 } });
    expect(card.performances.find(({ name }) => name === fielder)!.catches).toBe(1);
    expect(card.performances).toHaveLength(22);
  });

  it.each([
    [{ winner: 'X', by: { runs: 1 } }, 'X won by 1 run'],
    [{ winner: 'X', by: { wickets: 7 }, method: 'D/L' }, 'X won by 7 wickets (DLS method)'],
    [{ result: 'tie', eliminator: 'X' }, 'Tied. X won the super over'],
    [{ result: 'no result' }, 'No result'],
  ])('describes the result %o', (outcome, text) => {
    expect(readMatch(matchFile({ outcome })).result).toBe(text);
  });

  it.each([
    [{ winner: 'X', by: { innings: 1, runs: 24 } }, 'X won by an innings and 24 runs'],
    [{ result: 'draw' }, 'Drawn'],
  ])('describes the result of a Test %o', (outcome, text) => {
    expect(readMatch(matchFile({ outcome })).result).toBe(text);
  });

  it('reads a match with two innings each', () => {
    const { card: test, performances, ...match } = readMatch(testMatch());
    expect(match).toMatchObject({ format: 'Test', event: 'Border-Gavaskar Trophy', isWomens: false });
    // The forfeited innings is left out.
    expect(test.innings.map(({ team, runs, declared }) => [team, runs, declared])).toEqual([
      ['India', 4, true],
      ['Australia', 0, undefined],
      ['India', 6, undefined],
    ]);
    const of = (name: string) => performances.filter((row) => row.name === name).map(({ turn, side, batting, bowling }) => [turn, side, batting?.runs, bowling?.runs]);
    expect(of(opener)).toEqual([
      [0, 0, 4, undefined],
      [1, 0, 6, undefined],
    ]);
    expect(of(A[10]!)).toEqual([
      [0, 1, undefined, 4],
      [1, 1, undefined, 6],
    ]);
    // Once in the team, even without batting or bowling.
    expect(of(H[5]!)).toHaveLength(1);
  });

  it('counts an over of The Hundred as five balls', () => {
    const over = { over: 0, deliveries: Array.from({ length: 5 }, () => ball([opener, bowler, partner, 0])) };
    const read = readMatch(matchFile({ info: { balls_per_over: 5, gender: 'female' }, innings: [{ team: 'Perth Scorchers', overs: [over] }] }));
    expect(read).toMatchObject({ format: 'The Hundred', isWomens: true });
    expect(read.card.innings[0]).toMatchObject({ perOver: 5, bowling: [{ maidens: 1 }] });
  });

  it('writes totals the usual ways', () => {
    const total = { runs: 156, wickets: 3, balls: 100 };
    expect(scoreText([total], false)).toBe('156/3 (16.4)');
    expect(scoreText([{ ...total, perOver: 5 }], false)).toBe('156/3 (100 balls)');
    expect(scoreText([{ ...total, wickets: 10 }, { ...total, declared: true }], true)).toBe('156 & 156/3 dec');
  });

  it('reads a match that was abandoned before a ball', () => {
    expect(readMatch(matchFile({ innings: [], outcome: { result: 'no result' } })).performances[0]).toMatchObject({ batting: null, bowling: null });
  });
});

describe('the schedule', () => {
  const at = (time: string) => new Date(`${time}+05:30`);

  it('has real dates in order and never one team twice a day', () => {
    for (const [league, { rows }] of Object.entries(SCHEDULES)) {
      const fixtures = openFixtures(league, [], at('2026-12-01T00:00:00'));
      expect(new Set(fixtures.map((fixture) => fixture.id)).size).toBe(rows.length);
      expect(fixtures.map(({ startsAt }) => startsAt)).toEqual(fixtures.map(({ startsAt }) => startsAt).sort());
      const days = rows.flatMap(([starts, home, away]) => (home ? [`${starts.slice(0, 10)} ${home}`, `${starts.slice(0, 10)} ${away}`] : []));
      expect(new Set(days).size).toBe(days.length);
      // Every team plays equally often. Of the Vijay Hazare Trophy, only the last rounds are here.
      if (league === 'vijay-hazare') continue;
      const games = new Map<string, number>();
      for (const team of rows.flatMap(([, home, away]) => (home ? [home, away!] : []))) games.set(team, (games.get(team) ?? 0) + 1);
      expect(new Set(games.values()).size).toBe(1);
    }
  });

  const scorchers = openFixtures('bbl', [], at('2026-12-01T00:00:00')).find(({ startsAt }) => startsAt === at('2026-12-20T13:45:00').toISOString())!.id;

  it('goes from upcoming to live to awaited, and disappears once there is a result', () => {
    const phase = (time: string, played: { playedOn: string; teams: string[] }[] = []) =>
      openFixtures('bbl', played, at(time)).find(({ id }) => id === scorchers)?.phase;
    expect(phase('2026-12-20T13:44:00')).toBe('upcoming');
    expect(phase('2026-12-20T13:46:00')).toBe('live');
    expect(phase('2026-12-20T17:40:00')).toBe('awaited');
    expect(phase('2026-12-22T00:00:00', [{ playedOn: '2026-12-20', teams: ['Hobart Hurricanes', 'Perth Scorchers'] }])).toBeUndefined();
  });

  it('does not take one meeting of two teams for another', () => {
    const played = [{ playedOn: '2026-12-15', teams: ['Brisbane Heat', 'Sydney Sixers'] }];
    const left = openFixtures('bbl', played, at('2026-12-16T00:00:00')).filter(({ teams }) => teams?.includes('Brisbane Heat') && teams.includes('Sydney Sixers'));
    expect(left.map(({ startsAt }) => startsAt)).toEqual([at('2026-12-26T12:35:00').toISOString()]);
  });

  it('has the matches of every series in order', () => {
    for (const series of PLANNED_SERIES) {
      const starts = openSeriesFixtures(series, [], at('2026-12-01T00:00:00')).map(({ startsAt }) => startsAt);
      expect(starts).toHaveLength(series.matches.length);
      expect(starts).toEqual([...starts].sort());
    }
  });

  it('follows a Test from day to day', () => {
    const series = PLANNED_SERIES.find(({ name }) => name === 'New Zealand tour of Australia')!;
    const boxingDay = (time: string) => openSeriesFixtures(series, [], at(time))[0]!;
    expect(boxingDay('2026-12-25T20:00:00')).toMatchObject({ phase: 'upcoming', day: null });
    expect(boxingDay('2026-12-26T06:00:00')).toMatchObject({ phase: 'live', day: 1 });
    expect(boxingDay('2026-12-26T14:00:00')).toMatchObject({ phase: 'upcoming', day: 2, startsAt: at('2026-12-27T05:00:00').toISOString() });
    expect(boxingDay('2026-12-30T06:00:00')).toMatchObject({ phase: 'live', day: 5 });
    expect(boxingDay('2026-12-30T14:00:00')).toMatchObject({ phase: 'awaited' });
  });

  it('never says that a match without a start time is on, and drops it once its day has passed', () => {
    const count = (time: string) => openFixtures('vijay-hazare', [], at(time)).filter(({ startsAt }) => startsAt === at('2026-12-24T00:00:00').toISOString());
    expect(count('2026-12-24T12:00:00')[0]).toMatchObject({ phase: 'upcoming', hasTime: false });
    expect(count('2026-12-25T00:01:00')).toHaveLength(0);
  });
});

describe('searching by name', () => {
  it.each([
    ['V Kohli', 'virat kohli', true],
    ['V Kohli', 'kohli', true],
    ['JJ Bumrah', 'Jasprit Bumrah', true],
    ['SA Yadav', 'surya yadav', true],
    ['V Kohli', 'rohit kohli', false],
    ['V Kohli', 'virat', false],
    ['Shubman Gill', 'gill', true],
  ])('%s for "%s" is %s', (name, query, found) => {
    expect(isNamed(wordsOf(name), wordsOf(query))).toBe(found);
  });
});

it.each([
  ['India won by 5 wickets', 'won'],
  ['West Indies won by an innings and 3 runs', 'lost'],
  ['Tied. India won the super over', 'won'],
  ['Tied. Oman won the super over', 'lost'],
  ['Tied', 'tied'],
  ['Drawn', 'drawn'],
  ['No result', 'noResult'],
])('knows how India did when the result was "%s"', (result, outcome) => expect(outcomeFor(['India'], result)).toBe(outcome));

describe('rankings', () => {
  it('cover every category the ICC has, best first', () => {
    // Three formats for men, two for women, each with teams, batters, bowlers and all-rounders.
    expect(new Set(RANKINGS.map(({ isWomens, format, kind }) => `${isWomens} ${format} ${kind}`)).size).toBe(20);
    for (const { kind, rows } of RANKINGS) {
      const ratings = rows.map(([, rating]) => rating);
      expect(ratings).toHaveLength(5);
      expect(ratings).toEqual([...ratings].sort((a, b) => b - a));
      if (kind !== 'teams') for (const [name] of rows) expect(RANKED_PLAYERS[name]).toBeDefined();
    }
  });
});

it('reads the numbers of players from a list with quoted names', () => {
  const csv = 'identifier,name,unique_name,key_bcci,key_cricinfo,key_cricinfo_2\nabc,"Smith, J","Smith, J",7,11,12\ndef,A,A,,,\n';
  expect(readRegister(csv).slice(0, 2)).toEqual([
    { playerId: 'abc', numbers: ['11', '12'] },
    { playerId: 'def', numbers: [] },
  ]);
  expect(plainText('<a href="x">Tom &amp; Co</a>\n')).toBe('Tom & Co');
});

it('shows a first name only when it surely belongs to the player', () => {
  expect(fullName('V Kohli', ['Kohli', 'Virat Kohli'])).toBe('Virat Kohli');
  expect(fullName('MS Dhoni', ['Mahi', 'Rahul Dhoni'])).toBe('MS Dhoni');
  expect(fullName('Shubman Gill', ['S Gill'])).toBe('Shubman Gill');
});

describe('stored leagues', () => {
  const { pool, db } = connect(process.env.TEST_DATABASE_URL!);
  const sourceOf = (wanted: string) => SOURCES.find((source) => source.id === wanted)!;
  const bbl = sourceOf('bbl');
  const requests: IncomingMessage[] = [];
  let files: Record<string, unknown> = {};
  let etag = '"1"';
  const site = createServer((request, response) => {
    requests.push(request);
    if (request.headers['if-none-match'] === etag) return response.writeHead(304).end();
    response.writeHead(200, { etag }).end(request.url === '/register/names.csv' ? `identifier,name\n${id(H[0])},Hari PlayerA\n${id(H[0])},"Skipper, The"\n` : zip(files));
  });
  let url = '';
  const load = () => loadMatches(db, bbl, url, { force: true });
  const service = () => new LeagueService(db, () => new Date('2026-12-21T09:00:00Z'));

  beforeAll(async () => {
    await runMigrations(pool);
    await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  });
  beforeEach(async () => {
    await db.delete(leagueMatches);
    await db.delete(leagueLoads);
    requests.length = 0;
    etag = '"1"';
    files = {
      'README.txt': 'About these files',
      '1.json': matchFile(),
      '2.json': matchFile({ date: '2026-01-05', season: '2025/26', teams: ['Hobart Hurricanes', 'Perth Scorchers'], squads: [A, H] }),
    };
  });
  afterAll(async () => {
    site.close();
    await pool.end();
  });

  it('downloads a file only when it changed, and then stores only what is new or corrected', async () => {
    expect(await load()).toBe(2);
    expect(await load()).toBe(0);
    expect(await loadMatches(db, bbl, url)).toBe(0);
    expect(requests).toHaveLength(2);

    etag = '"2"';
    files['1.json'] = matchFile({ outcome: { winner: 'Hobart Hurricanes', by: { wickets: 3 } } });
    files['3.json'] = '{"info": "broken"}';
    expect(await load()).toBe(1);
    expect((await service().match('1')).result).toBe('Hobart Hurricanes won by 3 wickets');
    expect((await service().player(id(H[0]))).total.matches).toBe(2);
  });

  it('finds a player by another name', async () => {
    await load();
    expect(await loadNames(db, url, { force: true })).toBe(2);
    for (const query of ['hari', 'skipper']) expect((await service().search(query)).players).toEqual([{ id: id(H[0]), name: 'Hari PlayerA', team: 'Perth Scorchers', matches: 2, photo: null }]);
    expect((await service().player(id(H[0]))).name).toBe('Hari PlayerA');
    await db.delete(playerNames);
  });

  it('shows free photos with their author, and waits when Wikimedia is busy', async () => {
    await load();
    let isBusy = true;
    let height = 600;
    const wiki = createServer((request, response) => {
      const send = (body: unknown) => response.end(JSON.stringify(body));
      if (request.url === '/register/people.csv') return response.end(`identifier,name,key_cricinfo\n${id(H[0])},A,11\n${id(H[1]!)},B,12\n`);
      if (request.url!.startsWith('/sparql')) return send({ results: { bindings: [{ id: { value: '11' }, image: { value: 'http://commons.wikimedia.org/wiki/Special:FilePath/One%20player.jpg' } }] } });
      if (isBusy) {
        isBusy = false;
        return response.writeHead(429, { 'retry-after': '0.01' }).end();
      }
      const extmetadata = { Artist: { value: '<b>Ann</b>' }, LicenseShortName: { value: 'CC BY 4.0' }, LicenseUrl: { value: 'javascript:alert(1)' } };
      const picture = { thumburl: 'https://thumb.example/a/b/500px-One.jpg?from=api', thumbwidth: 500, thumbheight: height, descriptionurl: 'https://commons.example/One', extmetadata };
      send({ query: { pages: [{ title: 'File:One player.jpg', imageinfo: [picture] }, { title: 'File:Odd.jpg', imageinfo: [{ ...picture, extmetadata: [] }] }] } });
    });
    await new Promise<void>((resolve) => wiki.listen(0, '127.0.0.1', resolve));
    const at = `http://127.0.0.1:${(wiki.address() as AddressInfo).port}`;
    const loadAll = () => loadPhotos(db, { url: at, wikidata: `${at}/sparql`, commons: `${at}/api`, force: true });

    expect(await loadAll()).toBe(1);
    expect((await service().player(id(H[0]))).photo).toEqual({
      url: 'https://upload.wikimedia.org/a/b/500px-One.jpg',
      small: 'https://upload.wikimedia.org/a/b/250px-One.jpg',
      ratio: 0.83,
      author: 'Ann',
      licence: 'CC BY 4.0',
      licenceUrl: null,
      page: 'https://commons.example/One',
    });
    expect((await service().player(id(H[1]!))).photo).toBeNull();
    // A small square of a wide photo could miss the player.
    height = 300;
    await loadAll();
    expect((await service().detail('bbl')).leaders.runs[0]!.photo).toBeNull();
    wiki.close();
    await db.delete(playerPhotos);
  });

  it('calls a season by its year where fans do', async () => {
    files = { '9.json': matchFile({ date: '2008-04-18', season: '2007/08' }) };
    await loadMatches(db, sourceOf('ipl'), url, { force: true });
    expect((await service().detail('ipl')).seasons).toEqual(['2008']);
  });

  it('shows a season with its schedule, results and leaders', async () => {
    await load();
    const detail = await service().detail('bbl');
    expect(detail).toMatchObject({ season: '2026/27', seasons: ['2026/27', '2025/26'], matches: 1, formats: ['T20'] });
    const live = [{ teams: ['Melbourne Stars', 'Brisbane Heat'], phase: 'live', watch: { name: 'FanCode' } }];
    expect(detail.fixtures.filter(({ phase }) => phase === 'live')).toMatchObject(live);
    expect((await service().list())[0]).toMatchObject({ id: 'bbl', phase: 'ongoing', matches: 2, live });
    expect(detail.teams).toHaveLength(8);
    expect(detail.fixtures.some(({ startsAt }) => startsAt === '2026-12-20T08:15:00.000Z')).toBe(false);
    expect(detail.results).toMatchObject([{ id: '1', teams: [{ team: 'Perth Scorchers', score: '10/0 (0.2)' }, { score: '0/1 (0.1)' }], result: 'Perth Scorchers won by 10 runs' }]);
    expect(detail.leaders.runs).toEqual([{ playerId: id(H[0]), photo: null, name: H[0], team: 'Perth Scorchers', matches: 1, value: 10 }]);
    expect(detail.leaders.wickets).toMatchObject([{ name: H[10], value: 1 }]);

    const before = await service().detail('bbl', { season: '2025/26' });
    expect(before).toMatchObject({ season: '2025/26', fixtures: [], results: [{ id: '2' }] });
    await expect(service().detail('bbl', { season: '1999' })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('can show one team, or all seasons', async () => {
    await load();
    const all = await service().detail('bbl', { season: 'all', team: 'Hobart Hurricanes' });
    expect(all).toMatchObject({ season: 'all', team: 'Hobart Hurricanes', matches: 2, leaders: { runs: [{ name: A[0], value: 10 }] } });
    expect(all.leaders.wickets.map(({ name }) => name)).toEqual([A[10]]);
    expect(all.fixtures.every(({ teams }) => teams?.includes('Hobart Hurricanes'))).toBe(true);
    expect((await service().detail('bbl', { team: 'Nobody' })).team).toBe('');
  });

  it('sorts internationals into series, tournaments and formats', async () => {
    const T20I = { match_type: 'T20', team_type: 'international' };
    const nations = { teams: ['India', 'Sri Lanka'] as [string, string] };
    files = {
      '20.json': matchFile({ ...nations, info: { ...T20I, event: { name: "ICC Men's T20 World Cup" } }, season: '2025/26', date: '2026-02-20' }),
      '21.json': matchFile({ ...nations, info: { ...T20I, event: { name: 'Sri Lanka tour of India' } }, date: '2026-12-20' }),
      '22.json': matchFile({ ...nations, info: { ...T20I, event: undefined, gender: 'female' }, date: '2026-11-20' }),
    };
    await loadMatches(db, sourceOf('t20s'), url, { force: true });
    files = { '30.json': testMatch() };
    await loadMatches(db, sourceOf('tests'), url, { force: true });

    expect(await service().detail('t20-world-cup')).toMatchObject({ season: '2026', results: [{ id: '20', contest: "Men's T20 World Cup" }] });
    const tour = await service().detail('series', { series: 'Sri Lanka tour of India' });
    expect(tour).toMatchObject({ isSeries: true, season: '2026/27', results: [{ id: '21', format: 'T20I' }], fixtures: [{ stage: '2nd T20I' }, { stage: '3rd T20I' }] });
    expect(await service().detail('mens-t20is')).toMatchObject({ season: '2026', matches: 2, leaders: { runs: [{ value: 20, matches: 2 }] } });
    expect((await service().detail('mens-tests', { season: 'all' })).results[0]).toMatchObject({ teams: [{ score: '4/0 dec & 6/0' }, { score: '0/0' }] });
    await expect(service().detail('series', { series: 'Nothing' })).rejects.toMatchObject({ statusCode: 404 });
    await expect(service().detail('series')).rejects.toMatchObject({ statusCode: 404 });

    const { series } = await service().seriesList({ team: 'India' });
    expect(series.map(({ name }) => name).slice(0, 3)).toEqual(['Sri Lanka tour of India', 'Zimbabwe tour of India', 'Australia tour of India']);
    expect(series.at(-1)).toMatchObject({ name: 'Border-Gavaskar Trophy', formats: ['Test'], matches: 1, next: null });
    expect((await service().seriesList({ women: true })).series.map(({ name }) => name)).toEqual(['India Women tour of South Africa', 'India v Sri Lanka (women)']);
    expect((await service().seriesList({ year: '2025' })).series).toMatchObject([{ name: 'Border-Gavaskar Trophy' }]);

    const player = await service().player(id(H[0]));
    expect(player.total).toMatchObject({ matches: 4, innings: 5 });
    expect(player.career.map(({ title, rows }) => [title, rows.map(({ name, matches, runs }) => [name, matches, runs])])).toEqual([
      ['International', [['Tests', 1, 10], ['T20Is', 3, 30]]],
      ['ICC and Asia Cup tournaments', [["Men's T20 World Cup", 1, 10]]],
    ]);
    expect(player.recent.at(-1)).toMatchObject({ matchId: '30', batting: [{ runs: 4 }, { runs: 6 }], bowling: [] });

    const found = await service().search('india');
    // Mumbai Indians come after them.
    expect(found.teams).toMatchObject([{ name: 'India', isWomens: false }, { name: 'India', isWomens: true }, { name: 'Mumbai Indians', contests: "Women's Premier League" }]);
    expect(found.series[0]).toEqual({ name: 'Sri Lanka tour of India', season: '2026/27' });
    expect((await service().search('sri lanka v india')).series[0]).toEqual({ name: 'Sri Lanka tour of India', season: '2026/27' });
    expect((await service().search('icc')).leagues).toHaveLength(6);
  });

  it('adds up a team, also over its earlier names', async () => {
    files = {
      '40.json': matchFile({ teams: ['Royal Challengers Bangalore', 'Delhi Daredevils'], season: '2016', date: '2016-05-01' }),
      '41.json': matchFile({ teams: ['Delhi Capitals', 'Royal Challengers Bengaluru'], season: '2026', date: '2026-05-01', info: { event: { name: 'Indian Premier League', stage: 'Final' } } }),
    };
    await loadMatches(db, sourceOf('ipl'), url, { force: true });
    const team = await service().team('Delhi Daredevils');
    expect(team).toMatchObject({
      name: 'Delhi Capitals',
      formerNames: ['Delhi Daredevils'],
      isNational: false,
      years: ['2026', '2016'],
      record: { matches: 2, won: 1, lost: 1 },
      byContest: [{ id: 'ipl', isLeague: true, matches: 2, highest: { runs: 10, matchId: '41' }, lowest: null }],
      opponents: [{ team: 'Royal Challengers Bengaluru', matches: 2, won: 1 }],
      titles: [{ id: 'ipl', years: ['2026'] }],
      bestScores: [{ figures: '10*', matchId: '41', opponent: 'Royal Challengers Bengaluru' }],
      bestHauls: [{ figures: '1/0', matchId: '41' }],
      results: [{ id: '41', outcome: 'won' }, { id: '40', outcome: 'lost' }],
    });
    expect(await service().team('Delhi Capitals', { year: '2016', contest: 'nothing' })).toMatchObject({ contest: '', year: '2016', record: { matches: 1, lost: 1 }, results: [{ id: '40' }] });
    expect((await service().detail('ipl', { season: 'all' })).standings).toMatchObject([{ matches: 2, won: 1 }, { matches: 2, won: 1 }]);
    expect((await service().teamList()).find(({ name }) => name === 'Indian Premier League')!.teams).toEqual(['Delhi Capitals', 'Royal Challengers Bengaluru']);
    expect((await service().search('daredevils')).teams).toMatchObject([{ name: 'Delhi Capitals' }]);
    // Not a match yet, but a schedule.
    expect(await service().team('Perth Scorchers')).toMatchObject({ record: { matches: 0 }, fixtures: expect.arrayContaining([expect.objectContaining({ league: 'bbl' })]) });
    await expect(service().team('Nobody')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('lists the ongoing league first, even before any result is stored', async () => {
    const leagues = await service().list();
    expect(leagues[0]).toMatchObject({ id: 'bbl', phase: 'ongoing' });
    expect(leagues.find((league) => league.id === 'sa20')).toMatchObject({ phase: 'upcoming', next: { teams: ['Sunrisers Eastern Cape', 'Pretoria Capitals'] } });
    expect(leagues.find((league) => league.id === 'ipl')).toMatchObject({ phase: 'finished', next: null });
  });

  it('adds up a player over seasons', async () => {
    await load();
    const player = await service().player(id(H[0]));
    expect(player).toMatchObject({
      name: H[0],
      teams: ['Perth Scorchers'],
      total: { matches: 2, innings: 2, runs: 10, ballsFaced: 3, fours: 1, sixes: 1, highest: 10, highestNotOut: true, outs: 1, wickets: 0, bestWickets: null },
      career: [{ title: 'Leagues', rows: [{ league: 'bbl', name: 'Big Bash League', first: '2026-01-05', last: '2026-12-20', matches: 2 }] }],
    });
    expect(player.recent.map(({ matchId, opponent }) => [matchId, opponent])).toEqual([
      ['1', 'Hobart Hurricanes'],
      ['2', 'Hobart Hurricanes'],
    ]);
    expect((await service().player(id(H[10]!))).total).toMatchObject({ innings: 0, highest: null, ballsBowled: 3, conceded: 10, bestWickets: 1, bestRuns: 0 });
    await expect(service().player('nobody')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('finds leagues, teams, players and meetings', async () => {
    await load();
    const search = (query: string) => service().search(query);
    expect((await search('big bash')).leagues).toMatchObject([{ id: 'bbl' }, { id: 'wbbl' }]);
    expect(await search('scorch')).toMatchObject({ teams: [{ name: 'Perth Scorchers', contests: 'Big Bash League' }], matches: [{ id: '1' }, { id: '2' }] });
    expect((await search('hh v ps')).matches).toHaveLength(2);
    expect((await search('hurricanes vs scorchers')).matches).toHaveLength(2);
    expect((await search('hurricanes vs heat')).matches).toHaveLength(0);
    expect((await search('playera')).players).toHaveLength(2);
    expect(await search("'; drop table users; --")).toEqual({ leagues: [], teams: [], series: [], players: [], matches: [] });
  });
});
