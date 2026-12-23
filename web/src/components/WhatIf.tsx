import { chanceForBattingFirst, percent, projectedTotal, situationOf } from '@cricket/forecast';
import { applyDelivery, formatOvers, startMatch } from '@cricket/scoring';
import type { Delivery, MatchState } from '@cricket/types';
import { changed, optionsFor, playOut, type WhatIf as Event } from '@cricket/whatIf';
import { useEffect, useRef, useState } from 'react';
import { request } from '../api';
import { coloursOf } from '../app/teams';
import { outcomeOf } from '../feed/describe';
import type { Ball, LiveData } from '../feed/types';
import { BallChip } from './BallChip';

const NAMES: Record<Event, string> = { dot: 'a dot ball', single: 'one run', four: 'a four', six: 'a six', wicket: 'a wicket' };

const SHORT: Record<Event, string> = { dot: '0', single: '1', four: '4', six: '6', wicket: 'Out' };

/** One ball, and the match just before it. Kept as it was, however far the match has gone since. */
export interface Moment {
  ball: Ball;
  before: MatchState;
}

export function momentOf({ state, balls }: LiveData, ball: Ball): Moment {
  const earlier = balls.slice(0, balls.findIndex(({ seq }) => seq === ball.seq));
  return { ball, before: earlier.reduce<MatchState>(applyDelivery, startMatch(state.fixture)) };
}

