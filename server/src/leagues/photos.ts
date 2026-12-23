import { setTimeout as sleep } from 'node:timers/promises';
import { desc, eq, notInArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { leagueLoads, leaguePerformances as line, playerPhotos } from '../db/schema.js';
import type { Photo } from './types.js';

const WIKIDATA = 'https://query.wikidata.org/sparql';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const CHECK_AFTER_MS = 3 * 86_400_000;
const TIMEOUT_MS = 90_000;
const FILES_PER_REQUEST = 50;
const PAUSE_MS = 3000;
const ATTEMPTS = 6;
const MAX_WAIT_MS = 60_000;
/** Wikimedia keeps only certain widths ready. These are two of them. */
const WIDTH = 500;
const SMALL_WIDTH = 250;
/** In a wide photo the player can stand anywhere, so a small square of it often shows only grass. */
const WIDEST_SMALL = 1.15;
/** Wikimedia asks programs to say what they are. */
const HEADERS = { 'user-agent': 'cricket-stats-app/1.0' };

/** Everyone in Wikidata with a number at ESPNcricinfo (P2697) and a photo (P18). */
const QUERY = 'SELECT ?id ?image WHERE { ?player wdt:P2697 ?id; wdt:P18 ?image. }';

const people = z.object({ results: z.object({ bindings: z.array(z.object({ id: z.object({ value: z.string() }), image: z.object({ value: z.string() }) })) }) });
const text = z.object({ value: z.coerce.string() }).optional();
const imageInfo = z.object({
  thumburl: z.url(),
  thumbwidth: z.number().positive(),
  thumbheight: z.number().positive(),
  descriptionurl: z.url({ protocol: /^https$/ }),
  // An empty one comes as a list.
  extmetadata: z.object({ Artist: text, LicenseShortName: text, LicenseUrl: text }).catch({}),
});
type ImageInfo = z.infer<typeof imageInfo>;
const files = z.object({
  query: z.object({
    normalized: z.array(z.object({ from: z.string(), to: z.string() })).default([]),
    pages: z.array(
      z.object({
        title: z.string(),
        // One odd file shouldn't keep all the others out.
        imageinfo: z.array(imageInfo).optional().catch(undefined),
      }),
    ),
  }),
});

interface Options {
  /** Cricsheet, for its list of players and their numbers elsewhere. */
  url: string;
  signal?: AbortSignal;
  force?: boolean;
  wikidata?: string;
  commons?: string;
  pauseMs?: number;
}

/** Finds a free photo for as many stored players as possible, and returns how many. */
export async function loadPhotos(db: Db, { url, signal, force, wikidata = WIKIDATA, commons = COMMONS, pauseMs = PAUSE_MS }: Options): Promise<number> {
  const [last] = await db.select().from(leagueLoads).where(eq(leagueLoads.source, 'photos'));
  if (last && !force && Date.now() - last.checkedAt.getTime() < CHECK_AFTER_MS) return 0;

  const get = async (address: string, init: RequestInit = {}) => {
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(address, { ...init, headers: HEADERS, signal: AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), ...(signal ? [signal] : [])]) });
      if (response.ok) return response;
      const isBusy = response.status === 429 || response.status === 503;
      if (!isBusy || attempt === ATTEMPTS) throw new Error(`${address.split('?')[0]}: HTTP ${response.status}`);
      const seconds = Number(response.headers.get('retry-after')) || 10 * attempt;
      await sleep(Math.min(seconds * 1000, MAX_WAIT_MS), undefined, { signal });
    }
  };
  const register = await (await get(`${url}/register/people.csv`)).text();
  const { results } = people.parse(await (await get(`${wikidata}?format=json&query=${encodeURIComponent(QUERY)}`)).json());
  const fileOf = new Map(results.bindings.map(({ id, image }) => [id.value, fileName(image.value)]));

  // Those with the most matches come first, because loading takes some minutes.
  const played = await db.select({ id: line.playerId }).from(line).groupBy(line.playerId).orderBy(desc(sql`count(*)`));
  const numbersOf = new Map(readRegister(register).map(({ playerId, numbers }) => [playerId, numbers]));
  const wanted = played.flatMap(({ id }) => {
    const file = numbersOf.get(id)?.map((number) => fileOf.get(number)).find(Boolean);
    return file ? [{ playerId: id, file }] : [];
  });

  const found = new Set<string>();
  const names = [...new Set(wanted.map(({ file }) => file))];
  for (let i = 0; i < names.length; i += FILES_PER_REQUEST) {
    // One request at a time with a rest in between, as Wikimedia asks.
    if (i > 0) await sleep(pauseMs, undefined, { signal });
    const batch = names.slice(i, i + FILES_PER_REQUEST);
    const body = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      prop: 'imageinfo',
      iiprop: 'url|extmetadata',
      iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl',
      iiurlwidth: String(WIDTH),
      titles: batch.join('|'),
    });
    const { query } = files.parse(await (await get(commons, { method: 'POST', body })).json());
    const pages = new Map(query.pages.map((page) => [page.title, page.imageinfo?.[0]]));
    const titles = new Map(query.normalized.map(({ from, to }) => [from, to]));
    const rows = wanted.flatMap(({ playerId, file }) => {
      const info = batch.includes(file) && pages.get(titles.get(file) ?? file);
      // Without a licence, nobody may show it.
      return info && info.extmetadata.LicenseShortName ? [{ playerId, photo: toPhoto(info) }] : [];
    });
    if (rows.length === 0) continue;
    await db.insert(playerPhotos).values(rows).onConflictDoUpdate({ target: playerPhotos.playerId, set: { photo: sql`excluded.photo` } });
    for (const { playerId } of rows) found.add(playerId);
  }
  if (found.size === 0) throw new Error('No photos were found');

  // A photo that Wikimedia took down goes from here too.
  await db.delete(playerPhotos).where(notInArray(playerPhotos.playerId, [...found]));
  const checkedAt = new Date();
  await db.insert(leagueLoads).values({ source: 'photos', checkedAt }).onConflictDoUpdate({ target: leagueLoads.source, set: { checkedAt } });
  return found.size;
}

