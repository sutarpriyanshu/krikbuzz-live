import type { NewsItem, NewsOverview } from '@news/types';
import { newsLink } from '../app/route';
import { LongList, PageBody, PageHead, Panel, Waiting } from '../leagues/parts';
import { useLoad } from '../leagues/useLoad';
import { agoOf } from './ago';

const REFRESH_MS = 5 * 60_000;
const TOP = 4;

const useNews = () => useLoad<NewsOverview>('/api/news', REFRESH_MS);

export function NewsPage() {
  const loaded = useNews();
  if (!loaded.data) return <Waiting of="The news" loaded={loaded} />;
  const { items, updatedAt } = loaded.data;
  return (
    <>
      <PageHead title="Cricket news">
        <p className="mt-2">The latest headlines from around the world. Each one opens at the paper that wrote it.</p>
        {updatedAt && <p className="mt-1 text-sm">Updated {agoOf(updatedAt)}</p>}
      </PageHead>
      <PageBody
        note={
          <>
            Headlines are found by{' '}
            <a href="https://www.gdeltproject.org" target="_blank" rel="noreferrer" className="underline underline-offset-4">
              The GDELT Project
            </a>
            , and new ones come about every 15 minutes. The articles belong to their papers, and some ask for a subscription.
          </>
        }
      >
        {items.length > 0 ? (
          <Panel title="Latest">
            <LongList id="news" items={items.map((item) => <Headline key={item.url} item={item} />)} />
          </Panel>
        ) : (
          <div className="card px-4 py-12 text-center">
            <h3 className="title">No headlines yet</h3>
            <p className="mt-1 text-muted">New ones are looked for every 15 minutes.</p>
          </div>
        )}
      </PageBody>
    </>
  );
}

/** A few headlines for the page with the scores. Nothing is shown until there are some. */
export function TopNews() {
  const { data } = useNews();
  if (!data?.items.length) return null;
  return (
    <Panel title="Latest news">
      <ul className="grid grid-cols-1 divide-y divide-line md:grid-cols-2 md:divide-y-0">
        {data.items.slice(0, TOP).map((item) => (
          <Headline key={item.url} item={item} />
        ))}
      </ul>
      <div className="p-4">
        <a href={newsLink} className="button-quiet w-full">
          All cricket news
        </a>
      </div>
    </Panel>
  );
}

function Headline({ item: { url, title, source, at } }: { item: NewsItem }) {
  return (
    <li>
      <a href={url} target="_blank" rel="noreferrer" className="block h-full px-4 py-3 -outline-offset-3! hover:bg-raised">
        <span className="block text-lg leading-snug font-semibold text-pretty wrap-anywhere">{title}</span>
        <span className="mt-1 block text-sm text-muted">
          {source}, {agoOf(at)}
        </span>
        <span className="sr-only"> (opens another site)</span>
      </a>
    </li>
  );
}
