import { readRoute, superLeagueLink, useHash, useScrollMemory, type Route } from './app/route';
import { CentrePage } from './centre/CentrePage';
import { AccountMenu, useAccount } from './components/Account';
import { Logo } from './components/Logo';
import { MatchScreen } from './components/MatchScreen';
import { Leagues } from './leagues/Leagues';
import { SuperLeaguePage } from './superLeague/SuperLeaguePage';

const SECTIONS: { name: string; extra?: string; href: string; pages: Route['page'][] }[] = [
  { name: 'Live', href: '#/', pages: ['live'] },
  { name: 'League', extra: 'Super ', href: superLeagueLink, pages: ['super'] },
  { name: 'All cricket', href: '#/leagues', pages: ['leagues', 'league', 'series', 'real', 'match', 'player'] },
  { name: 'Teams', href: '#/teams', pages: ['teams', 'team'] },
  { name: 'Rankings', href: '#/rankings', pages: ['rankings'] },
];

export function App() {
  const account = useAccount();
  const hash = useHash();
  const route = readRoute(hash);
  useScrollMemory(hash);
  if (route.page === 'centre') return <CentrePage key={route.id} matchId={route.id} account={account} />;
  return (
    <>
      <header className="bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 px-4 py-2.5 md:flex-nowrap md:gap-x-8 md:px-8 md:py-3">
          <h1 className="flex shrink-0 items-center gap-2.5 font-display text-xl md:text-2xl">
            <Logo />
            Krikbuzz Live
          </h1>
          <nav aria-label="Main" className="order-last flex w-full pt-2 md:order-none md:w-auto md:flex-1 md:pt-0">
            {SECTIONS.map(({ name, extra, href, pages }) => (
              <a
                key={name}
                href={href}
                aria-current={pages.includes(route.page) ? 'page' : undefined}
                className="slant flex min-h-10 flex-auto items-center justify-center px-1.5 font-bold whitespace-nowrap text-muted hover:text-ink aria-[current]:text-on-accent aria-[current]:[--slant:var(--color-accent)] md:min-h-11 md:flex-none md:px-4 md:text-lg lg:px-6"
              >
                {/* A phone has no room for the full name. */}
                {extra && <span className="whitespace-pre max-md:sr-only">{extra}</span>}
                {name}
              </a>
            ))}
          </nav>
          <AccountMenu {...account} />
        </div>
      </header>
      <main>{route.page === 'live' ? <MatchScreen key={route.id} matchId={route.id} account={account} /> : route.page === 'super' ? <SuperLeaguePage /> : <Leagues route={route} />}</main>
    </>
  );
}
