import type { TeamGroup } from '@leagues/types';
import type { ReactNode } from 'react';
import { teamsLink } from '../app/route';
import { Choice, PageBody, PageHead, Waiting } from './parts';
import { TeamGrid } from './TeamParts';
import { useLoad } from './useLoad';

const OPEN = 2;

/** Every national team, and the teams of every league. */
export function TeamsPage({ women }: { women: boolean }) {
  const loaded = useLoad<{ groups: TeamGroup[] }>('/api/teams');
  if (!loaded.data) return <Waiting of="The list of teams" loaded={loaded} />;
  return (
    <>
      <PageHead back={{ href: '#/leagues', label: 'World Cricket' }} title="Teams">
        <div className="mt-4 flex">
          <Choice label="Cricket" value={women ? 'Women' : 'Men'} options={['Men', 'Women']} onChoose={(value) => (location.hash = teamsLink({ women: value === 'Women' }))} />
        </div>
      </PageHead>
      <PageBody>
        {loaded.data.groups
          .filter(({ isWomens }) => isWomens === women)
          .map(({ name, teams, others }, i) => (
            <Group key={`${name} ${women}`} title={name} isOpen={i < OPEN}>
              <TeamGrid teams={teams} isWomens={women} />
              {others.length > 0 && (
                <details className="border-t border-line">
                  <summary className="cursor-pointer px-4 py-3 font-semibold -outline-offset-3!">{others.length} more national teams</summary>
                  <TeamGrid teams={others} isWomens={women} />
                </details>
              )}
            </Group>
          ))}
      </PageBody>
    </>
  );
}

/** A league that opens with a tap, so the list of leagues fits a phone. */
const Group = ({ title, isOpen, children }: { title: string; isOpen: boolean; children: ReactNode }) => (
  <details open={isOpen} className="group/league card">
    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 -outline-offset-3! [&::-webkit-details-marker]:hidden">
      <h3 className="title">{title}</h3>
      <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-muted group-open/league:rotate-180" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9l6 6l6-6" />
      </svg>
    </summary>
    {children}
  </details>
);
