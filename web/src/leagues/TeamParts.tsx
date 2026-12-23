import type { TeamGroup, TeamRecord } from '@leagues/types';
import { teamLink } from '../app/route';
import { Crest } from '../components/Crest';
import { ratio } from './format';

export const RECORD_COLUMNS = ['Mat', 'Won', 'Lost', 'Tied', 'Drawn', 'N/R', 'Won %'];
export const shareWon = ({ won, matches }: TeamRecord) => ratio(won * 100, matches);
export const recordCells = (record: TeamRecord) => [record.matches, record.won, record.lost, record.tied, record.drawn, record.noResult, shareWon(record)];

/** Badge and name, for tables. */
export const TeamName = ({ team, isWomens }: { team: string; isWomens: boolean }) => (
  <a href={teamLink(team, { women: isWomens })} className="flex items-center gap-2.5 underline decoration-line underline-offset-4 hover:decoration-ink">
    <Crest team={team} className="h-8 w-7" />
    {team}
  </a>
);

export function TeamGrid({ teams, isWomens }: Pick<TeamGroup, 'teams' | 'isWomens'>) {
  return (
    <ul className="grid grid-cols-2 px-2 pb-3 md:grid-cols-3 lg:grid-cols-4">
      {teams.map((team) => (
        <li key={team}>
          <a href={teamLink(team, { women: isWomens })} className="flex h-full min-h-14 items-center gap-2.5 rounded-lg px-2 py-1.5 leading-snug font-semibold -outline-offset-3! hover:bg-page">
            <Crest team={team} className="h-11 w-10" />
            <span className="min-w-0">{team}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
