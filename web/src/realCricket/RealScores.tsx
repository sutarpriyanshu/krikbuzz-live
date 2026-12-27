import { isWithoutScore, type RealMatch } from '@realCricket/types';
import { useState } from 'react';
import { realLink } from '../app/route';
import { Crest } from '../components/Crest';
import { Tabs } from '../components/Tabs';
import { dayOf, timeOf } from '../leagues/format';
import { inBattingOrder, momentOf, useRealScores } from './scores';

/** How many matches a list shows at first. */
const FIRST = 6;

/** Scores of real matches around the world. Nothing is shown while the server has no key for them. */
export function RealScores() {
  const { data } = useRealScores();
  if (!data?.isOn || !data.updatedAt || data.matches.length === 0) return null;
  const tabs = (
    [
      ['On now', ({ phase }) => phase === 'live'],
      ['Results', (match) => match.phase === 'finished' && !isWithoutScore(match)],
      ['No score', isWithoutScore],
      ['Next', ({ phase }) => phase === 'upcoming'],
    ] as [string, (match: RealMatch) => boolean][]
  )
    .map(([name, belongs]) => ({ name, matches: data.matches.filter(belongs) }))
    .filter(({ matches }) => matches.length > 0)
    .map(({ name, matches }) => ({ name, content: <MatchList matches={matches} /> }));
  return (
    <section aria-label="World scores" className="card">
      <h3 className="title px-4 pt-4">World scores</h3>
      <p className="px-4 pb-2 text-sm text-muted">Updated {momentOf(data.updatedAt)}. New scores come every 5 to 45 minutes during play.</p>
      <Tabs label="World scores" tabs={tabs} />
    </section>
  );
}

function MatchList({ matches }: { matches: RealMatch[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const shown = isOpen ? matches : matches.slice(0, FIRST);
  return (
    <>
      <ul className="grid grid-cols-1 gap-px bg-line md:grid-cols-2 lg:grid-cols-3">
        {shown.map((match) => (
          <li key={match.id} className="bg-surface">
            <MatchItem match={match} />
          </li>
        ))}
      </ul>
      {shown.length < matches.length && (
        <div className="p-4">
          <button onClick={() => setIsOpen(true)} className="button-quiet w-full">
            Show all {matches.length} matches
          </button>
        </div>
      )}
    </>
  );
}

function MatchItem({ match }: { match: RealMatch }) {
  const { id, contest, format, phase, status, report, startsAt } = match;
  return (
    <a href={realLink(id)} className="block h-full px-4 py-3 -outline-offset-3! hover:bg-raised">
      <span className="flex justify-between gap-3 text-sm text-muted">
        <span className="truncate">{[contest, format].filter(Boolean).join(', ')}</span>
        {phase === 'live' && <span className="shrink-0 pill">{status}</span>}
      </span>
      {inBattingOrder(match).map(({ name, score }) => (
        <span key={name} className="mt-1 flex items-center gap-2 text-lg leading-snug font-bold">
          <Crest team={name} className="size-6" />
          <span className="min-w-0 flex-1 truncate">{name}</span>
          <span className="shrink-0 tabular-nums">{score}</span>
        </span>
      ))}
      <span className="mt-1 block text-sm">{phase === 'upcoming' ? `${dayOf(startsAt)}, ${timeOf(startsAt)}` : (report ?? (isWithoutScore(match) ? `Started ${timeOf(startsAt)}. Our score source has no score for it.` : phase === 'finished' ? status : null))}</span>
    </a>
  );
}
