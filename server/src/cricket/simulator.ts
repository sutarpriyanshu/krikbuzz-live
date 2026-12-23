import { detailFor } from './detail.js';
import { currentInnings } from './scoring.js';
import {
  BALLS_PER_OVER,
  MAX_OVERS_PER_BOWLER,
  OVERS,
  type Delivery,
  type Extra,
  type Innings,
  type MatchState,
  type Team,
  type Wicket,
  type WicketKind,
} from './types.js';

export const FORCED_EVENTS = ['dot', 'single', 'four', 'six', 'wicket', 'wide', 'noBall'] as const;
export type ForcedEvent = (typeof FORCED_EVENTS)[number];

/** Returns a number from 0 up to, but not including, 1. */
export type Random = () => number;

/** How often a free hit turns what would be a wicket into a dot ball. */
export const FREE_HIT_SAFETY = 0.9;

export type Outcome = ForcedEvent | 'two' | 'three' | 'bye' | 'legBye';

function pick<T>(options: readonly T[], random: Random): T {
  return options[Math.floor(random() * options.length)]!;
}

function pickWeighted<T extends string>(weights: Record<T, number>, random: Random): T {
  const entries = Object.entries(weights) as [T, number][];
  let point = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [name, weight] of entries) {
    point -= weight;
    if (point < 0) return name;
  }
  return entries[0]![0];
}

/** Top order, middle order and tail. */
export const SKILLS = [1.1, 1, 0.6] as const;
/** Which of `SKILLS` a batter has, from the place in the batting order, counted from 0. */
export const skillLevel = (position: number) => (position < 4 ? 0 : position < 7 ? 1 : 2);

/** Chances out of 1000, tuned for a typical T20 rate of about eight runs an over. */
export function chancesFor(balls: number, skill: number): Record<Outcome, number> {
  const over = Math.floor(balls / BALLS_PER_OVER);
  const attack = over < 6 ? 1.15 : over >= 16 ? 1.45 : 0.9;
  return {
    dot: 330,
    single: 370,
    two: 65,
    three: 5,
    four: 105 * skill * attack,
    six: 45 * skill * attack,
    wicket: (42 * attack) / skill,
    wide: 32,
    noBall: 5,
    bye: 4,
    legBye: 14,
  };
}

/** Picks a bowler for a new over: never the last one, never past the limit, and always leaving a legal plan. */
function chooseBowler(inn: Innings, team: Team, random: Random): string {
  const oversLeft = (name: string) => {
    const bowled = (inn.bowling.find((b) => b.name === name)?.balls ?? 0) / BALLS_PER_OVER;
    return MAX_OVERS_PER_BOWLER - bowled;
  };
  const attack = team.players.slice(-6);
  const remainingAfter = OVERS - inn.balls / BALLS_PER_OVER - 1;
  const allowed = attack.filter((name) => {
    if (name === inn.lastBowler || oversLeft(name) <= 0) return false;
    // Nobody can be left with more overs than the gaps between other bowlers' overs allow.
    const quotas = attack.map((other) => oversLeft(other) - (other === name ? 1 : 0));
    const usable = quotas.reduce((sum, quota, i) => {
      const slots = attack[i] === name ? Math.floor(remainingAfter / 2) : Math.ceil(remainingAfter / 2);
      return sum + Math.min(quota, slots);
    }, 0);
    return usable >= remainingAfter;
  });
  return pick(allowed, random);
}

function makeWicket(inn: Innings, fielding: Team, bowler: string, freeHit: boolean, random: Random): Wicket {
  const kind: WicketKind = freeHit
    ? 'runOut'
    : pickWeighted({ caught: 60, bowled: 19, lbw: 11, runOut: 7, stumped: 3 }, random);
  if (kind === 'runOut') {
    const playerOut = random() < 0.5 ? inn.striker : inn.nonStriker;
    return { kind, playerOut, fielder: pick(fielding.players, random) };
  }
  const fielder =
    kind === 'stumped' ? fielding.keeper : kind === 'caught' ? pick(fielding.players.filter((p) => p !== bowler), random) : null;
  return { kind, playerOut: inn.striker, fielder };
}

/** Invents the next delivery. An admin can force what happens. */
export function nextDelivery(state: MatchState, random: Random, force?: ForcedEvent): Delivery {
  const inn = currentInnings(state);
  const { battingFirst, bowlingFirst } = state.fixture;
  const fielding = inn.number === 1 ? bowlingFirst : battingFirst;
  const bowler = inn.bowler ?? chooseBowler(inn, fielding, random);
  // A win ends play at once, so only a boundary can take the score past the target.
  const needed = inn.target === null ? Infinity : inn.target - inn.runs;

  let outcome: Outcome = force ?? pickWeighted(chancesFor(inn.balls, SKILLS[skillLevel(inn.batting.findIndex((b) => b.name === inn.striker))]!), random);
  if (!force && outcome === 'wicket' && inn.freeHit && random() < FREE_HIT_SAFETY) outcome = 'dot';

  let batRuns = 0;
  let extra: Extra | null = null;
  let wicket: Wicket | null = null;
  switch (outcome) {
    case 'dot':
      break;
    case 'single':
      batRuns = 1;
      break;
    case 'two':
      batRuns = Math.min(2, needed);
      break;
    case 'three':
      batRuns = Math.min(3, needed);
      break;
    case 'four':
      batRuns = 4;
      break;
    case 'six':
      batRuns = 6;
      break;
    case 'wide':
      extra = { kind: 'wide', runs: Math.min(random() < 0.1 ? 2 : 1, needed) };
      break;
    case 'noBall':
      extra = { kind: 'noBall', runs: 1 };
      // The penalty run alone wins the match if only one was needed.
      batRuns = needed <= 1 ? 0 : Math.min(pick([0, 1, 1, 4], random), needed === 2 ? 1 : 4);
      break;
    case 'bye':
    case 'legBye':
      extra = { kind: outcome, runs: Math.min(pick([1, 1, 1, 2], random), needed) };
      break;
    case 'wicket':
      wicket = makeWicket(inn, fielding, bowler, inn.freeHit, random);
      break;
  }

  const delivery = {
    innings: inn.number,
    over: Math.floor(inn.balls / BALLS_PER_OVER),
    ball: (inn.balls % BALLS_PER_OVER) + 1,
    striker: inn.striker,
    nonStriker: inn.nonStriker,
    bowler,
    batRuns,
    extra,
    wicket,
    freeHit: inn.freeHit,
  };
  return { ...delivery, detail: detailFor(delivery, random) };
}
