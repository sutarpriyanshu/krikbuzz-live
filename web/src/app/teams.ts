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
