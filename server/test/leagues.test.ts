import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, runMigrations } from '../src/db/client.js';
import { leagueLoads, leagueMatches, playerNames } from '../src/db/schema.js';
import { SCHEDULES } from '../src/leagues/fixtures.js';
import { LEAGUES } from '../src/leagues/leagues.js';
import { loadLeague, loadNames } from '../src/leagues/loader.js';
import { openFixtures } from '../src/leagues/schedule.js';
import { readMatch } from '../src/leagues/scorecard.js';
import { fullName, isNamed, LeagueService, wordsOf } from '../src/leagues/service.js';
import { ball, matchFile, squad, zip } from './cricsheet.js';

const H = squad('H') as [string, ...string[]];
const A = squad('A') as [string, ...string[]];
const id = (name: string) => `id-${name.replace(/\W/g, '-')}`;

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
      // Every team plays equally often.
      const games = new Map<string, number>();
      for (const team of rows.flatMap(([, home, away]) => (home ? [home, away!] : []))) games.set(team, (games.get(team) ?? 0) + 1);
      expect(new Set(games.values()).size).toBe(1);
    }
  });

  it('goes from upcoming to live to awaited, and disappears once there is a result', () => {
    const phase = (time: string, played: { playedOn: string; teams: string[] }[] = []) =>
      openFixtures('bbl', played, at(time)).find(({ id }) => id === 'bbl-202612201345')?.phase;
    expect(phase('2026-12-20T13:44:00')).toBe('upcoming');
    expect(phase('2026-12-20T13:46:00')).toBe('live');
    expect(phase('2026-12-20T17:40:00')).toBe('awaited');
    expect(phase('2026-12-22T00:00:00', [{ playedOn: '2026-12-20', teams: ['Hobart Hurricanes', 'Perth Scorchers'] }])).toBeUndefined();
  });

  it('does not take one meeting of two teams for another', () => {
    const played = [{ playedOn: '2026-12-15', teams: ['Brisbane Heat', 'Sydney Sixers'] }];
    const left = openFixtures('bbl', played, at('2026-12-16T00:00:00')).filter(({ teams }) => teams?.includes('Brisbane Heat') && teams.includes('Sydney Sixers'));
    expect(left.map(({ id }) => id)).toEqual(['bbl-202612261235']);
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

it('shows a first name only when it surely belongs to the player', () => {
  expect(fullName('V Kohli', ['Kohli', 'Virat Kohli'])).toBe('Virat Kohli');
  expect(fullName('MS Dhoni', ['Mahi', 'Rahul Dhoni'])).toBe('MS Dhoni');
  expect(fullName('Shubman Gill', ['S Gill'])).toBe('Shubman Gill');
});

describe('stored leagues', () => {
  const { pool, db } = connect(process.env.TEST_DATABASE_URL!);
  const bbl = LEAGUES.find((league) => league.id === 'bbl')!;
  const requests: IncomingMessage[] = [];
  let files: Record<string, unknown> = {};
  let etag = '"1"';
  const site = createServer((request, response) => {
    requests.push(request);
    if (request.headers['if-none-match'] === etag) return response.writeHead(304).end();
    response.writeHead(200, { etag }).end(request.url === '/register/names.csv' ? `identifier,name\n${id(H[0])},Hari PlayerA\n${id(H[0])},"Skipper, The"\n` : zip(files));
  });
  let url = '';
  const load = () => loadLeague(db, bbl, url, { force: true });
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
    expect(await loadLeague(db, bbl, url)).toBe(0);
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
    for (const query of ['hari', 'skipper']) expect((await service().search(query)).players).toEqual([{ id: id(H[0]), name: 'Hari PlayerA', team: 'Perth Scorchers', matches: 2 }]);
    expect((await service().player(id(H[0]))).name).toBe('Hari PlayerA');
    await db.delete(playerNames);
  });

  it('calls a season by its year where fans do', async () => {
    files = { '9.json': matchFile({ date: '2008-04-18', season: '2007/08' }) };
    await loadLeague(db, LEAGUES.find((league) => league.id === 'ipl')!, url, { force: true });
    expect((await service().detail('ipl')).seasons).toEqual(['2008']);
  });

  it('shows a season with its schedule, results and leaders', async () => {
    await load();
    const detail = await service().detail('bbl');
    expect(detail).toMatchObject({ season: '2026/27', seasons: ['2026/27', '2025/26'], league: { phase: 'ongoing', matches: 2, watch: { name: 'FanCode' } } });
    expect(detail.league.live).toMatchObject([{ teams: ['Melbourne Stars', 'Brisbane Heat'], phase: 'live' }]);
    expect(detail.teams).toHaveLength(8);
    expect(detail.fixtures.some(({ id: fixture }) => fixture === 'bbl-202612201345')).toBe(false);
    expect(detail.results).toMatchObject([{ id: '1', teams: [{ team: 'Perth Scorchers', score: '10/0 (0.2)' }, { score: '0/1 (0.1)' }], result: 'Perth Scorchers won by 10 runs' }]);
    expect(detail.leaders.runs).toEqual([{ playerId: id(H[0]), name: H[0], team: 'Perth Scorchers', matches: 1, value: 10 }]);
    expect(detail.leaders.wickets).toMatchObject([{ name: H[10], value: 1 }]);

    const before = await service().detail('bbl', '2025/26');
    expect(before).toMatchObject({ season: '2025/26', fixtures: [], results: [{ id: '2' }] });
    await expect(service().detail('bbl', '1999')).rejects.toMatchObject({ statusCode: 404 });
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
      leagues: [{ league: 'bbl', first: '2026-01-05', last: '2026-12-20', matches: 2 }],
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
    expect(await search('scorch')).toMatchObject({ teams: [{ name: 'Perth Scorchers', leagueName: 'Big Bash League' }], matches: [{ id: '1' }, { id: '2' }] });
    expect((await search('hh v ps')).matches).toHaveLength(2);
    expect((await search('hurricanes vs scorchers')).matches).toHaveLength(2);
    expect((await search('hurricanes vs heat')).matches).toHaveLength(0);
    expect((await search('playera')).players).toHaveLength(2);
    expect(await search("'; drop table users; --")).toEqual({ leagues: [], teams: [], players: [], matches: [] });
  });
});
