import type { TeamGroup } from '@leagues/types';
import { teamsLink } from '../app/route';
import { usePageColours } from '../app/teams';
import { Choice, MoreLink, PageBody, PageHead, Panel, Waiting } from './parts';
import { TeamGrid } from './TeamParts';
import { useLoad } from './useLoad';

/** Every national team, and the teams of every league. */
export function TeamsPage({ women }: { women: boolean }) {
  usePageColours();
  const loaded = useLoad<{ groups: TeamGroup[] }>('/api/teams');
  if (!loaded.data) return <Waiting of="The list of teams" loaded={loaded} />;
  return (
    <>
      <PageHead back={{ href: '#/leagues', label: 'All cricket' }} title="Teams">
        <div className="mt-4 flex">
          <Choice label="Cricket" value={women ? 'Women' : 'Men'} options={['Men', 'Women']} onChoose={(value) => (location.hash = teamsLink({ women: value === 'Women' }))} />
        </div>
      </PageHead>
      <PageBody>
        {loaded.data.groups
          .filter(({ isWomens }) => isWomens === women)
          .map(({ name, teams, others }) => (
            <Panel key={name} title={name}>
              <TeamGrid teams={teams} isWomens={women} />
              {others.length > 0 && (
                <details className="border-t border-line">
                  <summary className="cursor-pointer px-4 py-3 font-semibold -outline-offset-3!">{others.length} more national teams</summary>
                  <TeamGrid teams={others} isWomens={women} />
                </details>
              )}
            </Panel>
          ))}
      </PageBody>
    </>
  );
}

/** The teams most fans look for, for the overview. */
export function MainTeams() {
  const { data } = useLoad<{ groups: TeamGroup[] }>('/api/teams');
  if (!data) return null;
  const shown = data.groups.filter(({ isNational, isWomens, name }) => !isWomens && (isNational || name === 'Indian Premier League'));
  return (
    <Panel id="teams" title="Team stats">
      {shown.map(({ name, teams, isWomens }) => (
        <section key={name} aria-label={name}>
          <h4 className="px-4 pt-2 pb-1 font-score text-lg font-semibold text-muted">{name}</h4>
          <TeamGrid teams={teams} isWomens={isWomens} />
        </section>
      ))}
      <MoreLink href={teamsLink()}>All teams, men and women</MoreLink>
    </Panel>
  );
}
