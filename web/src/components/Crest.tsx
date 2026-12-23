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
  const code = codeOfTeam(team);
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect x=".5" y=".5" width="47" height="47" rx="11" fill={coloursOf(team).main} stroke="#fff" strokeOpacity=".22" />
      {EMBLEMS[team] ? (
        <path d={EMBLEMS[team]} fill="#fff" />
      ) : (
        <text x="24" y={code.length > 3 ? 29 : 30} textAnchor="middle" fill="#fff" className={`font-bold [font-stretch:85%] ${code.length > 3 ? 'text-[14px]' : 'text-[17px]'}`}>
          {code}
        </text>
      )}
    </svg>
  );
}
