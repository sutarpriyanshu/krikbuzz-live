import { useState } from 'react';
import { detailOf, outcomeOf, plural, toneOf, type Tone } from '../feed/describe';
import type { Ball, InningsSummary } from '../feed/types';
import { BallChip } from './BallChip';
import { SummaryCard } from './SummaryCard';
import { WhatIfButton } from './WhatIf';

/** How long a recap stays open, counted in overs of the next innings. */
const NEWS_FOR_OVERS = 3;

const PAGE = 18;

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

/** A bar at the edge, so the story of an over can be read at a glance. */
const EDGES: Partial<Record<Tone, string>> = {
  four: 'border-ink',
  six: 'border-accent',
  wicket: 'border-wicket bg-wicket/15',
};

function BallRow({ ball, onWhatIf }: { ball: Ball; onWhatIf: (ball: Ball) => void }) {
  const tone = toneOf(ball);
  const isBig = tone === 'four' || tone === 'six' || tone === 'wicket';
  const outcome = outcomeOf(ball);
  return (
    <div className={`flex items-center gap-3 pr-4 pl-3 md:pr-6 ${isBig ? 'py-3' : 'py-2'} border-l-4 ${EDGES[tone] ?? 'border-transparent'}`}>
      <span className={`w-9 shrink-0 text-right text-lg font-semibold tabular-nums text-muted`}>
        {ball.over}.{ball.ball}
      </span>
      <BallChip ball={ball} />
      {/* On a phone the button goes below the text, which would otherwise be squeezed. */}
      <div className="min-w-0 flex-1 md:flex md:items-center md:justify-between md:gap-4">
        <p className="min-w-0">
          <span className={isBig ? 'text-xl leading-snug font-bold' : 'font-semibold'}>{outcome[0]!.toUpperCase() + outcome.slice(1)}</span>
          {ball.freeHit && <span className="text-muted"> (free hit)</span>}
          <span className="block text-muted">{ball.commentary ?? plainLine(ball)}</span>
        </p>
        {isBig && (
          <div className="mt-2 shrink-0 md:mt-0">
            <WhatIfButton ball={ball} onClick={onWhatIf} />
          </div>
        )}
      </div>
      {!isBig && <WhatIfButton ball={ball} onClick={onWhatIf} isQuiet />}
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
    <p className="flex justify-between gap-3 bg-raised/50 px-4 py-2.5 text-sm font-semibold md:px-6">
      <span>{inningsOver ? 'End of the innings' : `End of over ${ball.over + 1}: ${plural(runs, 'run')}`}</span>
      <span className="tabular-nums">
        {battingTeam} {total}/{wickets}
      </span>
    </p>
  );
}
