import { useState } from 'react';
import { detailOf, outcomeOf, plural, toneOf, type Tone } from '../feed/describe';
import type { Ball, InningsSummary } from '../feed/types';
import { BallChip } from './BallChip';
import { SummaryCard } from './SummaryCard';
import { WhatIfButton } from './WhatIf';

/** How long a recap stays open, counted in overs of the next innings. */
const NEWS_FOR_OVERS = 3;

const PAGE = 30;

interface Props {
  balls: Ball[];
  summary: InningsSummary | null;
  onWhatIf: (ball: Ball) => void;
}

export function BallFeed({ balls, summary, onWhatIf }: Props) {
  const [shown, setShown] = useState(PAGE);
  const visible = balls.slice(-shown).reverse();
  const recap = summary && (
    <SummaryCard key={`${summary.loop}-${summary.innings}`} summary={summary} isNews={(balls.at(-1)?.over ?? 0) < NEWS_FOR_OVERS} />
  );
  if (balls.length === 0) {
    return (
      <>
        {recap}
        <p className="px-4 py-8 text-center text-muted">The first ball is on its way.</p>
      </>
    );
  }
  return (
    <>
      {recap}
      <ol className="divide-y divide-line">
        {visible.map((ball, i) => {
          // The feed runs newest first, so the ball above is the one bowled next.
          const next = i === 0 ? undefined : visible[i - 1];
          const endsOver = next && (next.over !== ball.over || next.innings !== ball.innings);
          return (
            <li key={ball.seq} className={i === 0 ? 'animate-arrive' : undefined}>
              {endsOver && <OverEnd ball={ball} balls={balls} inningsOver={next.innings !== ball.innings} />}
              <BallRow ball={ball} onWhatIf={onWhatIf} />
            </li>
          );
        })}
      </ol>
      {shown < balls.length && (
        <div className="p-4">
          <button onClick={() => setShown(shown + PAGE)} className="button-quiet w-full">
            Show earlier balls
          </button>
        </div>
      )}
    </>
  );
}

/** Sixes and wickets fill the row, so the story of an over can be read at a glance. */
const ROWS: Partial<Record<Tone, string>> = {
  six: 'bg-six text-on-six',
  wicket: 'bg-wicket text-white',
};

function BallRow({ ball, onWhatIf }: { ball: Ball; onWhatIf: (ball: Ball) => void }) {
  const tone = toneOf(ball);
  const isBig = tone === 'four' || tone === 'six' || tone === 'wicket';
  const outcome = outcomeOf(ball);
  const filled = ROWS[tone];
  return (
    <div className={`flex items-center gap-3 px-4 md:px-6 ${isBig ? 'py-4' : 'py-2'} ${filled ?? ''}`}>
      <span className={`w-9 shrink-0 text-right font-score text-xl font-semibold tabular-nums ${filled ? '' : 'text-muted'}`}>
        {ball.over}.{ball.ball}
      </span>
      <BallChip ball={ball} isInverted />
      <p className="min-w-0 flex-1">
        <span className={isBig ? 'font-display text-2xl leading-tight' : 'font-semibold'}>{outcome[0]!.toUpperCase() + outcome.slice(1)}</span>
        {ball.freeHit && <span className={filled ? '' : 'text-muted'}> (free hit)</span>}
        <span className={`block text-[0.9375rem] ${filled ? '' : 'text-muted'}`}>{ball.commentary ?? plainLine(ball)}</span>
      </p>
      <WhatIfButton ball={ball} onClick={onWhatIf} isQuiet={!isBig} />
    </div>
  );
}

/** Shown until the AI's line arrives, and for good if it never does. */
function plainLine(ball: Ball) {
  const detail = detailOf(ball);
  return `${ball.bowler} to ${ball.striker}${detail ? `: ${detail}` : ''}`;
}

function OverEnd({ ball, balls, inningsOver }: { ball: Ball; balls: Ball[]; inningsOver: boolean }) {
  const runs = balls
    .filter((b) => b.innings === ball.innings && b.over === ball.over)
    .reduce((total, b) => total + b.runs, 0);
  const { battingTeam, wickets, runs: total } = ball.score;
  return (
    <p className="flex justify-between gap-3 bg-page px-4 py-3 font-score text-lg font-semibold md:px-6">
      <span>{inningsOver ? 'End of the innings' : `End of over ${ball.over + 1}: ${plural(runs, 'run')}`}</span>
      <span className="tabular-nums">
        {battingTeam} {total}/{wickets}
      </span>
    </p>
  );
}