export function WhatIfButton({ ball, onClick, isQuiet = false }: { ball: Ball; onClick: (ball: Ball) => void; isQuiet?: boolean }) {
  return (
    <button
      onClick={() => onClick(ball)}
      aria-label={`What if ball ${ball.over}.${ball.ball}, ${outcomeOf(ball)}, had gone differently?`}
      className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold ${
        isQuiet ? '-mr-2 min-w-11 opacity-75 hover:opacity-100' : 'border-2 border-current px-3'
      }`}
    >
      <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 10h5c4 0 4-6 9-6M7 10c4 0 4 6 9 6M13.500 1.500 16.500 4l-3 2.500M13.500 13.500l3 2.500-3 2.500" />
      </svg>
      {!isQuiet && <span className="whitespace-nowrap">What if?</span>}
    </button>
  );
}

export function WhatIfDialog({ matchId, moment, onClose }: { matchId: string; moment: Moment; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { ball, before } = moment;
  const options = optionsFor(ball);
  const [event, setEvent] = useState<Event>(options.includes('six') ? 'six' : options.at(-1)!);
  useEffect(() => dialog.current?.showModal(), []);

  const inn = before.innings[ball.innings - 1]!;
  const other = changed(ball, event);
  const actual = versionOf(before, ball);
  const instead = versionOf(before, other);
  const difference = instead.chance - actual.chance;
  const { main } = coloursOf(inn.battingTeam);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="what-if-heading"
      onClose={onClose}
      onClick={({ target }) => target === dialog.current && dialog.current.close()}
      className="mt-auto max-h-[94dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-surface text-ink backdrop:bg-black/70 md:m-auto md:w-[34rem] md:rounded-2xl"
    >
      <div className="on-team p-5 text-ink" style={{ background: main }}>
        <div className="flex items-start justify-between gap-3">
          <h2 id="what-if-heading" className="font-display text-4xl leading-tight">
            What if?
          </h2>
          <button onClick={() => dialog.current?.close()} className="-mt-1 -mr-2 min-h-11 rounded-lg px-3 font-semibold">
            Close
          </button>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <BallChip ball={ball} />
          <p>
            Ball {ball.over}.{ball.ball}, {ball.bowler} to {ball.striker}: {outcomeOf(ball)}.
          </p>
        </div>
        <p className="mt-4 text-sm font-semibold" id="what-if-choice">
          Change it to
        </p>
        <div role="group" aria-labelledby="what-if-choice" className="mt-2 grid auto-cols-fr grid-flow-col gap-2">
          {options.map((option) => (
            <button
              key={option}
              aria-label={`${SHORT[option]}, ${NAMES[option]}`}
              aria-pressed={option === event}
              onClick={() => setEvent(option)}
              className="min-h-14 rounded-lg border-2 border-line font-display text-2xl aria-pressed:border-six aria-pressed:bg-six aria-pressed:text-on-six"
            >
              {SHORT[option]}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5">
        <p aria-live="polite" className="font-display text-3xl leading-tight">
          {difference === 0
            ? 'It would hardly have mattered'
            : `${inn.battingTeam} ${difference > 0 ? 'gain' : 'lose'} ${Math.abs(difference)} points of win chance`}
        </p>
        <dl className="mt-4 grid gap-4">
          <Bar name="What happened" version={actual} colour="var(--muted)" />
          <Bar name={`With ${NAMES[event]}`} version={instead} colour={main} />
        </dl>
        <Explanation key={event} matchId={matchId} seq={ball.seq} event={event} />
        <Ending key={`${event}-ending`} before={before} ball={other} />
      </div>
    </dialog>
  );
}

function versionOf(before: MatchState, ball: Delivery) {
  const after = applyDelivery(before, ball);
  const situation = situationOf(after);
  const chance = chanceForBattingFirst(situation);
  const inn = after.innings[ball.innings - 1]!;
  return {
    chance: percent(ball.innings === 1 ? chance : 1 - chance),
    score: `${inn.runs}/${inn.wickets} in ${formatOvers(inn.balls)}`,
    projected: projectedTotal(situation),
  };
}

function Bar({ name, version: { chance, score, projected }, colour }: { name: string; version: ReturnType<typeof versionOf>; colour: string }) {
  return (
    <div>
      <dt className="flex justify-between gap-3 text-sm">
        <span className="font-semibold">{name}</span>
        <span className="text-muted tabular-nums">
          {score}
          {projected !== null && `, heading for ${projected}`}
        </span>
      </dt>
      <dd className="mt-1 flex items-center gap-3">
        <span className="h-9 flex-1 overflow-hidden rounded-md bg-page">
          <span className="block h-full origin-left rounded-md transition-transform duration-500 ease-out" style={{ background: colour, transform: `scaleX(${chance / 100})` }} />
        </span>
        <span className="w-16 text-right font-display text-3xl tabular-nums">{chance}%</span>
      </dd>
    </div>
  );
}

/** The numbers above are worked out on this device. Only these words come from the server. */
function Explanation({ matchId, seq, event }: { matchId: string; seq: number; event: Event }) {
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let isGone = false;
    // Trying several results quickly shouldn't use up the AI.
    const timer = setTimeout(async () => {
      try {
        const { explanation } = await request<{ explanation: string }>(`/api/matches/${matchId}/what-if`, { seq, event });
        if (!isGone) setText(explanation);
      } catch {
        if (!isGone) setProblem('The AI can’t explain this one right now. The numbers still hold.');
      }
    }, 400);
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [matchId, seq, event]);
  return (
    <p aria-live="polite" className={`mt-4 min-h-12 ${text ? '' : 'text-muted'}`}>
      {text ?? (problem || 'The AI is looking at what it would have meant…')}
    </p>
  );
}

function Ending({ before, ball }: { before: MatchState; ball: Delivery }) {
  const [end, setEnd] = useState<MatchState | null>(null);
  return (
    <div className="mt-4 border-t-2 border-line pt-4">
      <div aria-live="polite">
        {end && (
          <>
            <p className="font-display text-2xl leading-tight">{end.result}</p>
            <ul className="mt-2 mb-4 space-y-1">
              {end.innings.map((inn) => (
                <li key={inn.number} className="flex justify-between gap-3">
                  <span>{inn.battingTeam}</span>
                  <span className="font-score text-xl font-semibold tabular-nums">
                    {inn.runs}/{inn.wickets} ({formatOvers(inn.balls)})
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <button onClick={() => setEnd(playOut(applyDelivery(before, ball), Math.random))} className="button w-full">
        {end ? 'Play it out again' : 'Play out the rest of this match'}
      </button>
      <p className="mt-2 text-sm text-muted">Shows one way it could have ended. Every try is different.</p>
    </div>
  );
}
