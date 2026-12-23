import type { Section, Watch } from './types.js';

export interface League {
  id: string;
  name: string;
  /** What fans also type when they look for it. */
  short: string;
  section: Exclude<Section, 'formats'>;
  /** Cricsheet calls the IPL of 2008 "2007/08", while everyone else uses the year it was played in. */
  isNamedByYear?: true;
  /** What its matches are called at Cricsheet, for tournaments that are mixed in with other matches. */
  events?: string[];
  /** Who streams it in India. */
  watch: Watch | null;
}

export const JIOHOTSTAR: Watch = { name: 'JioHotstar', url: 'https://www.hotstar.com/in/sports/cricket' };
export const FANCODE: Watch = { name: 'FanCode', url: 'https://www.fancode.com/cricket' };

const icc = (id: string, name: string, short: string, events: string[]): League => ({ id, name, short, section: 'tournaments', isNamedByYear: true, events, watch: JIOHOTSTAR });
const league = (id: string, name: string, short: string, watch: Watch | null = null): League => ({ id, name, short, section: 'leagues', watch });
const domestic = (id: string, name: string, short: string, watch: Watch | null = null): League => ({ id, name, short, section: 'domestic', watch });

export const LEAGUES: League[] = [
  league('bbl', 'Big Bash League', 'BBL', FANCODE),
  league('sa20', 'SA20', 'SA20', JIOHOTSTAR),
  { ...league('wpl', "Women's Premier League", 'WPL', JIOHOTSTAR), isNamedByYear: true },
  { ...league('ipl', 'Indian Premier League', 'IPL', JIOHOTSTAR), isNamedByYear: true },
  league('ilt20', 'International League T20', 'ILT20'),
  league('wbbl', "Women's Big Bash League", 'WBBL'),
  league('psl', 'Pakistan Super League', 'PSL'),
  league('cpl', 'Caribbean Premier League', 'CPL'),
  league('bpl', 'Bangladesh Premier League', 'BPL'),
  league('lpl', 'Lanka Premier League', 'LPL'),
  league('mlc', 'Major League Cricket', 'MLC'),
  league('hundred', 'The Hundred', "Men's Hundred"),
  league('hundred-women', "The Hundred Women's", "Women's Hundred"),

  icc('world-cup', "Men's World Cup", 'ICC ODI CWC', ['ICC Cricket World Cup', 'ICC World Cup', 'World Cup']),
  icc('t20-world-cup', "Men's T20 World Cup", 'ICC World Twenty20', ["ICC Men's T20 World Cup", 'ICC World Twenty20', 'World T20']),
  icc('champions-trophy', 'Champions Trophy', "ICC Men's", ['ICC Champions Trophy']),
  icc('test-championship', 'World Test Championship final', 'ICC WTC', ['ICC World Test Championship']),
  icc('womens-world-cup', "Women's World Cup", 'ICC ODI CWC', ["ICC Women's World Cup", "Women's World Cup"]),
  icc('womens-t20-world-cup', "Women's T20 World Cup", 'ICC World Twenty20', ["ICC Women's T20 World Cup", "ICC Women's World Twenty20", "Women's World T20"]),
  icc('asia-cup', "Men's Asia Cup", 'ACC', ['Asia Cup', "Men's T20 Asia Cup"]),
  icc('womens-asia-cup', "Women's Asia Cup", 'ACC', ["Women's Asia Cup", "Women's Twenty20 Asia Cup", "Asian Cricket Council Women's Twenty20 Asia Cup"]),

  domestic('vijay-hazare', 'Vijay Hazare Trophy', 'VHT India one-day', JIOHOTSTAR),
  domestic('mushtaq-ali', 'Syed Mushtaq Ali Trophy', 'SMAT India T20', JIOHOTSTAR),
  domestic('county', 'County Championship', 'England first-class'),
  domestic('one-day-cup', 'One-Day Cup', 'England Royal London'),
  domestic('blast', 'T20 Blast', 'England Vitality'),
  domestic('shield', 'Sheffield Shield', 'Australia first-class'),
  domestic('australia-cup', 'Australian One-Day Cup', 'Marsh Cup'),
  domestic('plunket', 'Plunket Shield', 'New Zealand first-class'),
  domestic('super-smash', "Men's Super Smash", 'New Zealand T20'),
  domestic('super-smash-women', "Women's Super Smash", 'New Zealand T20'),
  domestic('csa-t20', 'CSA T20 Challenge', 'South Africa'),
];

/** All leagues for women have it in their name. */
export const isWomensLeague = ({ name }: Pick<League, 'name'>) => name.includes("Women's");

export const leagueById = (id: string) => LEAGUES.find((item) => item.id === id);

/** International matches outside the tournaments above are stored as this league, and found by the name of their series. */
export const SERIES = 'series';

/** A file at Cricsheet, and which league its matches belong to. */
export interface Source {
  id: string;
  file: string;
  leagueOf: (match: { event: string; isWomens: boolean }) => string;
}

const source = (id: string, file: string, leagueOf: Source['leagueOf'] = () => id): Source => ({ id, file: `${file}_json.zip`, leagueOf });

const TOURNAMENT_OF = new Map(LEAGUES.flatMap(({ id, events = [] }) => events.map((event) => [event, id] as const)));
const internationals = (id: string, file: string) => source(id, file, ({ event }) => TOURNAMENT_OF.get(event) ?? SERIES);

/** In the order they are loaded, so the ones asked for most come first. */
export const SOURCES: Source[] = [
  source('ipl', 'ipl'),
  source('bbl', 'bbl'),
  source('sa20', 'sat'),
  source('wpl', 'wpl'),
  source('ilt20', 'ilt'),
  source('wbbl', 'wbb'),
  internationals('t20s', 't20s'),
  internationals('odis', 'odis'),
  internationals('tests', 'tests'),
  source('mushtaq-ali', 'sma'),
  source('psl', 'psl'),
  source('cpl', 'cpl'),
  source('bpl', 'bpl'),
  source('lpl', 'lpl'),
  source('mlc', 'mlc'),
  source('hundred', 'hnd', ({ isWomens }) => (isWomens ? 'hundred-women' : 'hundred')),
  source('super-smash', 'ssm', ({ isWomens }) => (isWomens ? 'super-smash-women' : 'super-smash')),
  source('csa-t20', 'ctc'),
  source('blast', 'ntb'),
  source('one-day-cup', 'rlc'),
  source('australia-cup', 'odc'),
  source('shield', 'ssh'),
  source('plunket', 'pks'),
  source('county', 'cch'),
];

/** Leagues with a schedule only, because no free source has their scorecards. */
export const hasCards = (id: string) => id !== 'vijay-hazare';

/** Pages with every international of one format, by year. */
export const FORMATS = [
  { id: 'mens-tests', name: "Men's Tests", format: 'Test', isWomens: false },
  { id: 'mens-odis', name: "Men's ODIs", format: 'ODI', isWomens: false },
  { id: 'mens-t20is', name: "Men's T20Is", format: 'T20I', isWomens: false },
  { id: 'womens-tests', name: "Women's Tests", format: 'Test', isWomens: true },
  { id: 'womens-odis', name: "Women's ODIs", format: 'ODI', isWomens: true },
  { id: 'womens-t20is', name: "Women's T20Is", format: 'T20I', isWomens: true },
] as const;

/** The teams whose series are shown first. The rest are one tap away. */
export const MAIN_TEAMS = ['Afghanistan', 'Australia', 'Bangladesh', 'England', 'India', 'Ireland', 'New Zealand', 'Pakistan', 'South Africa', 'Sri Lanka', 'West Indies', 'Zimbabwe'];
