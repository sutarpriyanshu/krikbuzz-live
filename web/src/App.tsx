import { readRoute, useHash, useScrollMemory } from './app/route';
import { AccountMenu, useAccount } from './components/Account';
import { BallMark } from './components/Hero';
import { MatchScreen } from './components/MatchScreen';
import { Leagues } from './leagues/Leagues';

export function App() {
  const account = useAccount();
  const hash = useHash();
  const route = readRoute(hash);
  useScrollMemory(hash);
  const isLive = route.page === 'live';
  return (
    <>
      <header className="on-team bg-team text-ink">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 px-4 pt-3 md:gap-x-6 md:flex-nowrap md:px-8 md:pb-3">
          <h1 className="flex shrink-0 items-center gap-2 font-display text-2xl uppercase md:text-3xl">
            <BallMark />
            Krikbuzz Live
          </h1>
          <nav aria-label="Main" className="order-last flex w-full gap-6 md:order-none md:w-auto md:flex-1">
            <NavLink href="#/" isHere={isLive}>
              Live match
            </NavLink>
            <NavLink href="#/leagues" isHere={!isLive}>
              All cricket
            </NavLink>
          </nav>
          <AccountMenu {...account} />
        </div>
      </header>
      <main>
        {isLive ? <MatchScreen matchId="demo" account={account} /> : <Leagues route={route} />}
      </main>
    </>
  );
}

function NavLink({ href, isHere, children }: { href: string; isHere: boolean; children: string }) {
  return (
    <a
      href={href}
      aria-current={isHere ? 'page' : undefined}
      className="flex min-h-11 items-center border-b-4 border-transparent font-score text-xl font-semibold aria-[current]:border-ink"
    >
      {children}
    </a>
  );
}
