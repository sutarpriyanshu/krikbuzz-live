import type { SeriesList } from '@leagues/types';
import { queryOf, seriesLink } from '../app/route';
import { Choice, LongList, PageBody, PageHead, Panel, SeriesRow, Waiting } from './parts';
import { useLoad } from './useLoad';

/** Every international series, by team and year. */
export function SeriesPage({ team, year, women }: { team: string | null; year: string | null; women: boolean }) {
  const loaded = useLoad<SeriesList>(`/api/series${queryOf({ team, year, women: women ? '1' : '' })}`);
  const list = loaded.data ?? (loaded.error ? null : loaded.previous);
  if (!list) return <Waiting of="The list of series" loaded={loaded} />;
  const chosen = { team: team ?? '', year: year ?? '', women };
  const listId = `series ${team} ${year} ${women}`;
  const open = (options: Partial<typeof chosen>) => (location.hash = seriesLink({ ...chosen, ...options }));
  return (
    <>
      <PageHead back={{ href: '#/leagues', label: 'World Cricket' }} title="International series">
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
            <LongList key={listId} id={listId} items={list.series.map((series) => <SeriesRow key={`${series.name} ${series.season}`} series={series} />)} />
          )}
        </Panel>
      </PageBody>
    </>
  );
}
