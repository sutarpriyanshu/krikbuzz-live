import { BALLS_PER_OVER, MAX_WICKETS, OVERS } from '../cricket/types.js';
import type { InningsLine, Standing } from './types.js';

export const POINTS_WIN = 2;
export const POINTS_TIE = 1;
const FORM = 5;

export interface Played {
  winner: string | null;
  innings: InningsLine[];
}

const countedBalls = ({ balls, wickets }: InningsLine) => (wickets === MAX_WICKETS ? OVERS * BALLS_PER_OVER : balls);

/** The points table. `matches` are finished league matches, oldest first. */
export function standingsOf(teams: string[], matches: Played[]): Standing[] {
  const rows = teams.map((team): Standing => {
    const mine = matches.filter(({ innings }) => innings.some((inn) => inn.team === team));
    const form = mine.map(({ winner }) => (winner === null ? 'T' : winner === team ? 'W' : 'L'));
    const count = (letter: Standing['form'][number]) => form.filter((other) => other === letter).length;
    const rate = (isMine: boolean) => {
      const lines = mine.flatMap(({ innings }) => innings.filter((inn) => (inn.team === team) === isMine));
      const balls = lines.reduce((sum, inn) => sum + countedBalls(inn), 0);
      return balls === 0 ? 0 : (lines.reduce((sum, { runs }) => sum + runs, 0) * BALLS_PER_OVER) / balls;
    };
    return {
      team,
      played: mine.length,
      won: count('W'),
      lost: count('L'),
      tied: count('T'),
      points: count('W') * POINTS_WIN + count('T') * POINTS_TIE,
      netRunRate: Math.round((rate(true) - rate(false)) * 1000) / 1000,
      form: form.slice(-FORM),
    };
  });
  return rows.sort((a, b) => b.points - a.points || b.netRunRate - a.netRunRate || b.won - a.won || a.team.localeCompare(b.team));
}
