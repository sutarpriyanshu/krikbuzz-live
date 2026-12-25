import { currentInnings, formatOvers } from '@cricket/scoring';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { codeOfTeam } from '../app/teams';
import { BallChip } from '../components/BallChip';
import { Crest } from '../components/Crest';
import { shortName } from '../feed/describe';
import type { LiveData } from '../feed/types';
import type { Call } from './commentary';

const BUTTONS_MS = 4000;

/** What lies over the picture in TV mode. The buttons stay away until the fan taps. */
export function TvView({ data, story, call, isBehind, children }: { data: LiveData; story: string; call: Call | null; isBehind: boolean; children: ReactNode }) {
  const [tappedAt, setTappedAt] = useState(() => Date.now());
  const [hasButtons, setHasButtons] = useState(true);
  const buttons = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasButtons) return;
    const timer = setInterval(() => {
      // Someone on a keyboard is still choosing.
      if (Date.now() - tappedAt > BUTTONS_MS && !buttons.current?.querySelector(':focus-visible')) setHasButtons(false);
    }, 400);
    return () => clearInterval(timer);
  }, [hasButtons, tappedAt]);
  const keep = () => {
    setTappedAt(Date.now());
    setHasButtons(true);
  };

  return (
    <>
      <button aria-label="Show the buttons" onClick={() => (hasButtons ? setHasButtons(false) : keep())} onPointerMove={(event) => event.pointerType === 'mouse' && keep()} className="absolute inset-0 -outline-offset-4!" />
      <div ref={buttons} onClick={keep} className={`relative flex items-start justify-between gap-2 p-2 transition-opacity duration-300 ${hasButtons ? '[&>*]:pointer-events-auto' : 'invisible opacity-0'}`}>
        {children}
      </div>
      {!hasButtons && (
        <p className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-surface/85 px-2.5 py-0.5 text-sm font-bold">
          <span className="size-2 rounded-full bg-wicket" />
          Live
        </p>
      )}
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1.5 p-2 @3xl:p-4">
        {/* The voice says the same, and screen readers hear the big moments elsewhere. */}
        {call && (
          <p key={call.seq} aria-hidden="true" className="max-w-[92%] animate-arrive rounded-lg bg-black/65 px-3 py-1 text-center text-sm leading-snug font-semibold text-white @3xl:text-lg">
            {call.text}
          </p>
        )}
        <ScoreBug data={data} story={isBehind ? 'Reconnecting' : story} />
      </div>
    </>
  );
}

/** One slim line: the score, who is batting, what is needed, this over and the bowler. */
function ScoreBug({ data: { state, balls }, story }: { data: LiveData; story: string }) {
  const inn = currentInnings(state);
  const batters = inn.batting.filter(({ status }) => status === 'batting');
  const bowler = inn.bowling.find(({ name }) => name === (inn.bowler ?? inn.lastBowler));
  const last = balls.at(-1);
  const over = last ? balls.filter((ball) => ball.innings === last.innings && ball.over === last.over) : [];
  return (
    <section aria-label="Live score" className="flex w-full max-w-5xl items-stretch overflow-hidden rounded-xl bg-surface/92 text-sm leading-tight whitespace-nowrap shadow-lg @3xl:text-base">
      <div className="flex shrink-0 items-center gap-2 bg-accent px-2.5 py-1.5 text-on-accent @3xl:px-4">
        <Crest team={inn.battingTeam} className="size-7 @3xl:size-9" />
        <p className="font-display text-2xl leading-none tabular-nums @3xl:text-4xl">
          <span key={inn.runs} className="inline-block origin-bottom animate-bump">
            {inn.runs}
          </span>
          /{inn.wickets}
        </p>
        <p className="text-xs leading-tight font-bold tabular-nums @3xl:text-sm">
          {codeOfTeam(inn.battingTeam)}
          <span className="block">{formatOvers(inn.balls)}</span>
        </p>
      </div>
      <div className="hidden min-w-0 flex-col justify-center px-3 @md:flex @3xl:px-5">
        {batters.map(({ name, runs, balls }) => (
          <p key={name} className={`flex justify-between gap-3 tabular-nums ${name === inn.striker ? 'font-bold' : 'text-muted'}`}>
            <span className="truncate">
              {shortName(name)}
              {name === inn.striker && <span className="text-accent-text">*</span>}
            </span>
            <span>
              {runs} <span className="font-medium text-muted">{balls}</span>
            </span>
          </p>
        ))}
      </div>
      <p className="flex min-w-0 flex-1 items-center justify-center px-2 text-center font-bold">
        <span className="truncate">{story}</span>
      </p>
      <ul aria-label="This over" className="hidden shrink-0 items-center gap-0.5 @2xl:flex [&_span]:size-7 [&_span]:text-xs">
        {over.slice(-7).map((ball) => (
          <li key={ball.seq}>
            <BallChip ball={ball} />
          </li>
        ))}
      </ul>
      {bowler && (
        <p className="flex shrink-0 flex-col justify-center px-3 text-right @max-sm:hidden @3xl:px-5">
          <span className="font-bold">{shortName(bowler.name)}</span>
          <span className="text-muted tabular-nums">
            {bowler.wickets}/{bowler.runs} ({formatOvers(bowler.balls)})
          </span>
        </p>
      )}
    </section>
  );
}
