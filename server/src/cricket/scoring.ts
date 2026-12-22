import {
  BALLS_PER_OVER,
  MAX_WICKETS,
  OVERS,
  type Delivery,
  type Fixture,
  type Innings,
  type MatchState,
  type Team,
} from './types.js';

export const isLegal = (d: Delivery) => d.extra?.kind !== 'wide' && d.extra?.kind !== 'noBall';
export const totalRuns = (d: Delivery) => d.batRuns + (d.extra?.runs ?? 0);

/** Byes and leg byes are not the bowler's fault. */
function bowlerRuns(d: Delivery) {
  const charged = d.extra?.kind === 'wide' || d.extra?.kind === 'noBall' ? d.extra.runs : 0;
  return d.batRuns + charged;
}

/** Runs the batters ran, which decide who faces next. Boundaries are even, so they change nothing. */
function runsRun(d: Delivery) {
  if (d.extra?.kind === 'wide') return d.extra.runs - 1;
  if (d.extra?.kind === 'bye' || d.extra?.kind === 'legBye') return d.extra.runs;
  return d.batRuns;
}

function openInnings(number: 1 | 2, batting: Team, bowling: Team, target: number | null): Innings {
  const [striker, nonStriker] = batting.players as [string, string];
  return {
    number,
    battingTeam: batting.name,
    bowlingTeam: bowling.name,
    runs: 0,
    wickets: 0,
    balls: 0,
    target,
    extras: { wide: 0, noBall: 0, bye: 0, legBye: 0 },
    batting: batting.players.map((name, i) => ({
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      status: i < 2 ? 'batting' : 'yetToBat',
      dismissal: null,
    })),
    bowling: [],
    fallOfWickets: [],
    overRuns: [],
    partnership: { runs: 0, balls: 0 },
    striker,
    nonStriker,
    bowler: null,
    lastBowler: null,
    bowlerRunsThisOver: 0,
    freeHit: false,
    closed: false,
  };
}

export function startMatch(fixture: Fixture): MatchState {
  return { fixture, innings: [openInnings(1, fixture.battingFirst, fixture.bowlingFirst, null)], result: null };
}

export const currentInnings = (state: MatchState): Innings => state.innings.at(-1)!;

/** Returns the match after one more delivery. The given state is not changed. */
export function applyDelivery(state: MatchState, d: Delivery): MatchState {
  if (state.result) throw new Error('The match is over.');
  const next = structuredClone(state);
  const inn = currentInnings(next);
  assertExpected(inn, d);

  const legal = isLegal(d);
  const runs = totalRuns(d);
  const batter = inn.batting.find((b) => b.name === d.striker)!;
  let bowler = inn.bowling.find((b) => b.name === d.bowler);
  if (!bowler) {
    bowler = { name: d.bowler, balls: 0, maidens: 0, runs: 0, wickets: 0, wides: 0, noBalls: 0 };
    inn.bowling.push(bowler);
  }

  if (inn.bowler === null) {
    inn.bowler = d.bowler;
    inn.bowlerRunsThisOver = 0;
    inn.overRuns.push(0);
  }

  inn.runs += runs;
  inn.overRuns[inn.overRuns.length - 1]! += runs;
  if (d.extra) inn.extras[d.extra.kind] += d.extra.runs;
  inn.partnership.runs += runs;

  // A no-ball counts as a ball faced, a wide does not.
  if (d.extra?.kind !== 'wide') {
    batter.balls += 1;
    inn.partnership.balls += 1;
  }
  batter.runs += d.batRuns;
  if (d.batRuns === 4) batter.fours += 1;
  if (d.batRuns === 6) batter.sixes += 1;

  bowler.runs += bowlerRuns(d);
  inn.bowlerRunsThisOver += bowlerRuns(d);
  if (d.extra?.kind === 'wide') bowler.wides += 1;
  if (d.extra?.kind === 'noBall') bowler.noBalls += 1;
  if (legal) {
    inn.balls += 1;
    bowler.balls += 1;
  }

  if (runsRun(d) % 2 === 1) swapEnds(inn);
  if (d.wicket) takeWicket(inn, d);

  // A free hit carries over a wide or another no-ball.
  inn.freeHit = d.extra?.kind === 'noBall' || (inn.freeHit && !legal);

  if (legal && inn.balls % BALLS_PER_OVER === 0) {
    if (inn.bowlerRunsThisOver === 0) bowler.maidens += 1;
    inn.lastBowler = inn.bowler;
    inn.bowler = null;
    swapEnds(inn);
  }

  const chased = inn.target !== null && inn.runs >= inn.target;
  if (chased || inn.wickets === MAX_WICKETS || inn.balls === OVERS * BALLS_PER_OVER) closeInnings(next, inn);
  return next;
}

