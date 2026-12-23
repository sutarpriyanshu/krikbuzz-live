import { readRoute, useHash, useScrollMemory, type Route } from './app/route';
import { AccountMenu, useAccount } from './components/Account';
import { Logo } from './components/Logo';
import { MatchScreen } from './components/MatchScreen';
import { Leagues } from './leagues/Leagues';

const SECTIONS: { name: string; href: string; pages: Route['page'][] }[] = [
  { name: 'Live match', href: '#/', pages: ['live'] },
  { name: 'All cricket', href: '#/leagues', pages: ['leagues', 'league', 'series', 'match', 'player'] },
  { name: 'Teams', href: '#/teams', pages: ['teams', 'team'] },
  { name: 'Rankings', href: '#/rankings', pages: ['rankings'] },
];

export function App() {
  const account = useAccount();
  const hash = useHash();
  const route = readRoute(hash);
  useScrollMemory(hash);
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 px-4 pt-3 md:flex-nowrap md:gap-x-8 md:px-8 md:pt-0">
          <h1 className="flex shrink-0 items-center gap-2.5 font-display text-lg md:text-xl">
            <Logo />
            Krikbuzz Live
          </h1>
          <nav aria-label="Main" className="order-last flex w-full justify-between gap-3 pt-1 md:order-none md:w-auto md:flex-1 md:justify-start md:gap-7 md:pt-0">
            {SECTIONS.map(({ name, href, pages }) => (
              <a
                key={name}
                href={href}
                aria-current={pages.includes(route.page) ? 'page' : undefined}
                className="flex min-h-11 items-center border-b-3 border-transparent text-[0.9375rem] font-semibold whitespace-nowrap text-muted hover:text-ink aria-[current]:border-accent aria-[current]:text-ink md:min-h-16"
              >
                {name}
              </a>
            ))}
          </nav>
          <AccountMenu {...account} />
        </div>
      </header>
      <main>{route.page === 'live' ? <MatchScreen matchId="demo" account={account} /> : <Leagues route={route} />}</main>
    </>
  );
}
