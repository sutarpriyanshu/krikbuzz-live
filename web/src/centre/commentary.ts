import type { Ball, LiveData } from '../feed/types';
import { plural, shortName } from '../feed/describe';

export interface Call {
  seq: number;
  text: string;
  /** Worth breaking off the sentence before it. */
  isBig: boolean;
}

/**
 * What a commentator says as the ball is over. Written here and not by the AI, whose lines come
 * seconds later, because on television the voice and the picture belong together.
 */
export function callOf(ball: Ball, { state }: Pick<LiveData, 'state'>): Call {
  const inn = state.innings[ball.innings - 1]!;
  const said = [whatHappened(ball), milestone(ball, state)];
  const left = 120 - inn.balls;
  const isOverDone = inn.balls > 0 && inn.balls % 6 === 0 && !(ball.extra?.kind === 'wide' || ball.extra?.kind === 'noBall');
  if (state.result) said.push(`${state.result}!`);
  else if (inn.closed) said.push(`The innings ends at ${inn.runs} for ${inn.wickets}.`);
  else if (inn.target !== null && left <= 18) said.push(`${inn.target - inn.runs} needed from ${left}.`);
  else if (isOverDone) said.push(`After ${plural(inn.balls / 6, 'over')}, ${inn.runs} for ${inn.wickets}.`);
  return { seq: ball.seq, text: said.filter(Boolean).join(' '), isBig: Boolean(ball.wicket || ball.batRuns >= 4 || state.result) };
}

function whatHappened(ball: Ball): string {
  const { batRuns, extra, wicket, detail, seq } = ball;
  const batter = shortName(ball.striker);
  const bowler = shortName(ball.bowler);
  const area = detail?.area;
  /** The same ball is always called the same way, and neighbours differently. */
  const pick = (...lines: (string | false | null | undefined)[]) => {
    const usable = lines.filter((line): line is string => Boolean(line));
    return usable[seq % usable.length]!;
  };
  if (wicket) {
    const out = shortName(wicket.playerOut);
    const fielder = shortName(wicket.fielder ?? '');
    switch (wicket.kind) {
      case 'caught':
        return pick(`In the air, and taken by ${fielder}! ${out} is out!`, `Caught! ${fielder} holds on, and ${out} has to go!`, `Straight to ${fielder}! ${bowler} gets ${out}!`);
      case 'bowled':
        return pick(`Bowled! ${bowler} knocks over ${out}'s stumps!`, `Through the gate! ${out} is bowled!`);
      case 'lbw':
        return pick(`Big appeal, and given! ${out} is out LBW!`, `That's plumb! ${bowler} traps ${out}!`);
      case 'runOut':
        return pick(`Direct from ${fielder}, and ${out} is run out!`, `Trouble here! ${out} is short, run out!`);
      case 'stumped':
        return `Stumped! ${out} was out of the crease!`;
    }
  }
  if (extra?.kind === 'wide') return extra.runs > 1 ? `Wide, and they run. ${extra.runs} extras.` : pick(`Wide from ${bowler}.`, 'Too wide, says the umpire.');
  if (extra?.kind === 'noBall') return batRuns >= 4 ? `No-ball, and it goes for ${batRuns}!` : 'No-ball! A free hit is coming.';
  if (extra) return `${plural(extra.runs, extra.kind === 'bye' ? 'bye' : 'leg bye')} taken.`;
  if (batRuns === 6) return pick(area && `Six! ${batter} launches it over ${area}!`, `That's huge! Six runs for ${batter}!`, 'Up, up and gone! Into the crowd for six!', `${batter} goes big! Six!`);
  if (batRuns === 4) return pick(area && `Four! ${batter} finds the gap at ${area}!`, `Cracking shot from ${batter}! Four!`, 'No stopping that! It races away for four!', area && `Past ${area}, and four more!`);
  if (batRuns === 0) {
    if (detail?.shot === 'missed') return pick(`Beaten! Lovely from ${bowler}.`, `Past the bat! ${batter} misses.`);
    if (detail?.shot === 'left alone') return pick('Left alone.', `${batter} lets it go.`);
    return pick(`Good ball from ${bowler}.`, 'No run.', area && `Straight to ${area}. No run.`, `${batter} keeps it out.`);
  }
  if (batRuns === 1) return pick('Just a single.', area && `Towards ${area}, for one.`, `${batter} takes one.`, 'They cross for a single.');
  return pick(area && `Into the gap at ${area}. ${word(batRuns)} runs.`, `Good running! ${word(batRuns)} to ${batter}.`, `They come back for ${word(batRuns).toLowerCase()}.`);
}

const word = (runs: number) => ['No', 'One', 'Two', 'Three'][runs] ?? String(runs);

function milestone({ innings, striker, batRuns, wicket, bowler }: Ball, state: LiveData['state']): string {
  const inn = state.innings[innings - 1]!;
  const runs = inn.batting.find(({ name }) => name === striker)?.runs ?? 0;
  if (runs >= 100 && runs - batRuns < 100) return `That's a hundred for ${shortName(striker)}!`;
  if (runs >= 50 && runs - batRuns < 50) return `And that's fifty for ${shortName(striker)}!`;
  const wickets = inn.bowling.find(({ name }) => name === bowler)?.wickets ?? 0;
  if (wicket && wicket.kind !== 'runOut' && wickets >= 3) return `Wicket number ${wickets} for ${shortName(bowler)}!`;
  return '';
}
