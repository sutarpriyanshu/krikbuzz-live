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
      <header className="bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 px-4 py-2.5 md:flex-nowrap md:gap-x-8 md:px-8 md:py-3">
          <h1 className="flex shrink-0 items-center gap-2.5 font-display text-xl md:text-2xl">
            <Logo />
            Krikbuzz Live
          </h1>
          <nav aria-label="Main" className="order-last flex w-full pt-2 md:order-none md:w-auto md:flex-1 md:pt-0">
            {SECTIONS.map(({ name, href, pages }) => (
              <a
                key={name}
                href={href}
                aria-current={pages.includes(route.page) ? 'page' : undefined}
                className="slant flex min-h-10 flex-auto items-center justify-center px-2 font-bold whitespace-nowrap text-muted hover:text-ink aria-[current]:text-on-accent aria-[current]:[--slant:var(--color-accent)] md:min-h-11 md:flex-none md:px-6 md:text-lg"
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
