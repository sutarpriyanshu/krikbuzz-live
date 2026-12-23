import type { SeriesList } from '@leagues/types';
import { queryOf, seriesLink } from '../app/route';
import { usePageColours } from '../app/teams';
import { Choice, PageBody, PageHead, Panel, SeriesRow, Waiting } from './parts';
import { useLoad } from './useLoad';

/** Every international series, by team and year. */
export function SeriesPage({ team, year, women }: { team: string | null; year: string | null; women: boolean }) {
  usePageColours();
  const loaded = useLoad<SeriesList>(`/api/series${queryOf({ team, year, women: women ? '1' : '' })}`);
  const list = loaded.data ?? (loaded.error ? null : loaded.previous);
  if (!list) return <Waiting of="The list of series" loaded={loaded} />;
  const chosen = { team: team ?? '', year: year ?? '', women };
  const open = (options: Partial<typeof chosen>) => (location.hash = seriesLink({ ...chosen, ...options }));
  return (
    <>
      <PageHead back={{ href: '#/leagues', label: 'All cricket' }} title="International series">
        <div className="mt-4 flex flex-wrap gap-3">
          <Choice label="Cricket" value={women ? 'Women' : 'Men'} options={['Men', 'Women']} onChoose={(value) => open({ women: value === 'Women' })} />
          <Choice label="Year" value={chosen.year} options={list.years} all={['', 'Latest']} onChoose={(value) => open({ year: value })} />
          <Choice label="Team" value={chosen.team} options={list.teams} all={['', 'Main teams']} onChoose={(value) => open({ team: value })} />
        </div>
      </PageHead>
      <PageBody>
        <Panel title={chosen.team ? `Series with ${chosen.team}` : 'Series'}>
          {list.series.length === 0 ? (
            <p className="px-4 py-10 text-center text-muted">No series found. Try another year or team.</p>
          ) : (
            <ul className="grid divide-y divide-line md:grid-cols-2 md:divide-y-0 lg:grid-cols-3">
              {list.series.map((series) => (
                <SeriesRow key={`${series.name} ${series.season}`} series={series} />
              ))}
            </ul>
          )}
        </Panel>
      </PageBody>
    </>
  );
}
