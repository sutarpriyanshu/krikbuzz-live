import { z } from 'zod';
import type { NewsItem } from './types.js';

/** Papers, agencies and sites that are trusted, by their web address. */
const SOURCES: Record<string, string> = {
  'espncricinfo.com': 'ESPNcricinfo',
  'icc-cricket.com': 'ICC',
  'cricket.com.au': 'Cricket Australia',
  'wisden.com': 'Wisden',
  'crictracker.com': 'CricTracker',
  'theroar.com.au': 'The Roar',
  'ianslive.in': 'IANS',
  'reuters.com': 'Reuters',
  'apnews.com': 'AP',
  'thehindu.com': 'The Hindu',
  'indianexpress.com': 'The Indian Express',
  'hindustantimes.com': 'Hindustan Times',
  'indiatimes.com': 'The Times of India',
  'tribuneindia.com': 'The Tribune',
  'telegraphindia.com': 'The Telegraph India',
  'deccanherald.com': 'Deccan Herald',
  'freepressjournal.in': 'The Free Press Journal',
  'theshillongtimes.com': 'The Shillong Times',
  'dailyexcelsior.com': 'Daily Excelsior',
  'kashmirreader.com': 'Kashmir Reader',
  'siasat.com': 'The Siasat Daily',
  'livemint.com': 'Mint',
  'moneycontrol.com': 'Moneycontrol',
  'indiatoday.in': 'India Today',
  'news18.com': 'News18',
  'ndtv.com': 'NDTV',
  'rediff.com': 'Rediff',
  'prokerala.com': 'Prokerala',
  'dawn.com': 'Dawn',
  'bdnews24.com': 'bdnews24',
  'thedailystar.net': 'The Daily Star',
  'gdnonline.com': 'Gulf Daily News',
  'timesofoman.com': 'Times of Oman',
  'channelafrica.co.za': 'Channel Africa',
  'citizen.co.za': 'The Citizen',
  'abc.net.au': 'ABC',
  'smh.com.au': 'The Sydney Morning Herald',
  'theage.com.au': 'The Age',
  'bendigoadvertiser.com.au': 'Bendigo Advertiser',
  'stuff.co.nz': 'Stuff',
  'nzherald.co.nz': 'The New Zealand Herald',
  'bbc.co.uk': 'BBC',
  'bbc.com': 'BBC',
  'theguardian.com': 'The Guardian',
  'independent.co.uk': 'The Independent',
  'the-independent.com': 'The Independent',
  'skysports.com': 'Sky Sports',
};

/** Many articles mention cricket only in passing, so the headline or the address must say that they are about it. */
const CRICKET =
  /\b(cricket(ers?|ing)?|t20i?s?|odis?|wtc|world test championship|ipl|wpl|bbl\d*|wbbl|psl|sa20|ilt20|cpl|big bash|premier league t20|ranji|vijay hazare|vht|duleep|sheffield shield|bcci|pcb|icc|bgt|border-gavaskar|ashes|kkr|csk|rcb|batters?|batsm[ae]n|batting|bowlers?|bowling|wickets?|innings|all ?- ?rounders?|spinners?|pacers?|pace attack|leg ?- ?spin|boxing day test|(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th) test|tests? (series|match|squad|captain|debut|cricket|hundred|century))\b/i;

const MAX_AGE_MS = 3 * 86_400_000;
const MAX_ITEMS = 60;
const MAX_TITLE = 200;
/** An address can hold the date of an article, and old ones are sometimes found again. */
const DATE_IN_PATH = /\/(20\d\d)[/-](\d\d)[/-](\d\d)\b/;
/** Betting tips, fantasy teams and pages that only say where to watch aren't news. */
const NOT_NEWS = /\b(dream ?11|fantasy|betting|odds|live stream(ing)?|when and where|where to watch|playing 11 prediction|horoscope)\b/i;

const articleBody = z.object({ url: z.url({ protocol: /^https$/ }), title: z.string().trim().min(12), seendate: z.string().regex(/^\d{8}T\d{6}Z$/) });

