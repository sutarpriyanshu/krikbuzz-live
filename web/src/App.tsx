import { AccountMenu, useAccount } from './components/Account';
import { MatchScreen } from './components/MatchScreen';
import { RealMatches } from './components/RealMatches';

export function App() {
  const account = useAccount();
  return (
    <>
      <header className="on-team bg-team text-ink">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 md:px-8">
          <h1 className="shrink-0 font-display text-2xl uppercase md:text-3xl">Krikbuzz Live</h1>
          <AccountMenu {...account} />
        </div>
      </header>
      <main>
        <RealMatches />
        <MatchScreen matchId="demo" account={account} />
      </main>
    </>
  );
}
