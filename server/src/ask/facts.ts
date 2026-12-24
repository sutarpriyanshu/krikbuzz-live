import { outcomeOf, plural } from '../cricket/describe.js';
import { currentInnings, formatOvers, runRate } from '../cricket/scoring.js';
import { BALLS_PER_OVER, MAX_WICKETS, OVERS, type BatterLine, type BowlerLine, type Innings, type MatchState } from '../cricket/types.js';
import { isVenue, venueOf } from '../cricket/venues.js';
import type { BallMessage } from '../match/service.js';

/** One true sentence computed from stored balls. `topic` lets common questions be answered without AI. */
export interface Fact {
  topic?: 'score' | 'chase' | 'topScorer' | 'bestBowler' | 'atCrease' | 'extras' | 'result' | 'bigOver' | 'sixes';
  text: string;
}

const strikeRate = (b: BatterLine) => (b.balls ? (b.runs * 100) / b.balls : 0);
const economy = (b: BowlerLine) => runRate(b.runs, b.balls);

/** Everyone who shares the highest value, in batting or bowling order. */
function leaders<T>(items: T[], value: (item: T) => number): T[] {
  const best = Math.max(...items.map(value));
  return items.filter((item) => value(item) === best);
}
const names = (items: { name: string }[]) => items.map((item) => item.name).join(' and ');

function dismissal(b: BatterLine): string {
  if (!b.dismissal) return 'not out';
  const { kind, fielder, bowler } = b.dismissal;
  if (kind === 'caught') return `out caught by ${fielder}, bowled by ${bowler}`;
  if (kind === 'stumped') return `out stumped by ${fielder}, bowled by ${bowler}`;
  if (kind === 'runOut') return `run out by ${fielder}`;
  return `out ${kind} by ${bowler}`;
}

const batting = (b: BatterLine) =>
  `${b.name} ${b.dismissal ? 'made' : 'has'} ${b.runs} off ${plural(b.balls, 'ball')} with ${plural(b.fours, 'four')} and ${b.sixes} ${b.sixes === 1 ? 'six' : 'sixes'}`;

