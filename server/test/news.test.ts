import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, runMigrations } from '../src/db/client.js';
import { news } from '../src/db/schema.js';
import { merge, readArticles, tidy } from '../src/news/read.js';
import { CricketNews } from '../src/news/service.js';

const article = (title: string, url: string, seendate = '20261227T120000Z') => ({ url, title, seendate, domain: 'x', language: 'English' });
const kohli = article('Kohli hits a hundred in Pune', 'https://www.thehindu.com/sport/cricket/kohli/article1.ece');
const answerOf = (...articles: unknown[]) => JSON.stringify({ articles });
const at = (time: string) => new Date(`2026-12-27T${time}Z`);

describe('reading headlines', () => {
  it('names the paper and gives the time', () => {
    expect(readArticles(answerOf(kohli), at('15:00:00'))).toEqual([{ url: kohli.url, title: kohli.title, source: 'The Hindu', at: '2026-12-27T12:00:00.000Z' }]);
    expect(readArticles(answerOf(article('England name their squad', 'https://sports.ndtv.com/cricket/squad-1')), at('15:00:00'))).toMatchObject([{ source: 'NDTV' }]);
  });

  it.each([
    ['a site that is not listed', article('Kohli hits a hundred', 'https://spam.example/cricket/1')],
    ['a site that only looks like a listed one', article('Kohli hits a hundred', 'https://notwisden.com/cricket/1')],
    ['an article about something else', article('Kohli meets his fans at a tiger reserve', 'https://www.thehindu.com/movies/actor.ece')],
    ['fantasy tips', article('IND vs SL Dream11 prediction and tips', 'https://www.crictracker.com/a')],
    ['an address that is not a web page', article('Kohli hits a hundred', 'javascript:alert(1)//wisden.com')],
    ['an unprotected address', article('Kohli hits a hundred', 'http://wisden.com/a')],
    ['an old article that was found again', article('Smith named T20 captain', 'https://www.theroar.com.au/2026/01/18/smith/')],
    ['an odd article', { title: 5 }],
  ])('leaves out %s', (_, item) => {
    expect(readArticles(answerOf(item, kohli), at('15:00:00'))).toHaveLength(1);
  });

  it('tells an error from an empty answer', () => {
    expect(readArticles('Please limit requests to one every 5 seconds', at('15:00:00'))).toBeNull();
    expect(readArticles('{}', at('15:00:00'))).toEqual([]);
  });

  it.each([
    ['Jamieson equals Hadlee 45 - year - old record | The Shillong Times', '/2026/12/27/jamieson-equals-hadlees-45-year-old-record/', "Jamieson equals Hadlee's 45-year-old record"],
    ['Historic ! Root first to 7 , 000 runs', '/historic-root', 'Historic! Root first to 7,000 runs'],
    ['  He doesnt miss : Dube on India total of 259 / 6 ( 20 ov )', '', "He doesn't miss: Dube on India total of 259/6 (20 ov)"],
    ['They were out , and theyre fine', '', "They were out, and they're fine"],
  ])('tidies %s', (title, path, tidied) => {
    expect(tidy(title, path)).toBe(tidied);
  });

  it('puts the newest first, without copies or old ones', () => {
    const [first] = readArticles(answerOf(kohli), at('15:00:00'))!;
    const copy = { ...first!, url: 'https://wisden.com/copy', title: 'Kohli hits a hundred in Pune!', at: '2026-12-27T13:00:00.000Z' };
    const later = { ...first!, url: 'https://wisden.com/b', title: 'Rain in Durban', at: '2026-12-27T14:00:00.000Z' };
    const old = { ...first!, url: 'https://wisden.com/c', title: 'Old story', at: '2026-12-20T14:00:00.000Z' };
    expect(merge([first!, copy, old, later, later], at('15:00:00'))).toEqual([later, first]);
  });
});

it('keeps the better written copy of a headline, with the time of the first', () => {
  const poor = { url: 'https://prokerala.com/1', title: 'Hadlee record falls', source: 'Prokerala', at: '2026-12-27T12:00:00.000Z' };
  const good = { url: 'https://ianslive.in/1', title: "Hadlee's record falls", source: 'IANS', at: '2026-12-27T13:00:00.000Z' };
  const kept = { ...good, at: poor.at };
  expect(merge([good, poor], at('15:00:00'))).toEqual([kept]);
  expect(merge([kept, poor, good], at('15:00:00'))).toEqual([kept]);
});

describe('the news timer', () => {
  const { db, pool } = connect(process.env.TEST_DATABASE_URL!);
  let now = at('12:30:00');
  let answer = answerOf(kohli);
  let asked: string[] = [];
  let busyFor = 0;
  const fetcher = (async (url: string) => {
    asked.push(url);
    return busyFor-- > 0 ? new Response('Please limit requests', { status: 429 }) : new Response(answer);
  }) as unknown as typeof fetch;
  const start = () => new CricketNews(db, 'https://news.example', { fetcher, now: () => now, pauseMs: 0 });

  beforeAll(() => runMigrations(pool));
  beforeEach(async () => {
    await db.delete(news);
    now = at('12:30:00');
    answer = answerOf(kohli);
    asked = [];
    busyFor = 0;
  });
  afterAll(() => pool.end());

  it('asks every half hour, once for all servers', async () => {
    const [one, two] = [start(), start()];
    await Promise.all([one.tick(), two.tick()]);
    expect(asked).toHaveLength(1);
    expect(await two.overview()).toMatchObject({ updatedAt: now.toISOString(), items: [{ title: kohli.title }] });
    now = at('12:59:00');
    await one.tick();
    expect(asked).toHaveLength(1);
    now = at('13:00:00');
    await one.tick();
    expect(asked).toHaveLength(2);
  });

  it('tries a few times while the service is busy', async () => {
    const service = start();
    busyFor = 3;
    await service.tick();
    expect(asked).toHaveLength(4);
    expect(await service.status()).toMatchObject({ items: 1, lastError: null });
    busyFor = 9;
    now = at('13:00:00');
    await service.tick();
    expect(asked).toHaveLength(9);
    expect(await service.status()).toMatchObject({ items: 1, lastError: 'HTTP 429: Please limit requests' });
  });

  it('keeps the headlines when the service fails, and tries again sooner', async () => {
    const service = start();
    await service.tick();
    answer = 'Please limit requests';
    now = at('13:00:00');
    await service.tick();
    expect(await service.status()).toMatchObject({ items: 1, lastError: 'HTTP 200: Please limit requests' });
    now = at('13:05:00');
    answer = answerOf(article('Rain stops the second Test', 'https://wisden.com/rain', '20261227T130400Z'));
    await service.tick();
    expect(await service.status()).toMatchObject({ items: 2, lastError: null });
  });
});
