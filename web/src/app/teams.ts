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
const NEUTRAL: Colours = { main: '#2b2d31', deep: '#141518' };

export const coloursOf = (team: string) => COLOURS[team] ?? NEUTRAL;

const LEAGUES: Record<string, Colours> = {
  bbl: { main: '#00704c', deep: '#004a32' },
  sa20: { main: '#1748b0', deep: '#0d2f78' },
  wpl: { main: '#6d2391', deep: '#471360' },
  ipl: { main: '#1f3a93', deep: '#122461' },
  ilt20: { main: '#8f4300', deep: '#602d00' },
  wbbl: { main: '#a8125f', deep: '#740a40' },
};

export const leagueColours = (id: string | undefined) => (id && LEAGUES[id]) || NEUTRAL;

/** Dresses the whole page in a team's or a league's colours. */
export function usePageColours({ main, deep }: Colours = NEUTRAL) {
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--team', main);
    style.setProperty('--team-deep', deep);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', main);
  }, [main, deep]);
}
