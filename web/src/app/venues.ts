import { isVenue, venueOf, type Venue } from '@cricket/venues';
import type { Theme } from './theme';

/** Pictures of the 3D grounds, taken by the match centre itself. */
const PICTURES = import.meta.glob<string>('../images/grounds/*.webp', { eager: true, query: '?url', import: 'default' });

export const pictureOf = (id: string, theme: Theme): string => PICTURES[`../images/grounds/${id}-${theme}.webp`]!;

/** The ground of a match. A few old matches have none. */
export const groundOf = ({ venue }: { venue?: string }): Venue | null => (isVenue(venue) ? venueOf(venue) : null);

/** "Eden Gardens, Kolkata", or only the name when that tells the city already. */
export const placeOf = ({ name, city }: Venue): string => (name.includes(city) ? name : `${name}, ${city}`);
