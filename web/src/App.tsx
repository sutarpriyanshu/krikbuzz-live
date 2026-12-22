import { useEffect, useState } from 'react';
import { request, RequestError, session, type User } from './api';
import { AuthForm } from './AuthForm';

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; user: User | null };

export function App() {
  const [state, setState] = useState<State>({ status: 'loading' });

  async function load() {
    if (!session.get()) return setState({ status: 'ready', user: null });
    setState({ status: 'loading' });
    try {
      const { user } = await request<{ user: User }>('/api/auth/me');
      setState({ status: 'ready', user });
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) {
        session.clear();
        setState({ status: 'ready', user: null });
      } else {
        setState({ status: 'error', message: (err as Error).message });
      }
    }
  }

  useEffect(() => void load(), []);

  return (
    <main className="mx-auto min-h-dvh max-w-md px-4 py-8">
      <h1 className="mb-8 text-2xl font-bold">
        Krikbuzz <span className="text-emerald-400">Live</span>
      </h1>
      {state.status === 'loading' && <p role="status">Loading…</p>}
      {state.status === 'error' && (
        <div role="alert" className="space-y-3">
          <p>{state.message}</p>
          <button onClick={load} className="rounded-lg bg-slate-800 px-4 py-2">
            Try again
          </button>
        </div>
      )}
      {state.status === 'ready' && !state.user && <AuthForm onDone={(user) => setState({ status: 'ready', user })} />}
      {state.status === 'ready' && state.user && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">Hello, {state.user.name}</h2>
          <p className="text-slate-300">You're logged in as {state.user.role === 'admin' ? 'an admin' : 'a fan'}.</p>
          <button
            onClick={() => {
              session.clear();
              setState({ status: 'ready', user: null });
            }}
            className="rounded-lg bg-slate-800 px-4 py-2"
          >
            Log out
          </button>
        </section>
      )}
    </main>
  );
}
