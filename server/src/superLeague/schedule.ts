import type { Random } from '../cricket/simulator.js';
import type { Stage } from './types.js';

/** Times here are counted in balls, because the length of a match depends on how fast balls are bowled. */
const MATCH_AND_REST = 270;
const SHORTEST_GAP = 80;
const LONGEST_GAP = 130;

export interface Slot {
  stage: Stage;
  home: string | null;
  away: string | null;
  /** Balls between the start of the season and the start of this match. */
  startsAfter: number;
}

function shuffle<T>(items: T[], random: Random): T[] {
  const mixed = [...items];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j]!, mixed[i]!];
  }
  return mixed;
}

/**
 * Draws a season at random: everyone plays everyone once, then two semi-finals and a final. Matches
 * overlap, but no team is asked to play two at once.
 */
export function drawSeason(teams: string[], random: Random): Slot[] {
  const pairs = teams.flatMap((a, i) => teams.slice(i + 1).map((b) => (random() < 0.5 ? [a, b] : [b, a]) as [string, string]));
  let waiting = shuffle(pairs, random);
  const freeFrom = new Map(teams.map((team) => [team, 0]));
  const played = new Map(teams.map((team) => [team, 0]));
  const readyAt = (pair: [string, string]) => Math.max(...pair.map((team) => freeFrom.get(team)!));
  const matchesOf = (pair: [string, string]) => pair.reduce((sum, team) => sum + played.get(team)!, 0);
  const gap = () => Math.round(SHORTEST_GAP + random() * (LONGEST_GAP - SHORTEST_GAP));

  const slots: Slot[] = [];
  let time = 0;
  while (waiting.length > 0) {
    time = Math.max(time, Math.min(...waiting.map(readyAt)));
    // The teams that have played least go first, so the table is never lopsided.
    const next = waiting.filter((pair) => readyAt(pair) <= time).reduce((best, pair) => (matchesOf(pair) < matchesOf(best) ? pair : best));
    waiting = waiting.filter((pair) => pair !== next);
    for (const team of next) {
      freeFrom.set(team, time + MATCH_AND_REST);
      played.set(team, played.get(team)! + 1);
    }
    slots.push({ stage: 'League', home: next[0], away: next[1], startsAfter: time });
    time += gap();
  }

  const semis = slots.at(-1)!.startsAfter + MATCH_AND_REST;
  const second = semis + gap();
  const knockout = (stage: Stage, startsAfter: number): Slot => ({ stage, home: null, away: null, startsAfter });
  return [...slots, knockout('Semi-final 1', semis), knockout('Semi-final 2', second), knockout('Final', second + MATCH_AND_REST)];
}
