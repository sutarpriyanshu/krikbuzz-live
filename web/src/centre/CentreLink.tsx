import { centreLink } from '../app/route';
import { onEnter } from './screen';

/** The way into the 3D stadium, on every simulated match. `of` tells links apart when several are on a page. */
export function CentreLink({ matchId, of, className = '' }: { matchId: string; of?: string; className?: string }) {
  return (
    <a
      href={centreLink(matchId)}
      onClick={onEnter}
      className={`flex min-h-12 items-center gap-3 bg-ink py-2 font-extrabold text-on-accent -outline-offset-3! hover:bg-accent ${className}`}
    >
      <svg viewBox="0 0 32 20" className="h-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
        <ellipse cx="16" cy="11" rx="14.500" ry="7.500" />
        <ellipse cx="16" cy="12" rx="8.500" ry="3.800" />
        <path d="M16 10v4M4 6V1M28 6V1" strokeLinecap="round" />
      </svg>
      <span className="text-lg leading-tight">
        Match centre{of && <span className="sr-only"> of {of}</span>}
        <span className="block text-sm font-semibold sm:ml-3 sm:inline sm:text-base">Watch every ball in a 3D stadium</span>
      </span>
      <svg viewBox="0 0 24 24" className="ml-auto size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </a>
  );
}