function inningsFacts(inn: Innings, label: string): Fact[] {
  const facts: Fact[] = [];
  const add = (text: string, topic?: Fact['topic']) => facts.push({ text: `${label}: ${text}`, ...(topic && { topic }) });
  const team = inn.battingTeam;

  add(`${team} ${inn.closed ? 'finished on' : 'are'} ${inn.runs}/${inn.wickets} after ${formatOvers(inn.balls)} overs, a run rate of ${runRate(inn.runs, inn.balls).toFixed(2)}.`, 'score');
  const batted = inn.batting.filter((b) => b.balls > 0 || b.status === 'out');
  if (batted.length > 0) {
    const top = leaders(batted, (b) => b.runs);
    if (top[0]!.runs > 0) add(`The top scorer for ${team} is ${names(top)} with ${plural(top[0]!.runs, 'run')}.`, 'topScorer');
    const mostSixes = leaders(batted, (b) => b.sixes);
    const sixes = batted.reduce((sum, b) => sum + b.sixes, 0);
    const fours = batted.reduce((sum, b) => sum + b.fours, 0);
    add(`${team} have hit ${plural(fours, 'four')} and ${sixes} ${sixes === 1 ? 'six' : 'sixes'}, ${fours + sixes} ${fours + sixes === 1 ? 'boundary' : 'boundaries'} in total.`, 'sixes');
    if (sixes > 0) add(`The most sixes for ${team}: ${names(mostSixes)}, ${mostSixes[0]!.sixes}${mostSixes.length > 1 ? ' each' : ''}.`);
    const mostFours = leaders(batted, (b) => b.fours);
    if (fours > 0) add(`The most fours for ${team}: ${names(mostFours)}, ${mostFours[0]!.fours}${mostFours.length > 1 ? ' each' : ''}.`);
    const settled = batted.filter((b) => b.balls >= 10);
    if (settled.length > 0) {
      const fastest = leaders(settled, strikeRate);
      add(`The highest strike rate among ${team} batters who faced at least 10 balls: ${names(fastest)}, ${strikeRate(fastest[0]!).toFixed(1)}.`);
    }
    for (const b of batted) add(`${batting(b)}, a strike rate of ${strikeRate(b).toFixed(1)}, ${dismissal(b)}.`);
  }
  const waiting = inn.batting.filter((b) => b.status === 'yetToBat');
  if (waiting.length > 0) add(`${inn.closed ? 'Did not bat' : 'Still to bat'} for ${team}: ${waiting.map((b) => b.name).join(', ')}.`);

  if (inn.bowling.length > 0) {
    const best = leaders(inn.bowling, (b) => b.wickets * 1000 - b.runs);
    const { wickets, runs } = best[0]!;
    if (wickets > 0) add(`The best bowling for ${inn.bowlingTeam} is ${names(best)} with ${plural(wickets, 'wicket')} for ${plural(runs, 'run')}.`, 'bestBowler');
    const regular = inn.bowling.filter((b) => b.balls >= 2 * BALLS_PER_OVER);
    if (regular.length > 0) {
      const tightest = leaders(regular, (b) => -economy(b));
      add(`The lowest economy rate among ${inn.bowlingTeam} bowlers with at least 2 overs: ${names(tightest)}, ${economy(tightest[0]!).toFixed(2)} runs an over.`);
    }
    for (const b of inn.bowling) {
      add(`${b.name} bowled ${formatOvers(b.balls)} overs for ${plural(b.runs, 'run')} and ${plural(b.wickets, 'wicket')}, with ${plural(b.maidens, 'maiden')}, an economy rate of ${economy(b).toFixed(2)}.`);
    }
  }

  const { wide, noBall, bye, legBye } = inn.extras;
  add(`${inn.bowlingTeam} gave ${plural(wide + noBall + bye + legBye, 'extra')}: ${plural(wide, 'wide')}, ${plural(noBall, 'no-ball')}, ${plural(bye, 'bye')} and ${plural(legBye, 'leg bye')}, counted in runs.`, 'extras');
  for (const w of inn.fallOfWickets) add(`Wicket ${w.wicket} fell at ${w.runs} after ${formatOvers(w.balls)} overs: ${w.player}.`);

  const finished = inn.bowler && !inn.closed ? inn.overRuns.slice(0, -1) : inn.overRuns;
  if (finished.length > 0) {
    const overs = finished.map((runs, i) => ({ name: `over ${i + 1}`, runs }));
    const biggest = leaders(overs, (o) => o.runs);
    const quietest = leaders(overs, (o) => -o.runs);
    add(`The most runs in one over: ${biggest[0]!.runs}, in ${names(biggest)}.`, 'bigOver');
    add(`The fewest runs in one over: ${quietest[0]!.runs}, in ${names(quietest)}.`);
    add(`Runs in each finished over: ${overs.map((o) => `${o.name} had ${o.runs}`).join(', ')}.`);
  }
  if (inn.balls >= 6 * BALLS_PER_OVER) {
    add(`${team} scored ${inn.overRuns.slice(0, 6).reduce((a, b) => a + b, 0)} runs in the powerplay, the first 6 overs.`);
  }
  return facts;
}

export interface MatchHistory {
  /** The match before this one, if it is still stored. */
  previous: MatchState | null;
  /** Newest first. */
  results: { teams: string; result: string }[];
  /** The latest balls of this match, oldest first. */
  recentBalls: BallMessage[];
}

