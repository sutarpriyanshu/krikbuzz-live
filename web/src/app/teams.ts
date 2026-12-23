interface Colours {
  /** For a badge. Dark enough for white text. */
  main: string;
  /** For lines and bars on the dark screen. */
  tint: string;
}

// The tints of the live teams can be told apart with every kind of colour blindness.
const COLOURS: Record<string, Colours> = {
  'Coastal Comets': { main: '#0a4bd1', tint: '#4a9eff' },
  'Desert Dynamos': { main: '#b03c0c', tint: '#cc4818' },
  'Highland Hawks': { main: '#0a6b5e', tint: '#12a594' },
  'River Rhinos': { main: '#756600', tint: '#b09b00' },
};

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

/** Halfway to white, so that a navy or black kit still shows. */
const lighter = (hex: string) => `#${[1, 3, 5].map((i) => Math.round((parseInt(hex.slice(i, i + 2), 16) + 255) / 2).toString(16).padStart(2, '0')).join('')}`;

export function coloursOf(team: string): Colours {
  const known = COLOURS[team];
  if (known) return known;
  const main = KITS[team] ?? SPARE[[...team].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 0) % SPARE.length]!;
  return { main, tint: lighter(main) };
}

const CODES: Record<string, string> = { 'Sunrisers Hyderabad': 'SRH', 'Punjab Kings': 'PBKS', 'MI Cape Town': 'MICT', 'MI New York': 'MINY', 'MI Emirates': 'MIE', 'MI London': 'MIL', 'United Arab Emirates': 'UAE', 'United States of America': 'USA', 'Papua New Guinea': 'PNG' };

/** What fits on a badge, such as "IND" or "CSK". */
export function codeOfTeam(team: string): string {
  const words = team.split(/[\s-]+/).filter((word) => /^[A-Z]/.test(word));
  return CODES[team] ?? (words.length > 1 ? words.map((word) => word[0]).join('').slice(0, 4) : team.slice(0, 3).toUpperCase());
}
