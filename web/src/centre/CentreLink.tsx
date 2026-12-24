import { centreLink } from '../app/route';
import { onEnter } from './screen';

/** The way into the 3D stadium, on every simulated match. `of` tells links apart when several are on a page. */
export function CentreLink({ matchId, of, className = '' }: { matchId: string; of?: string; className?: string }) {
  return (
    <a href={centreLink(matchId)} onClick={onEnter} className={`button ${className}`}>
      <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor" aria-hidden="true">
        <path d="M7 4.800v14.400a1 1 0 0 0 1.500.9l12-7.200a1 1 0 0 0 0-1.800l-12-7.200A1 1 0 0 0 7 4.800" />
      </svg>
      <span>
        3D match centre{of && <span className="sr-only"> of {of}</span>}
      </span>
    </a>
  );
}