/** Everything the AI may use to answer a question. All numbers are computed here, never by the AI. */
export function matchFacts(state: MatchState, { previous, results, recentBalls }: MatchHistory): Fact[] {
  const inn = currentInnings(state);
  const { battingFirst, bowlingFirst, venue } = state.fixture;
  const facts: Fact[] = [{ text: `This match is ${battingFirst.name} against ${bowlingFirst.name}, ${OVERS} overs a side. ${battingFirst.name} batted first.` }];

  if (isVenue(venue)) {
    const { name, city, country } = venueOf(venue);
    facts.push({ text: `This match is played at ${name} in ${city}, ${country}.` });
  }
  if (state.result) facts.push({ topic: 'result', text: `This match is over: ${state.result}.` });
  else {
    facts.push({ topic: 'result', text: `This match is still being played, so it has no result yet. ${inn.battingTeam} are batting and ${inn.bowlingTeam} are bowling.` });
    const ballsLeft = OVERS * BALLS_PER_OVER - inn.balls;
    if (inn.target === null) {
      facts.push({ topic: 'chase', text: `This is the first innings, so there is no target yet. ${inn.battingTeam} have ${plural(ballsLeft, 'ball')} and ${plural(MAX_WICKETS - inn.wickets, 'wicket')} left.` });
    } else {
      const needed = inn.target - inn.runs;
      facts.push({ topic: 'chase', text: `${inn.battingTeam} are chasing a target of ${inn.target}. They need ${plural(needed, 'run')} from ${plural(ballsLeft, 'ball')} with ${plural(MAX_WICKETS - inn.wickets, 'wicket')} left, a required rate of ${runRate(needed, ballsLeft).toFixed(2)} an over.` });
    }
    const batters = inn.batting.filter((b) => b.status === 'batting');
    const bowler = inn.bowling.find((b) => b.name === (inn.bowler ?? inn.lastBowler));
    facts.push({ topic: 'atCrease', text: `Batting now: ${batters.map((b) => `${b.name} on ${b.runs} off ${b.balls}`).join(' and ')}. ${inn.striker} is on strike.${bowler ? ` ${inn.bowler ? 'Bowling now' : 'The last over was bowled by'}: ${bowler.name}, ${plural(bowler.wickets, 'wicket')} for ${plural(bowler.runs, 'run')}.` : ''}` });
    facts.push({ text: `The current partnership is ${plural(inn.partnership.runs, 'run')} from ${plural(inn.partnership.balls, 'ball')}.` });
  }
  if (recentBalls.length > 0) {
    facts.push({ text: `The last ${plural(recentBalls.length, 'ball')}, oldest first: ${recentBalls.map((b) => `${b.over}.${b.ball} ${b.bowler} to ${b.striker}, ${outcomeOf(b)}`).join('; ')}.` });
  }

  for (const innings of state.innings) facts.push(...inningsFacts(innings, 'This match'));
  if (state.innings.length === 2) {
    const everyone = state.innings.flatMap((i) => i.batting);
    const top = leaders(everyone, (b) => b.runs);
    if (top[0]!.runs > 0) facts.push({ topic: 'topScorer', text: `This match: the top scorer from both teams is ${names(top)} with ${plural(top[0]!.runs, 'run')}.` });
    const bowlers = state.innings.flatMap((i) => i.bowling);
    const best = leaders(bowlers, (b) => b.wickets * 1000 - b.runs);
    if (best[0]!.wickets > 0) facts.push({ topic: 'bestBowler', text: `This match: the best bowling from both teams is ${names(best)} with ${plural(best[0]!.wickets, 'wicket')} for ${plural(best[0]!.runs, 'run')}.` });
    const both = (text: string) => facts.push({ text: `This match, both teams: ${text}` });
    const regular = bowlers.filter((b) => b.balls >= 2 * BALLS_PER_OVER);
    if (regular.length > 0) {
      const tightest = leaders(regular, (b) => -economy(b));
      both(`the lowest economy rate, among bowlers with at least 2 overs, is ${names(tightest)}, ${economy(tightest[0]!).toFixed(2)} runs an over.`);
    }
    const settled = everyone.filter((b) => b.balls >= 10);
    if (settled.length > 0) {
      const fastest = leaders(settled, strikeRate);
      both(`the highest strike rate, among batters who faced at least 10 balls, is ${names(fastest)}, ${strikeRate(fastest[0]!).toFixed(1)}.`);
    }
    const total = (value: (b: BatterLine) => number) => everyone.reduce((sum, b) => sum + value(b), 0);
    const sixHitters = leaders(everyone, (b) => b.sixes);
    both(`${plural(total((b) => b.fours), 'four')} and ${total((b) => b.sixes)} sixes have been hit.`);
    if (sixHitters[0]!.sixes > 0) both(`the most sixes by one batter: ${names(sixHitters)}, ${sixHitters[0]!.sixes}.`);
    both(`${state.innings[0]!.runs + state.innings[1]!.runs} runs have been scored and ${state.innings[0]!.wickets + state.innings[1]!.wickets} wickets have fallen.`);
  }

  if (previous?.result) {
    facts.push({ text: `The previous match, a different game, was ${previous.fixture.battingFirst.name} against ${previous.fixture.bowlingFirst.name}: ${previous.result}.` });
    for (const innings of previous.innings) {
      facts.push(...inningsFacts(innings, 'Previous match').filter((f) => f.topic).map(({ text }) => ({ text })));
    }
  }
  if (results.length > 0) facts.push({ text: `Recent results, newest first: ${results.map((r) => `${r.teams}: ${r.result}`).join('; ')}.` });
  return facts;
}
