import { useEffect, useState } from 'react';
import { outcomeOf } from '../feed/describe';
import type { Ball } from '../feed/types';

/** Tells screen readers about wickets and finished overs. Reading out every ball would never stop. */
export function Announcer({ latest }: { latest: Ball | undefined }) {
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!latest) return;
    const { battingTeam, runs, wickets, overs } = latest.score;
    const score = `${battingTeam} ${runs} for ${wickets}`;
    if (latest.wicket) setMessage(`Wicket. ${outcomeOf(latest)}. ${score}.`);
    else if (overs.endsWith('.0')) setMessage(`After ${overs.slice(0, -2)} overs, ${score}.`);
  }, [latest]);

  return (
    <p role="status" className="sr-only">
      {message}
    </p>
  );
}