/** Each player's numbers at ESPNcricinfo, where a few have more than one. */
export function readRegister(csv: string) {
  const [head = '', ...rows] = csv.split(/\r?\n/);
  const columns = head.split(',').flatMap((name, i) => (name.startsWith('key_cricinfo') ? [i] : []));
  return rows.map((row) => {
    // A quoted name can hold a comma. No other column does.
    const cells = row.replace(/"[^"]*"/g, '').split(',');
    return { playerId: cells[0]!, numbers: columns.map((i) => cells[i]).filter((number): number is string => Boolean(number)) };
  });
}

/** Wikidata gives addresses that end in the file's name. */
const fileName = (image: string) => `File:${decodeURIComponent(image.slice(image.lastIndexOf('/') + 1)).replaceAll('_', ' ')}`;

function toPhoto({ thumburl, thumbwidth, thumbheight, descriptionurl, extmetadata }: ImageInfo): Photo {
  // The API names another host and adds tracking. The usual address of the same picture has neither.
  const { pathname } = new URL(thumburl);
  const ratio = Math.round((thumbwidth / thumbheight) * 100) / 100;
  const url = `https://upload.wikimedia.org${pathname}`;
  return {
    url,
    // A photo narrower than the wanted width comes as it is, and stays so here.
    small: ratio > WIDEST_SMALL ? null : url.replace(`/${WIDTH}px-`, `/${SMALL_WIDTH}px-`),
    ratio,
    author: plainText(extmetadata.Artist?.value ?? '').slice(0, 120) || 'Unknown author',
    licence: plainText(extmetadata.LicenseShortName?.value ?? ''),
    licenceUrl: /^https?:\/\//.test(extmetadata.LicenseUrl?.value ?? '') ? extmetadata.LicenseUrl!.value : null,
    page: descriptionurl,
  };
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', '#39': "'", '#039': "'", nbsp: ' ', lt: '<', gt: '>' };

/** The author comes as HTML. The page shows it as text, so this is for looks, not for safety. */
export const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#?\w+);/g, (whole, name: string) => ENTITIES[name] ?? whole)
    .replace(/\s+/g, ' ')
    .trim();
