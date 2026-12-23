import { FREE_HIT_SAFETY, chancesFor, SKILLS, skillLevel } from './simulator.js';
import { currentInnings } from './scoring.js';
import { BALLS_PER_OVER, MAX_WICKETS, OVERS, type MatchState } from './types.js';

/**
 * Win chances, worked out from the same odds the simulator bowls with. Instead of playing the match out
 * many times and counting, this goes backwards from the last ball and weighs every way the rest can go.
 * Everyone therefore gets the same number, with no sampling error, on the server and on every phone.
 */

const BALLS = OVERS * BALLS_PER_OVER;
/** Runs beyond this are treated as this many. A typical total is about 160. */
const MOST_RUNS = 320;
/** The most runs one ball can add. */
const PAD = 6;
const WIDTH = PAD + MOST_RUNS + 1;
/** The share of wickets that are a run-out of the batter who isn't facing. */
const PARTNER_OUT = 0.07 / 2;

/** Everything the rest of a match depends on. Small enough to keep one for every ball. */
export interface Situation {
  innings: 1 | 2;
  runs: number;
  wickets: number;
  balls: number;
  target: number | null;
  /** Places in the batting order, counted from 0. */
  striker: number;
  partner: number;
  freeHit: boolean;
  /** Set once the match is over: 1 if the side batting first won, 0 if it lost, 0.5 for a tie. */
  settled: number | null;
}

export function situationOf(state: MatchState): Situation {
  const inn = currentInnings(state);
  const place = (name: string) => inn.batting.findIndex((b) => b.name === name);
  const { number: innings, runs, wickets, balls, target, freeHit } = inn;
  const settled = state.result === null ? null : runs >= target! ? 0 : runs === target! - 1 ? 0.5 : 1;
  return { innings, runs, wickets, balls, target, striker: place(inn.striker), partner: place(inn.nonStriker), freeHit, settled };
}

/** Who can be at the crease: wickets down, and the skill levels of the two batters. */
interface Pair {
  wickets: number;
  facing: number;
  other: number;
}
const PAIRS: Pair[] = [];
const PAIR_IDS = new Map<number, number>();
const pairKey = (wickets: number, facing: number, other: number) => wickets * 9 + facing * 3 + other;
for (let wickets = 0; wickets < MAX_WICKETS; wickets++) {
  // One of the two came in last. The other is from the same part of the order or higher up.
  const newest = skillLevel(wickets + 1);
  for (let level = 0; level <= newest; level++) {
    for (const [facing, other] of level === newest ? [[level, level]] : [[level, newest], [newest, level]]) {
      PAIR_IDS.set(pairKey(wickets, facing!, other!), PAIRS.length);
      PAIRS.push({ wickets, facing: facing!, other: other! });
    }
  }
}
const pairId = (wickets: number, facing: number, other: number) => PAIR_IDS.get(pairKey(wickets, facing, other))!;

interface Step {
  chance: number;
  runs: number;
  /** The pair that faces the next ball, or null when all out. */
  next: number | null;
  isLegal: boolean;
}

/** Everything that can happen on one ball. A free hit straight after a no-ball is rare enough to leave out. */
function stepsFrom(balls: number, { wickets, facing, other }: Pair, freeHit: boolean): Step[] {
  const odds = chancesFor(balls, SKILLS[facing]!);
  const total = Object.values(odds).reduce((sum, weight) => sum + weight, 0);
  const byes = odds.bye + odds.legBye;
  const saved = freeHit ? odds.wicket * FREE_HIT_SAFETY : 0;
  const isOverEnd = balls % BALLS_PER_OVER === BALLS_PER_OVER - 1;
  const steps: Step[] = [];
  const add = (weight: number, runs: number, batters: [number, number], { crossed = false, isLegal = true, down = wickets } = {}) => {
    const [a, b] = crossed !== (isLegal && isOverEnd) ? [batters[1], batters[0]] : batters;
    steps.push({ chance: weight / total, runs, next: down === MAX_WICKETS ? null : pairId(down, a, b), isLegal });
  };
  const same: [number, number] = [facing, other];
  add(odds.dot + saved, 0, same);
  add(odds.single + byes * 0.75, 1, same, { crossed: true });
  add(odds.two + byes * 0.25, 2, same);
  add(odds.three, 3, same, { crossed: true });
  add(odds.four, 4, same);
  add(odds.six, 6, same);
  add(odds.wide * 0.9, 1, same, { isLegal: false });
  add(odds.wide * 0.1, 2, same, { isLegal: false, crossed: true });
  add(odds.noBall * 0.25, 1, same, { isLegal: false });
  add(odds.noBall * 0.5, 2, same, { isLegal: false, crossed: true });
  add(odds.noBall * 0.25, 5, same, { isLegal: false });
  const incoming = skillLevel(wickets + 2);
  const lost = odds.wicket - saved;
  // Nobody is out to the bowler on a free hit, so either batter can be the one run out.
  const partnerOut = freeHit ? 0.5 : PARTNER_OUT;
  add(lost * (1 - partnerOut), 0, [incoming, other], { down: wickets + 1 });
  add(lost * partnerOut, 0, [facing, incoming], { down: wickets + 1 });
  return steps;
}

/** For each ball and pair, a chance for every number of runs still to come before `MOST_RUNS` or the target. */
type Table = Float32Array[][];

