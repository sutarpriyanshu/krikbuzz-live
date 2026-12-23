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

/** Dresses the whole page in the colours of the side that is batting. */
export function useTeamColours(team: string | undefined) {
  useEffect(() => {
    const { main, deep } = team ? coloursOf(team) : NEUTRAL;
    const { style } = document.documentElement;
    style.setProperty('--team', main);
    style.setProperty('--team-deep', deep);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', main);
  }, [team]);
}
