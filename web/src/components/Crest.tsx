import { codeOfTeam, coloursOf } from '../app/teams';

const EMBLEMS: Record<string, string> = {
  // A comet with its tail, a sun, a hawk's spread wings and a rhino's two horns.
  'Coastal Comets': 'M31 13a8 8 0 1 1-9 11L8 38l10-17L9 27l14-13a8 8 0 0 1 8-1Z',
  'Desert Dynamos': 'M24 8l3 7 7-4-2 8 8 1-6 5 6 5-8 1 2 8-7-4-3 7-3-7-7 4 2-8-8-1 6-5-6-5 8-1-2-8 7 4Z',
  'Highland Hawks': 'M24 34l-4-9-14-9 14 2 4 5 4-5 14-2-14 9Zm-9-9 5 4 4 11 4-11 5-4-3 10-6 7-6-7Z',
  'River Rhinos': 'M10 37c13 0 21-9 21-27 9 10 9 22 1 29H13Zm1-8c4-1 7-4 7-11 4 4 4 9 1 12l-5 2Z',
};

/** A team's badge, with an emblem for the teams of the live match and letters for real ones. The name always stands beside it. */
export function Crest({ team, className = 'size-9' }: { team: string; className?: string }) {
  const { main, deep } = coloursOf(team);
  const code = codeOfTeam(team);
  return (
    <svg viewBox="0 0 48 52" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M3 3h42v26q0 14-21 21Q3 43 3 29Z" fill={main} stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
      <path d="M24 4.500h19.500V29q0 13-19.500 19.500Z" fill={deep} opacity=".55" />
      {EMBLEMS[team] ? (
        <path d={EMBLEMS[team]} fill="#fff" />
      ) : (
        <text x="24" y="31" textAnchor="middle" fill="#fff" className={`font-score font-bold ${code.length > 3 ? 'text-[16px]' : 'text-[20px]'}`}>
          {code}
        </text>
      )}
    </svg>
  );
}