/** Fills a table from the end of an innings to its start. `ending` holds the chance if it closes there. */
function* solve(ending: Float32Array): Generator<void, Table> {
  const table: Table = Array.from({ length: BALLS + 1 }, () => []);
  table[BALLS] = PAIRS.map(() => ending);
  for (let balls = BALLS - 1; balls >= 0; balls--) {
    const rows = PAIRS.map(() => {
      const row = new Float32Array(WIDTH);
      row.fill(ending[0]!, 0, PAD + 1);
      return row;
    });
    const steps = PAIRS.map((pair) =>
      stepsFrom(balls, pair, false).map(({ chance, runs, next, isLegal }) => ({
        chance,
        runs,
        from: next === null ? ending : isLegal ? table[balls + 1]![next]! : rows[next]!,
      })),
    );
    // A wide is followed by the same ball with fewer runs to come, so those are filled first.
    for (let i = PAD + 1; i < WIDTH; i++) {
      for (let pair = 0; pair < PAIRS.length; pair++) {
        let sum = 0;
        for (const { chance, runs, from } of steps[pair]!) sum += chance * from[i - runs]!;
        rows[pair]![i] = sum;
      }
    }
    table[balls] = rows;
    yield;
  }
  return table;
}

/** Runs still to come in a first innings, on average, from each ball and pair. */
function expectedRuns(): number[][] {
  const table: number[][] = [];
  table[BALLS] = PAIRS.map(() => 0);
  for (let balls = BALLS - 1; balls >= 0; balls--) {
    const steps = PAIRS.map((pair) => stepsFrom(balls, pair, false));
    let row = table[balls + 1]!;
    // Wides lead back to the same ball. They are rare, so a few rounds settle it.
    for (let round = 0; round < 8; round++) {
      const known = row;
      row = steps.map((list) =>
        list.reduce((sum, { chance, runs, next, isLegal }) => sum + chance * (runs + (next === null ? 0 : (isLegal ? table[balls + 1]! : known)[next]!)), 0),
      );
    }
    table[balls] = row;
  }
  return table;
}

interface Tables {
  /** The chance that the chase succeeds, by runs needed. */
  chase: Table;
  /** The chance that the side batting first wins, by runs short of `MOST_RUNS`. */
  first: Table;
  toCome: number[][];
}

let tables: Tables | null = null;

function* build(): Generator<void, Tables> {
  const chased = new Float32Array(WIDTH);
  chased.fill(1, 0, PAD + 1);
  // One short of the target is a tie, which counts as half a win for each side.
  chased[PAD + 1] = 0.5;
  const chase = yield* solve(chased);
  const opening = chase[0]![pairId(0, 0, 0)]!;
  const defended = new Float32Array(WIDTH);
  for (let i = 0; i < WIDTH; i++) {
    const runs = MOST_RUNS - Math.max(0, i - PAD);
    defended[i] = 1 - opening[PAD + Math.min(MOST_RUNS, runs + 1)]!;
  }
  return { chase, first: yield* solve(defended), toCome: expectedRuns() };
}

/** Works everything out on the first call, which takes about a fifth of a second. Later calls return at once. */
export function prepareForecast(): Tables {
  if (tables) return tables;
  const work = build();
  let step = work.next();
  while (!step.done) step = work.next();
  return (tables = step.value);
}

/** The same in short bursts, so that a phone stays responsive meanwhile. */
export async function prepareForecastGently(): Promise<void> {
  const work = build();
  while (!tables) {
    const pauseAt = performance.now() + 8;
    let step = work.next();
    while (!step.done && performance.now() < pauseAt) step = work.next();
    if (step.done) tables = step.value;
    else await new Promise((resolve) => setTimeout(resolve));
  }
}

/** The chance, from 0 to 1, that the side batting first wins. A tie counts as half. */
export function chanceForBattingFirst(s: Situation): number {
  if (s.settled !== null) return s.settled;
  const { chase, first } = prepareForecast();
  const table = s.innings === 1 ? first : chase;
  const togo = s.innings === 1 ? MOST_RUNS - s.runs : s.target! - s.runs;
  const at = (balls: number, pair: number, runs: number) => table[balls]![pair]![PAD + Math.min(MOST_RUNS, Math.max(-PAD, togo - runs))]!;
  const facing = skillLevel(s.striker);
  const other = skillLevel(s.partner);
  let chance: number;
  if (s.freeHit) {
    const allOut = (runs: number) => table[BALLS]![0]![PAD + Math.min(MOST_RUNS, Math.max(-PAD, togo - runs))]!;
    chance = stepsFrom(s.balls, { wickets: s.wickets, facing, other }, true).reduce(
      (sum, { chance: odds, runs, next, isLegal }) => sum + odds * (next === null ? allOut(runs) : at(s.balls + (isLegal ? 1 : 0), next, runs)),
      0,
    );
  } else {
    chance = at(s.balls, pairId(s.wickets, facing, other), 0);
  }
  return s.innings === 1 ? chance : 1 - chance;
}

/** The likely total of a first innings that is still going, otherwise null. */
export function projectedTotal(s: Situation): number | null {
  if (s.innings === 2 || s.settled !== null) return null;
  return Math.round(s.runs + prepareForecast().toCome[s.balls]![pairId(s.wickets, skillLevel(s.striker), skillLevel(s.partner))]!);
}

/** A whole percentage. 0 and 100 are kept for matches that are over. */
export function percent(chance: number): number {
  if (chance === 0 || chance === 1) return chance * 100;
  return Math.min(99, Math.max(1, Math.round(chance * 100)));
}
