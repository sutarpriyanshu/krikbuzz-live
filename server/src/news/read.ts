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
  'geosuper.tv': 'Geo Super',
  'ianslive.in': 'IANS',
  'reuters.com': 'Reuters',
  'apnews.com': 'AP',
  'thehindu.com': 'The Hindu',
  'indianexpress.com': 'The Indian Express',
  'hindustantimes.com': 'Hindustan Times',
  'economictimes.indiatimes.com': 'The Economic Times',
  'timesofindia.indiatimes.com': 'The Times of India',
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
  'orissapost.com': 'Orissa Post',
  'dawn.com': 'Dawn',
  'tribune.com.pk': 'The Express Tribune',
  'dailymirror.lk': 'Daily Mirror',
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

/** Words of the game, in the headline or the summary below it. */
const GAME =
  /\b(t20i?s?|odis?|wtc|world test championship|ipl|wpl|bbl\d*|wbbl|psl|sa20|ilt20|cpl|big bash|premier league t20|ranji|vijay hazare|vht|duleep|sheffield shield|bcci|pcb|icc|bgt|border-gavaskar|ashes|kkr|csk|rcb|batter|batsm[ae]n|batting|bowlers?|bowling|wickets?|innings|all ?- ?rounders?|spinners?|pacers?|pace attack|leg ?- ?spin|boxing day test|(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th) test|tests? (series|match|squad|captain|debut|cricket|hundred|century))\b/i;
/** A summary often says only that someone is a cricketer, in news about something else. So these count in the headline alone. */
const CRICKET = /\bcricket/i;

const MAX_AGE_MS = 3 * 86_400_000;
const MAX_ITEMS = 100;
const MAX_TITLE = 200;
/** An address can hold the date of an article, and old ones are sometimes found again. */
const DATE_IN_PATH = /\/(20\d\d)[/-](\d\d)[/-](\d\d)\b/;
/** Betting tips, fantasy teams, front pages and pages that only say where to watch aren't news. */
const NOT_NEWS = /\b(dream ?11|fantasy|betting|odds|live stream(ing)?|live score|breaking news|topic(?= \|)|when and where|where to watch|playing 11 prediction|horoscope)\b/i;

const articleBody = z.object({
  url: z.url({ protocol: /^https$/ }),
  title: z.string().trim().min(12),
  desc: z.string().catch(''),
  lang: z.literal('en'),
  date: z.iso.datetime(),
});

function sourceOf({ hostname }: URL): string | undefined {
  const domain = Object.keys(SOURCES).find((name) => hostname === name || hostname.endsWith(`.${name}`));
  return domain && SOURCES[domain];
}

function isOld({ pathname }: URL, now: Date): boolean {
  const [, year, month, day] = DATE_IN_PATH.exec(pathname) ?? [];
  return Boolean(year) && now.getTime() - Date.parse(`${year}-${month}-${day}`) > MAX_AGE_MS + 86_400_000;
}

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Without the name of the paper at the end. */
function tidy(title: string, source: string): string {
  const short = title.replace(/\s+/g, ' ').replace(/ \| [^|]*$/, '');
  const [, start, end] = /^(.*\S) ?[-–] ([^-–]+)$/.exec(short) ?? [];
  return (start && end && plain(end) === plain(source) ? start : short).trim();
}

/** One line of a file describes one article. Null if it isn't cricket news from a trusted paper. */
export function readArticle(line: string, now: Date): NewsItem | null {
  // Nearly all lines end here, so that a file with thousands of articles takes little time.
  if (!line.includes('"en"') || !(CRICKET.test(line) || GAME.test(line))) return null;
  let data: unknown;
  try {
    data = JSON.parse(line);
  } catch {
    return null;
  }
  const article = articleBody.safeParse(data);
  if (!article.success) return null;
  const { url, title, desc, date } = article.data;
  const address = new URL(url);
  const source = sourceOf(address);
  const isCricket = CRICKET.test(title) || GAME.test(title) || GAME.test(desc);
  if (!source || !isCricket || NOT_NEWS.test(title) || isOld(address, now)) return null;
  return { url, title: tidy(title, source).slice(0, MAX_TITLE), source, at: date };
}

/** Newest first, each article and each headline once, and nothing old. */
export function merge(items: NewsItem[], now: Date): NewsItem[] {
  const seen = new Set<string>();
  // Starting with the oldest, so that a copy doesn't take the place of the first report.
  return items
    .filter(({ at }) => now.getTime() - Date.parse(at) < MAX_AGE_MS)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .filter(({ url, title }) => {
      const isNew = !seen.has(url) && !seen.has(plain(title));
      seen.add(url).add(plain(title));
      return isNew;
    })
    .reverse()
    .slice(0, MAX_ITEMS);
}
