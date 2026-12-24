import { readRoute, superLeagueLink, useHash, useScrollMemory, type Route } from './app/route';
import { CentrePage } from './centre/CentrePage';
import { AccountMenu, useAccount } from './components/Account';
import { Logo } from './components/Logo';
import { MatchScreen } from './components/MatchScreen';
import { ThemeSwitch } from './components/ThemeSwitch';
import { Leagues } from './leagues/Leagues';
import { GroundPage } from './superLeague/GroundPage';
import { SuperLeaguePage } from './superLeague/SuperLeaguePage';

const SECTIONS: { name: string; long?: string; href: string; icon: string; pages: Route['page'][] }[] = [
  { name: 'Live', href: '#/', icon: 'M5 12a7 7 0 0 1 14 0M8.500 12a3.500 3.500 0 0 1 7 0M12 12v8', pages: ['live'] },
  { name: 'League', long: 'Super League', href: superLeagueLink, icon: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 3 5M17 6h3c0 3-1 5-3 5M12 14v4M8 20h8', pages: ['super', 'ground'] },
  { name: 'Cricket', long: 'All cricket', href: '#/leagues', icon: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16M9 5c3 4 3 10 0 14M15 5c-3 4-3 10 0 14', pages: ['leagues', 'league', 'series', 'real', 'match', 'player'] },
  { name: 'Teams', href: '#/teams', icon: 'M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6M3 19c0-4 3-5 6-5s6 1 6 5M16 5a3 3 0 0 1 0 6M18 14c2 .5 3 2 3 5', pages: ['teams', 'team'] },
  { name: 'Rankings', href: '#/rankings', icon: 'M5 20v-7h4v7M10 20V5h4v15M15 20v-10h4v10', pages: ['rankings'] },
];

export function App() {
  const account = useAccount();
  const hash = useHash();
  const route = readRoute(hash);
  useScrollMemory(hash);
  if (route.page === 'centre') return <CentrePage key={route.id} matchId={route.id} account={account} />;
  return (
    <>
      <header>
        <div className="mx-auto flex max-w-7xl items-center gap-2.5 px-4 py-2.5 md:gap-4 md:px-8 md:py-3.5">
          <h1 className="mr-auto flex shrink-0 items-center gap-2.5 font-display text-xl md:text-2xl">
            <Logo />
            Krikbuzz<span className="-ml-1 max-md:sr-only">Live</span>
          </h1>
          {/* At the bottom of a phone, within reach of a thumb. */}
          <nav
            aria-label="Main"
            className="z-30 flex max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:border-t max-md:border-line max-md:bg-surface max-md:px-1.5 max-md:pb-[env(safe-area-inset-bottom)] md:mr-auto md:gap-1 md:rounded-full md:bg-surface md:p-1"
          >
            {SECTIONS.map(({ name, long, href, icon, pages }) => (
              <a
                key={name}
                href={href}
                aria-current={pages.includes(route.page) ? 'page' : undefined}
                className="group text-muted -outline-offset-3! hover:text-ink aria-[current]:text-ink max-md:flex max-md:min-h-16 max-md:flex-1 max-md:flex-col max-md:items-center max-md:justify-center max-md:gap-0.5 max-md:text-xs max-md:font-semibold md:grid md:min-h-10 md:place-items-center md:rounded-full md:px-3 md:font-semibold md:aria-[current]:bg-accent md:aria-[current]:text-on-accent lg:px-5"
              >
                <span className="rounded-full px-3.5 py-1 group-aria-[current]:bg-accent group-aria-[current]:text-on-accent md:hidden">
                  <svg viewBox="0 0 24 24" className="size-5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={icon} />
                  </svg>
                </span>
                <span className="md:hidden">{name}</span>
                <span className="whitespace-nowrap max-md:hidden">{long ?? name}</span>
              </a>
            ))}
          </nav>
          <ThemeSwitch />
          <AccountMenu {...account} />
        </div>
      </header>
      <main className="max-md:pb-20">
        {route.page === 'live' ? <MatchScreen key={route.id} matchId={route.id} account={account} /> : route.page === 'super' ? <SuperLeaguePage /> : route.page === 'ground' ? <GroundPage key={route.id} venue={route.id} /> : <Leagues route={route} />}
      </main>
    </>
  );
}
