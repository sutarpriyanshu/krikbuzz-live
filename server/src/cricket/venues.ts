import type { Stage } from '../superLeague/types.js';

export interface Venue {
  id: string;
  name: string;
  city: string;
  country: string;
}

/** Real cricket grounds. The 3D match centre has a model of each in `web/src/centre/scene/grounds.ts`. */
const GROUNDS = {
  ahmedabad: ['Narendra Modi Stadium', 'Ahmedabad', 'India'],
  kolkata: ['Eden Gardens', 'Kolkata', 'India'],
  mumbai: ['Wankhede Stadium', 'Mumbai', 'India'],
  bengaluru: ['M. Chinnaswamy Stadium', 'Bengaluru', 'India'],
  chennai: ['M. A. Chidambaram Stadium', 'Chennai', 'India'],
  delhi: ['Arun Jaitley Stadium', 'Delhi', 'India'],
  hyderabad: ['Rajiv Gandhi International Stadium', 'Hyderabad', 'India'],
  dharamsala: ['HPCA Stadium', 'Dharamsala', 'India'],
  jaipur: ['Sawai Mansingh Stadium', 'Jaipur', 'India'],
  pune: ['MCA Stadium', 'Pune', 'India'],
  london: ["Lord's", 'London', 'England'],
  melbourne: ['Melbourne Cricket Ground', 'Melbourne', 'Australia'],
  dubai: ['Dubai International Stadium', 'Dubai', 'United Arab Emirates'],
  capetown: ['Newlands', 'Cape Town', 'South Africa'],
  galle: ['Galle International Stadium', 'Galle', 'Sri Lanka'],
  bridgetown: ['Kensington Oval', 'Bridgetown', 'Barbados'],
} as const;

export type VenueId = keyof typeof GROUNDS;
export const VENUE_IDS = Object.keys(GROUNDS) as VenueId[];

export const isVenue = (id: string | undefined): id is VenueId => id !== undefined && Object.hasOwn(GROUNDS, id);

export function venueOf(id: VenueId): Venue {
  const [name, city, country] = GROUNDS[id];
  return { id, name, city, country };
}

/** Each team's home ground, which suits its name: the Highland Hawks play below the Himalayas. */
const HOMES: Record<string, VenueId> = {
  'Coastal Comets': 'mumbai',
  'Desert Dynamos': 'jaipur',
  'Highland Hawks': 'dharamsala',
  'River Rhinos': 'kolkata',
  'Metro Mavericks': 'bengaluru',
  'Valley Vipers': 'pune',
  'Northern Nomads': 'delhi',
  'Lagoon Lancers': 'chennai',
};
const KNOCKOUTS: Partial<Record<Stage, VenueId>> = { 'Semi-final 1': 'hyderabad', 'Semi-final 2': 'kolkata', Final: 'ahmedabad' };

/** Where a Super League match is played: the home team's ground, or a big one for a knockout match. */
export const leagueVenue = (stage: Stage, home: string | null): VenueId => KNOCKOUTS[stage] ?? HOMES[home ?? ''] ?? 'ahmedabad';

/** The demo match tours the world, one ground for each loop. */
const TOUR: VenueId[] = ['london', 'melbourne', 'dubai', 'capetown', 'galle', 'bridgetown'];
export const tourVenue = (loop: number): VenueId => TOUR[loop % TOUR.length]!;
