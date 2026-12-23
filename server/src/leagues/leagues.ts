import type { Watch } from './types.js';

export interface League {
  id: string;
  name: string;
  /** What fans also type when they look for it. */
  short: string;
  /** The name of its file at Cricsheet. */
  file: string;
  /** Cricsheet calls the IPL of 2008 "2007/08", while everyone else uses the year it was played in. */
  isNamedByYear?: true;
  /** Who streams it in India. */
  watch: Watch | null;
}

const JIOHOTSTAR: Watch = { name: 'JioHotstar', url: 'https://www.hotstar.com/in/sports/cricket' };
const FANCODE: Watch = { name: 'FanCode', url: 'https://www.fancode.com/cricket' };

export const LEAGUES: League[] = [
  { id: 'bbl', name: 'Big Bash League', short: 'BBL', file: 'bbl_json.zip', watch: FANCODE },
  { id: 'sa20', name: 'SA20', short: 'SA20', file: 'sat_json.zip', watch: JIOHOTSTAR },
  { id: 'wpl', name: "Women's Premier League", short: 'WPL', file: 'wpl_json.zip', isNamedByYear: true, watch: JIOHOTSTAR },
  { id: 'ipl', name: 'Indian Premier League', short: 'IPL', file: 'ipl_json.zip', isNamedByYear: true, watch: JIOHOTSTAR },
  { id: 'ilt20', name: 'International League T20', short: 'ILT20', file: 'ilt_json.zip', watch: null },
  { id: 'wbbl', name: "Women's Big Bash League", short: 'WBBL', file: 'wbb_json.zip', watch: null },
];

export const leagueById = (id: string) => LEAGUES.find((league) => league.id === id);
