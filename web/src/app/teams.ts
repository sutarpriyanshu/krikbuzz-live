import { useEffect } from 'react';

interface Colours {
  /** The kit. Dark enough for white text. */
  main: string;
  deep: string;
}

const COLOURS: Record<string, Colours> = {
  'Coastal Comets': { main: '#0a4bd1', deep: '#06308c' },
  'Desert Dynamos': { main: '#bf3f08', deep: '#7f2703' },
  'Highland Hawks': { main: '#0a6b45', deep: '#04432b' },
  'River Rhinos': { main: '#5c2bb5', deep: '#3a1680' },
};
/** An outfield, for pages that belong to no team. */
const NEUTRAL: Colours = { main: '#0f5c3a', deep: '#083c25' };

/** Close to what real teams wear, and dark enough for white text. */
export const KITS: Record<string, string> = {
  Afghanistan: '#1f5fa8',
  Australia: '#806000',
  Bangladesh: '#00695c',
  England: '#1a3070',
  India: '#0b5cad',
  Ireland: '#157a3e',
  Namibia: '#1c4a8f',
  Nepal: '#9c1f4b',
  Netherlands: '#b84300',
  'New Zealand': '#22262b',
  Oman: '#a3202a',
  Pakistan: '#0a5a33',
  Scotland: '#3d2a80',
  'South Africa': '#00664a',
  'Sri Lanka': '#173a8f',
  'United Arab Emirates': '#7d2230',
  'United States of America': '#243a73',
  'West Indies': '#7a1531',
  Zimbabwe: '#b3261e',

  'Chennai Super Kings': '#8a6200',
  'Delhi Capitals': '#17479e',
  'Gujarat Titans': '#1b2a49',
  'Kolkata Knight Riders': '#432a70',
  'Lucknow Super Giants': '#0d5f8a',
  'Mumbai Indians': '#0a4a9c',
  'Punjab Kings': '#b31726',
  'Rajasthan Royals': '#b01265',
  'Royal Challengers Bengaluru': '#b0101e',
  'Sunrisers Hyderabad': '#b84300',
  'Gujarat Giants': '#a63c00',
  'UP Warriorz': '#5b2a91',

  'Adelaide Strikers': '#0a5fa8',
  'Brisbane Heat': '#0b7078',
  'Hobart Hurricanes': '#5b2a91',
  'Melbourne Renegades': '#b01c22',
  'Melbourne Stars': '#1a6b3c',
  'Perth Scorchers': '#b34700',
  'Sydney Sixers': '#b0145e',
  'Sydney Thunder': '#4a7300',

  "Durban's Super Giants": '#0d5f8a',
  'Joburg Super Kings': '#8a6200',
  'MI Cape Town': '#0a4a9c',
  'Paarl Royals': '#b01265',
  'Pretoria Capitals': '#17479e',
  'Sunrisers Eastern Cape': '#b84300',
};
/** For the hundreds of other teams, always the same one for each. */
const SPARE = ['#1748b0', '#8f1d3f', '#0b6a5d', '#5a2a9c', '#96400a', '#2d6b1f', '#7a2468', '#1f4f7a', '#6b4a12'];

const darker = (hex: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.62).toString(16).padStart(2, '0')).join('')}`;

export function coloursOf(team: string): Colours {
  const known = COLOURS[team];
  if (known) return known;
  const main = KITS[team] ?? SPARE[[...team].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 0) % SPARE.length]!;
  return { main, deep: darker(main) };
}

const CODES: Record<string, string> = { 'Sunrisers Hyderabad': 'SRH', 'Punjab Kings': 'PBKS', 'MI Cape Town': 'MICT', 'MI New York': 'MINY', 'MI Emirates': 'MIE', 'MI London': 'MIL', 'United Arab Emirates': 'UAE', 'United States of America': 'USA', 'Papua New Guinea': 'PNG' };

/** What fits on a badge, such as "IND" or "CSK". */
export function codeOfTeam(team: string): string {
  const words = team.split(/[\s-]+/).filter((word) => /^[A-Z]/.test(word));
  return CODES[team] ?? (words.length > 1 ? words.map((word) => word[0]).join('').slice(0, 4) : team.slice(0, 3).toUpperCase());
}

const LEAGUES: Record<string, Colours> = {
  bbl: { main: '#00704c', deep: '#004a32' },
  sa20: { main: '#1748b0', deep: '#0d2f78' },
  wpl: { main: '#6d2391', deep: '#471360' },
  ipl: { main: '#1f3a93', deep: '#122461' },
  ilt20: { main: '#8f4300', deep: '#602d00' },
  wbbl: { main: '#a8125f', deep: '#740a40' },
  psl: { main: '#1d6b34', deep: '#114521' },
  cpl: { main: '#5a2a9c', deep: '#3a1968' },
  bpl: { main: '#0b6a5d', deep: '#06453c' },
  lpl: { main: '#1c4a8f', deep: '#102f5e' },
  mlc: { main: '#9c1f33', deep: '#681220' },
  hundred: { main: '#106b3c', deep: '#094526' },
  'hundred-women': { main: '#a01a6b', deep: '#6b0f47' },
};

/** For everything played between countries. */
const INTERNATIONAL: Colours = { main: '#123f8c', deep: '#0a285c' };
const FORMATS = ['Test', 'ODI', 'T20I'];

export const leagueColours = (id: string | undefined, format?: string) =>
  (id && LEAGUES[id]) || (format && FORMATS.includes(format) ? INTERNATIONAL : NEUTRAL);

/** Dresses the whole page in a team's or a league's colours. */
export function usePageColours({ main, deep }: Colours = NEUTRAL) {
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--team', main);
    style.setProperty('--team-deep', deep);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', main);
  }, [main, deep]);
}
