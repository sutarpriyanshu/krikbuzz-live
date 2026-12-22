import { AccountMenu, useAccount } from './components/Account';
import { MatchScreen } from './components/MatchScreen';

export function App() {
  const account = useAccount();
  return (
    <div className="mx-auto max-w-5xl pb-8 md:px-4">
      <header className="flex items-center justify-between gap-4 bg-surface px-4 py-2.5 md:my-4 md:rounded-xl">
        <h1 className="shrink-0 font-score text-2xl font-semibold">Krikbuzz Live</h1>
        <AccountMenu {...account} />
      </header>
      <main>
        <MatchScreen matchId="demo" account={account} />
      </main>
    </div>
  );
}
