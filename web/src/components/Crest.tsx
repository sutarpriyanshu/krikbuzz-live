import { codeOfTeam, kitOf } from '../app/teams';

const EMBLEMS: Record<string, string> = {
  // A comet with its tail, a sun, a hawk's spread wings and a rhino's two horns.
  'Coastal Comets': 'M31 13a8 8 0 1 1-9 11L8 38l10-17L9 27l14-13a8 8 0 0 1 8-1Z',
  'Desert Dynamos': 'M24 8l3 7 7-4-2 8 8 1-6 5 6 5-8 1 2 8-7-4-3 7-3-7-7 4 2-8-8-1 6-5-6-5 8-1-2-8 7 4Z',
  'Highland Hawks': 'M24 34l-4-9-14-9 14 2 4 5 4-5 14-2-14 9Zm-9-9 5 4 4 11 4-11 5-4-3 10-6 7-6-7Z',
  'River Rhinos': 'M10 37c13 0 21-9 21-27 9 10 9 22 1 29H13Zm1-8c4-1 7-4 7-11 4 4 4 9 1 12l-5 2Z',
  // A star, a pair of fangs, a compass needle and a lance.
  'Metro Mavericks': 'M24 8l4.7 10.4 11.3 1.2-8.4 7.6 2.4 11.1L24 32.6l-10 5.7 2.4-11.1L8 19.6l11.3-1.2Z',
  'Valley Vipers': 'M8 10l11 3 5 16 5-16 11-3-10 29-6-6-6 6Z',
  'Northern Nomads': 'M24 6l8 16H16Zm0 36l-8-16 8 5 8-5Z',
  'Lagoon Lancers': 'M24 5l7 14-4 2v5h8v4h-8v13h-6V30h-8v-4h8v-5l-4-2Z',
};

/** A team's badge, with an emblem for the teams of the live match and letters for real ones. The name always stands beside it. */
export function Crest({ team, className = 'size-9' }: { team: string; className?: string }) {
  const code = codeOfTeam(team);
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect x=".5" y=".5" width="47" height="47" rx="13" fill={kitOf(team)} stroke="#fff" strokeOpacity=".45" />
      {EMBLEMS[team] ? (
        <path d={EMBLEMS[team]} fill="#fff" />
      ) : (
        <text x="24" y={code.length > 3 ? 29 : 30} textAnchor="middle" fill="#fff" className={`font-bold ${code.length > 3 ? 'text-[16px]' : 'text-[20px]'}`}>
          {code}
        </text>
      )}
    </svg>
  );
}
