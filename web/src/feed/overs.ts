import type { Ball } from './types';

export interface Over {
  /** Counted from 1. */
  number: number;
  balls: Ball[];
  runs: number;
  wickets: number;
  /** The score when it ended, or now. */
  total: number;
  down: number;
}

/** An innings over by over, the unfinished one included. */
export function oversOfInnings(balls: Ball[], innings: 1 | 2): Over[] {
  const overs: Over[] = [];
  for (const ball of balls) {
    if (ball.innings !== innings) continue;
    let over = overs[ball.over];
    if (!over) {
      over = { number: ball.over + 1, balls: [], runs: 0, wickets: 0, total: 0, down: 0 };
      overs[ball.over] = over;
    }
    over.balls.push(ball);
    over.runs += ball.runs;
    over.wickets += ball.wicket ? 1 : 0;
    over.total = ball.score.runs;
    over.down = ball.score.wickets;
  }
  return overs;
}

const PHASES = [
  { name: 'Powerplay', note: 'Overs 1 to 6', from: 1, to: 6 },
  { name: 'Middle', note: 'Overs 7 to 15', from: 7, to: 15 },
  { name: 'Death', note: 'Overs 16 to 20', from: 16, to: 20 },
];

/** The three parts of a T20 innings, those that have begun. */
export function phasesOf(overs: Over[]) {
  return PHASES.flatMap(({ name, note, from, to }) => {
    const balls = overs.filter(({ number }) => number >= from && number <= to).flatMap((over) => over.balls);
    if (balls.length === 0) return [];
    const count = (isWanted: (ball: Ball) => boolean) => balls.filter(isWanted).length;
    return [
      {
        name,
        note,
        runs: balls.reduce((sum, ball) => sum + ball.runs, 0),
        wickets: count((ball) => Boolean(ball.wicket)),
        legal: count(({ extra }) => extra?.kind !== 'wide' && extra?.kind !== 'noBall'),
        boundaries: count(({ batRuns }) => batRuns === 4 || batRuns === 6),
        dots: count((ball) => ball.runs === 0),
      },
    ];
  });
}