function sourceOf({ hostname }: URL): string | undefined {
  const domain = Object.keys(SOURCES).find((name) => hostname === name || hostname.endsWith(`.${name}`));
  return domain && SOURCES[domain];
}

function isOld({ pathname }: URL, now: Date): boolean {
  const [, year, month, day] = DATE_IN_PATH.exec(pathname) ?? [];
  return Boolean(year) && now.getTime() - Date.parse(`${year}-${month}-${day}`) > MAX_AGE_MS + 86_400_000;
}

const SHORT_FORMS = /\b(do|does|did|is|was|were|are|ca|wo|would|could|should|has|have)nt\b/gi;

/**
 * The titles arrive without apostrophes and with spaces around every sign, such as "Hadlee record
 * of 7 , 000 runs". The address often still tells that it was "Hadlee's".
 */
export function tidy(title: string, path = ''): string {
  const words = path.toLowerCase().split(/[^a-z0-9]+/);
  const owns = (word: string) => !words.includes(word) && words.includes(`${word}s`);
  return title
    .replace(/ \| [^|]*$/, '')
    .replace(/\b[a-z]{2,}\b/gi, (word) => (owns(word.toLowerCase()) ? `${word}'s` : word))
    .replace(SHORT_FORMS, "$1n't")
    .replace(/\b(they|you|we)(re|ve)\b/gi, (word, who: string, rest: string) => (/^were$/i.test(word) ? word : `${who}'${rest}`))
    .replace(/\s+/g, ' ')
    .replace(/ ([,.:;!?%)\]])/g, '$1')
    .replace(/([([]) /g, '$1')
    .replace(/(\d) ([-/]) (\d)/g, '$1$2$3')
    .replace(/(\d)([,.]) (\d)/g, '$1$2$3')
    .replace(/(\w) - (?=\w)/g, '$1-')
    .trim();
}

const timeOf = (seen: string) => seen.replace(/^(....)(..)(..)T(..)(..)(..)Z$/, '$1-$2-$3T$4:$5:$6.000Z');
/** The same for every copy of a headline, also for one that lost its apostrophes for good. */
const plain = (title: string) => title.toLowerCase().replace(/'s\b/g, '').replace(/[^a-z0-9]/g, '');

const apostrophes = ({ title }: NewsItem) => title.split("'").length;

/** Null if this isn't an answer at all. The service reports its errors as plain text. */
export function readArticles(text: string, now: Date): NewsItem[] | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const answer = z.object({ articles: z.array(z.unknown()).default([]) }).safeParse(data);
  if (!answer.success) return null;
  return answer.data.articles.flatMap((value) => {
    const article = articleBody.safeParse(value);
    if (!article.success) return [];
    const { url, title, seendate } = article.data;
    const address = new URL(url);
    const source = sourceOf(address);
    const isCricket = CRICKET.test(title) || /cricket/i.test(`${address.hostname}${address.pathname}`);
    if (!source || !isCricket || NOT_NEWS.test(title) || isOld(address, now)) return [];
    return [{ url, title: tidy(title, address.pathname).slice(0, MAX_TITLE), source, at: timeOf(seendate) }];
  });
}

/** Newest first, each article and each headline once, and nothing old. */
export function merge(items: NewsItem[], now: Date): NewsItem[] {
  const byTitle = new Map<string, NewsItem>();
  const urls = new Set<string>();
  const recent = items.filter(({ at }) => now.getTime() - Date.parse(at) < MAX_AGE_MS).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const item of recent) {
    const first = byTitle.get(plain(item.title));
    if (!first && urls.has(item.url)) continue;
    urls.add(item.url);
    // Of two copies, the one with its apostrophes reads better. The time stays that of the first.
    if (!first || apostrophes(item) > apostrophes(first)) byTitle.set(plain(item.title), { ...item, at: first?.at ?? item.at });
  }
  return [...byTitle.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, MAX_ITEMS);
}
