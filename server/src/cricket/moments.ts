import { plural } from './describe.js';
import { finishedOverRuns } from './predictions.js';

import { BALLS_PER_OVER, OVERS, type Delivery, type MatchState } from './types.js';

/** What made this ball matter beyond its own runs, as plain facts for the commentary. */
export function momentsOf(before: MatchState, after: MatchState, d: Delivery): string[] {
  const was = before.innings[d.innings - 1]!;
  const now = after.innings[d.innings - 1]!;
  const moments: string[] = [];
  const passed = (from: number, to: number, marks: number[]) => marks.find((mark) => from < mark && to >= mark);

  const batterRuns = (inn: typeof now) => inn.batting.find((b) => b.name === d.striker)!;
  const milestone = passed(batterRuns(was).runs, batterRuns(now).runs, [50, 100]);
  if (milestone) moments.push(`${d.striker} reaches ${milestone} from ${plural(batterRuns(now).balls, 'ball')}`);

  const wickets = (inn: typeof now) => inn.bowling.find((b) => b.name === d.bowler)?.wickets ?? 0;
  if (wickets(now) > wickets(was) && wickets(now) >= 3) moments.push(`${d.bowler} now has ${wickets(now)} wickets`);

  if (d.wicket) {
    const out = now.batting.find((b) => b.name === d.wicket!.playerOut)!;
    moments.push(`${out.name} made ${out.runs} off ${out.balls}`);
  }
  const teamMark = passed(was.runs, now.runs, [50, 100, 150, 200]);
  if (teamMark) moments.push(`${now.battingTeam} reach ${teamMark}`);
  if (now.partnership.runs >= 50 && was.partnership.runs < 50) moments.push('The partnership reaches 50');

  if (after.result) moments.push(`Match over: ${after.result}`);
  else if (now.closed) moments.push(`End of the innings: ${now.battingTeam} ${now.runs}/${now.wickets}`);
  else {
    const overRuns = finishedOverRuns(after, d);
    if (overRuns !== null) moments.push(`End of the over: ${plural(overRuns, 'run')} from it`);
    const ballsLeft = OVERS * BALLS_PER_OVER - now.balls;
    if (now.target !== null && (overRuns !== null || ballsLeft <= 12)) {
      moments.push(`${now.battingTeam} need ${now.target - now.runs} from ${plural(ballsLeft, 'ball')}`);
    }
  }
  return moments;
}

