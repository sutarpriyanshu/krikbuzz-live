import { isVenue, type VenueId } from '@cricket/venues';
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';

export interface LeagueOptions {
  /** The name of the series, when the league's id is `series`. */
  series: string | null;
  season: string | null;
  team: string | null;
  format: string | null;
}

export interface TeamOptions {
  women: boolean;
  /** A format such as `ODI`, or a league's id. */
  contest: string;
  year: string;
}

export type Route =
  | { page: 'live'; id: string }
  /** A simulated match in the 3D stadium. */
  | { page: 'centre'; id: string }
  | { page: 'super' }
  | { page: 'grounds' }
  /** One stadium in 3D, without a match. */
  | { page: 'ground'; id: VenueId }
  | { page: 'leagues' }
  | { page: 'news' }
  | ({ page: 'league'; id: string } & LeagueOptions)
  | { page: 'series'; team: string | null; year: string | null; women: boolean }
  | { page: 'teams'; women: boolean }
  | ({ page: 'team'; id: string } & TeamOptions)
  | { page: 'rankings'; women: boolean; format: string | null }
  /** A real match with live scores, which `match` gets a day or two later in more detail. */
  | { page: 'real'; id: string }
  | { page: 'match'; id: string }
  | { page: 'player'; id: string };

const DEMO_ID = 'demo';

/** Pages live after the #, so the server and the stored offline app need to know only one address. */
export function readRoute(hash: string): Route {
  const [path = '', query] = hash.replace(/^#\/?/, '').split('?');
  const [page, part] = path.split('/');
  const id = part ? safeDecode(part) : '';
  const options = new URLSearchParams(query);
  const chosen = { season: options.get('season'), team: options.get('team'), format: options.get('format') };
  if ((page === 'live' || page === 'centre') && id) return { page, id };
  if (page === 'super-league') return { page: 'super' };
  if (page === 'grounds') return { page };
  if (page === 'ground' && isVenue(id)) return { page, id };
  if (page === 'leagues') return id ? { page: 'league', id, series: null, ...chosen } : { page: 'leagues' };
  if (page === 'news') return { page };
  if (page === 'series') {
    if (id) return { page: 'league', id: 'series', series: id, ...chosen };
    return { page: 'series', team: chosen.team, year: options.get('year'), women: options.get('women') === '1' };
  }
  if (page === 'team' && id) return { page, id, women: options.get('women') === '1', contest: options.get('contest') ?? '', year: options.get('year') ?? '' };
  if (page === 'teams') return { page, women: options.get('women') === '1' };
  if (page === 'rankings') return { page: 'rankings', women: options.get('women') === '1', format: chosen.format };
  if ((page === 'real' || page === 'match' || page === 'player') && id) return { page, id };
  return { page: 'live', id: DEMO_ID };
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function leagueLink(id: string, { series, ...options }: Partial<LeagueOptions> = {}): string {
  const path = series ? `series/${encodeURIComponent(series)}` : `leagues/${encodeURIComponent(id)}`;
  return `#/${path}${queryOf(options)}`;
}
export const superLeagueLink = '#/super-league';
export const newsLink = '#/news';
export const groundsLink = '#/grounds';
export const groundLink = (id: string) => `#/ground/${id}`;
export const liveLink = (id: string) => (id === DEMO_ID ? '#/' : `#/live/${encodeURIComponent(id)}`);
export const centreLink = (id: string) => `#/centre/${encodeURIComponent(id)}`;
export const seriesLink = (options: { team?: string; year?: string; women?: boolean } = {}) => `#/series${queryOf({ ...options, women: options.women ? '1' : '' })}`;

export const rankingsLink = ({ women, format }: { women?: boolean; format?: string } = {}) => `#/rankings${queryOf({ format, women: women ? '1' : '' })}`;

export const teamLink = (name: string, { women, contest, year }: Partial<TeamOptions> = {}) =>
  `#/team/${encodeURIComponent(name)}${queryOf({ women: women ? '1' : '', contest, year })}`;
export const teamsLink = ({ women }: { women?: boolean } = {}) => `#/teams${queryOf({ women: women ? '1' : '' })}`;

export function queryOf(options: Record<string, string | null | undefined>): string {
  const chosen = Object.entries(options).filter((entry): entry is [string, string] => Boolean(entry[1]));
  const query = new URLSearchParams(chosen).toString();
  return query && `?${query}`;
}
export const matchLink = (id: string) => `#/match/${encodeURIComponent(id)}`;
export const realLink = (id: string) => `#/real/${encodeURIComponent(id)}`;
export const playerLink = (id: string) => `#/player/${encodeURIComponent(id)}`;

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

export const useHash = () => useSyncExternalStore(subscribe, () => location.hash);

const heights = new Map<string, number>();

/** Opens a new page at its top, and an earlier page where the fan left it. */
export function useScrollMemory(hash: string) {
  const isFirst = useRef(true);
  useEffect(() => {
    history.scrollRestoration = 'manual';
    const remember = () => heights.set(location.hash, window.scrollY);
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, []);
  useLayoutEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      history.replaceState({ seen: true }, '');
      return;
    }
    // Only an entry from before has this mark.
    const isReturning = history.state?.seen === true;
    history.replaceState({ seen: true }, '');
    window.scrollTo(0, isReturning ? (heights.get(hash) ?? 0) : 0);
  }, [hash]);
}
