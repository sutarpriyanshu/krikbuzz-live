import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, runMigrations } from '../src/db/client.js';
import { news } from '../src/db/schema.js';
import { merge, readArticle } from '../src/news/read.js';
import { CricketNews } from '../src/news/service.js';

const at = (time: string) => new Date(`2026-12-27T${time}Z`);
const now = at('15:00:00');
const lineOf = (title: string, url: string, more: object = {}) => JSON.stringify({ date: '2026-12-27T12:00:00.000Z', url, title, desc: '', lang: 'en', ...more });
const kohli = lineOf("Kohli's T20I hundred", 'https://www.thehindu.com/sport/kohli.ece');

describe('reading the lists', () => {
  it('names the paper and gives the time', () => {
    expect(readArticle(kohli, now)).toEqual({ url: 'https://www.thehindu.com/sport/kohli.ece', title: "Kohli's T20I hundred", source: 'The Hindu', at: '2026-12-27T12:00:00.000Z' });
    expect(readArticle(lineOf('Squad named for the Ashes', 'https://sports.ndtv.com/1'), now)).toMatchObject({ source: 'NDTV' });
  });

  it('knows a report by its summary', () => {
    const title = 'Carey takes epic catch with broken finger';
    expect(readArticle(lineOf(title, 'https://www.theage.com.au/1', { desc: 'He was batting an hour later.' }), now)).toMatchObject({ title });
    expect(readArticle(lineOf('Shami joins a party', 'https://www.theage.com.au/2', { desc: 'The cricketer said so on Sunday.' }), now)).toBeNull();
  });

  it.each([
    ['a site that is not listed', lineOf('Kohli out of T20I series', 'https://spam.example/cricket/1')],
    ['a site that only looks like a listed one', lineOf('Kohli out of T20I series', 'https://notwisden.com/1')],
    ['an article about something else', lineOf('Hurricane batters Mexico', 'https://www.thehindu.com/1')],
    ['another language', lineOf('Kohli out of T20I series', 'https://www.thehindu.com/1', { lang: 'ta' })],
    ['fantasy tips', lineOf('IND vs SL T20I Dream11 prediction', 'https://www.crictracker.com/a')],
    ['a front page', lineOf('Breaking News, Latest News, Cricket', 'https://www.hindustantimes.com/')],
    ['a list of articles', lineOf('Topic | Big Bash | The Age', 'https://www.theage.com.au/topic/1')],
    ['an address that is not a web page', lineOf('Kohli out of T20I series', 'javascript:alert(1)//wisden.com')],
    ['an unprotected address', lineOf('Kohli out of T20I series', 'http://wisden.com/a')],
    ['an old article that was found again', lineOf('Smith named T20 captain', 'https://www.theroar.com.au/2026/01/18/smith/')],
    ['a broken line', '{"lang":"en","title":"cricket'],
  ])('leaves out %s', (_, line) => {
    expect(readArticle(line, now)).toBeNull();
  });

  it.each([
    ['England lead in Test series - Daily Excelsior', 'https://www.dailyexcelsior.com/1', 'England lead in Test series'],
    ['India sweep T20I series 3-0 - OrissaPOST', 'https://www.orissapost.com/1', 'India sweep T20I series 3-0'],
    ['Murphy takes first wicket | The Age', 'https://www.theage.com.au/1', 'Murphy takes first wicket'],
    ['Pant - the wicket keeper - is back', 'https://www.theage.com.au/1', 'Pant - the wicket keeper - is back'],
  ])('tidies %s', (title, url, tidied) => {
    expect(readArticle(lineOf(title, url), now)?.title).toBe(tidied);
  });

  it('puts the newest first, without copies or old ones', () => {
    const first = readArticle(kohli, now)!;
    const copy = { ...first, url: 'https://wisden.com/copy', title: 'Kohli’s T20I Hundred', at: '2026-12-27T13:00:00.000Z' };
    const later = { ...first, url: 'https://wisden.com/b', title: 'Rain in Durban', at: '2026-12-27T14:00:00.000Z' };
    const old = { ...first, url: 'https://wisden.com/c', title: 'Old story', at: '2026-12-20T14:00:00.000Z' };
    expect(merge([copy, first, old, later, later], now)).toEqual([later, first]);
  });
});

describe('the news timer', () => {
  const { db, pool } = connect(process.env.TEST_DATABASE_URL!);
  let time = now;
  let asked: string[] = [];
  let files: Record<string, Response | Buffer> = {};
  const fetcher = (async (url: string) => {
    const name = url.replace('https://news.example/gdeltv3/gal/', '').replace('.gal.json.gz', '');
    asked.push(name);
    const file = files[name];
    if (file instanceof Response) return file;
    return file ? new Response(new Uint8Array(file)) : new Response('none', { status: 404 });
  }) as unknown as typeof fetch;
  const start = () => new CricketNews(db, 'https://news.example', { fetcher, now: () => time });

  beforeAll(() => runMigrations(pool));
  beforeEach(async () => {
    await db.delete(news);
    await db.insert(news).values({ items: [], nextAt: at('14:30:00') });
    time = now;
    asked = [];
    files = { '20261227143100': gzipSync(`${kohli}\n${lineOf('Weather', 'https://wisden.com/w')}\n`) };
  });
  afterAll(() => pool.end());

  it('reads each file once, for all servers', async () => {
    const [one, two] = [start(), start()];
    await Promise.all([one.tick(), two.tick()]);
    expect(asked).toEqual(['20261227143000', '20261227143100', '20261227143200', '20261227143300', '20261227143400']);
    expect(await two.overview()).toMatchObject({ updatedAt: time.toISOString(), items: [{ title: "Kohli's T20I hundred" }] });
    time = at('15:02:00');
    await one.tick();
    expect(asked).toHaveLength(5);
    time = at('15:03:00');
    await one.tick();
    expect(asked.slice(5)).toContain('20261227144500');
  });

  it('starts with the last day and catches up in steps', async () => {
    await db.delete(news);
    const service = start();
    await service.tick();
    expect(asked[0]).toBe('20261226150000');
    expect(asked).toHaveLength(40);
    await service.tick();
    expect(asked[40]).toBe('20261226170000');
  });

  it.each([
    ['fails', () => new Response('no', { status: 503 })],
    ['breaks off', () => gzipSync(kohli.repeat(50)).subarray(0, 60)],
  ])('reads a file again if it %s, and keeps the headlines', async (_, broken) => {
    const service = start();
    await service.tick();
    files['20261227144600'] = broken();
    time = at('15:05:00');
    await service.tick();
    expect(await service.status()).toMatchObject({ items: 1, lastError: expect.any(String) });
    files['20261227144600'] = gzipSync(lineOf('Rain stops the second Test', 'https://wisden.com/rain'));
    await service.tick();
    expect(await service.status()).toMatchObject({ items: 2, lastError: null });
  });
});