function assertExpected(inn: Innings, d: Delivery) {
  const over = Math.floor(inn.balls / BALLS_PER_OVER);
  const ball = (inn.balls % BALLS_PER_OVER) + 1;
  const fits =
    d.innings === inn.number &&
    d.over === over &&
    d.ball === ball &&
    d.striker === inn.striker &&
    d.nonStriker === inn.nonStriker &&
    d.freeHit === inn.freeHit &&
    (inn.bowler === null ? d.bowler !== inn.lastBowler : d.bowler === inn.bowler);
  if (!fits) throw new Error(`Delivery ${d.innings}/${d.over}.${d.ball} does not follow from ${inn.number}/${over}.${ball}.`);
}

function swapEnds(inn: Innings) {
  [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
}

function takeWicket(inn: Innings, d: Delivery) {
  const { kind, playerOut } = d.wicket!;
  const out = inn.batting.find((b) => b.name === playerOut)!;
  out.status = 'out';
  out.dismissal = { ...d.wicket!, bowler: d.bowler };
  inn.wickets += 1;
  if (kind !== 'runOut') inn.bowling.find((b) => b.name === d.bowler)!.wickets += 1;
  inn.fallOfWickets.push({ wicket: inn.wickets, runs: inn.runs, balls: inn.balls, player: playerOut });
  inn.partnership = { runs: 0, balls: 0 };

  const replacement = inn.batting.find((b) => b.status === 'yetToBat');
  if (!replacement) return;
  replacement.status = 'batting';
  if (inn.striker === playerOut) inn.striker = replacement.name;
  else inn.nonStriker = replacement.name;
}

function closeInnings(state: MatchState, inn: Innings) {
  inn.closed = true;
  const { battingFirst, bowlingFirst } = state.fixture;
  if (inn.number === 1) {
    state.innings.push(openInnings(2, bowlingFirst, battingFirst, inn.runs + 1));
    return;
  }
  const target = inn.target!;
  if (inn.runs >= target) state.result = `${inn.battingTeam} won by ${count(MAX_WICKETS - inn.wickets, 'wicket')}`;
  else if (inn.runs === target - 1) state.result = 'Match tied';
  else state.result = `${inn.bowlingTeam} won by ${count(target - 1 - inn.runs, 'run')}`;
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** Cricket notation: 27 legal balls is "4.3". */
export const formatOvers = (balls: number) => `${Math.floor(balls / BALLS_PER_OVER)}.${balls % BALLS_PER_OVER}`;

/** Runs per over to two decimals, counting legal balls only. */
export const runRate = (runs: number, balls: number) =>
  balls === 0 ? 0 : Math.round((runs * BALLS_PER_OVER * 100) / balls) / 100;

export interface Score {
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  target: number | null;
}

export const scoreOf = (inn: Innings): Score => ({
  battingTeam: inn.battingTeam,
  runs: inn.runs,
  wickets: inn.wickets,
  overs: formatOvers(inn.balls),
  runRate: runRate(inn.runs, inn.balls),
  target: inn.target,
});
