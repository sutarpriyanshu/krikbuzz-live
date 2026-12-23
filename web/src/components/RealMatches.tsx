import { useEffect, useRef, useState } from 'react';
import { request } from '../api';

interface RealMatch {
  id: string;
  name: string;
  format: string | null;
  status: string;
  phase: 'live' | 'upcoming' | 'finished';
  venue: string | null;
  startsAt: string | null;
  teams: { name: string; short: string; scores: string[] }[];
}

interface RealScores {
  matches: RealMatch[];
  updatedAt: string | null;
}

/** The server fetches new scores every few minutes at most, so asking more often gains nothing. */
const ASK_EVERY_MS = 60_000;

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayAndTime = (iso: string) => new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });

function useRealScores(): RealScores | null {
  const [scores, setScores] = useState<RealScores | null>(null);
  useEffect(() => {
    // The strip is an extra, so a failure leaves it as it was.
    const load = () => {
      if (document.visibilityState === 'visible') request<RealScores>('/api/real-matches').then(setScores, () => {});
    };
    load();
    const timer = setInterval(load, ASK_EVERY_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);
  return scores;
}

/** Scores of real matches, above the demo match. Shown only when there are any. */
export function RealMatches() {
  const scores = useRealScores();
  const [openId, setOpenId] = useState<string | null>(null);
  if (!scores?.updatedAt || scores.matches.length === 0) return null;
  const open = scores.matches.find(({ id }) => id === openId);

  return (
    <section aria-labelledby="real-heading" className="bg-[#141518] text-white">
      <div className="mx-auto max-w-7xl px-4 py-3 md:px-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="real-heading" className="font-score text-lg font-semibold">
            Real matches
          </h2>
          <p className="text-sm text-white/80">As of {time(scores.updatedAt)}</p>
        </div>
        <ul className="-mx-4 mt-2 flex snap-x gap-2 overflow-x-auto px-4 pb-1 md:-mx-8 md:px-8">
          {scores.matches.map((match) => (
            <li key={match.id} className="w-56 shrink-0 snap-start scroll-ml-4">
              <button onClick={() => setOpenId(match.id)} className="block size-full rounded-lg bg-white/12 px-3 py-2 text-left outline-white! hover:bg-white/20">
                <Phase match={match} />
                {match.teams.map((team) => (
                  <span key={team.name} className="flex justify-between gap-2 font-score text-lg leading-snug font-semibold">
                    <span className="truncate">{team.short}</span>
                    <span className="shrink-0 tabular-nums">{team.scores.at(-1) ?? ''}</span>
                  </span>
                ))}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {open && <Details key={open.id} match={open} onClose={() => setOpenId(null)} />}
    </section>
  );
}

function Phase({ match: { phase, format, startsAt } }: { match: RealMatch }) {
  const text = phase === 'live' ? 'Live' : phase === 'finished' ? 'Finished' : startsAt ? `Starts ${dayAndTime(startsAt)}` : 'Not started';
  return (
    <span className="mb-1 flex items-center gap-2 text-sm">
      <span className={phase === 'live' ? 'rounded bg-wicket px-1.5 font-semibold' : 'opacity-85'}>{text}</span>
      {format && <span className="opacity-85">{format}</span>}
    </span>
  );
}

function Details({ match, onClose }: { match: RealMatch; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="real-match-name"
      onClose={onClose}
      onClick={({ target }) => target === dialog.current && dialog.current.close()}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-surface text-ink backdrop:bg-black/70"
    >
      <div className="p-6">
        <h3 id="real-match-name" className="font-display text-2xl leading-tight">
          {match.name}
        </h3>
        <p className="mt-2 font-semibold">{match.status}</p>
        <dl className="mt-4 divide-y divide-line">
          {match.teams.map((team) => (
            <div key={team.name} className="flex items-baseline justify-between gap-3 py-2.5">
              <dt>{team.name}</dt>
              <dd className="shrink-0 text-right font-score text-2xl font-semibold tabular-nums">
                {team.scores.length > 0 ? team.scores.join(' and ') : <span className="font-sans text-sm font-normal text-muted">No score yet</span>}
              </dd>
            </div>
          ))}
        </dl>
        {match.venue && <p className="mt-2 text-sm text-muted">{match.venue}</p>}
        <p className="mt-2 text-sm text-muted">Scores from CricketData, a few minutes behind play. Predictions, chat and “What if?” are for the demo match below.</p>
        <button onClick={() => dialog.current?.close()} className="button mt-5 w-full">
          Close
        </button>
      </div>
    </dialog>
  );
}
