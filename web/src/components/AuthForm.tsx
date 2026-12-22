import { useId, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { request, session, type User } from '../api';

function Field({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-muted">
        {label}
      </label>
      <input
        id={id}
        required
        className="w-full rounded-lg border border-line bg-page px-3 py-2.5 text-base"
        {...input}
      />
    </div>
  );
}

export function AuthForm({ onDone }: { onDone: (user: User) => void }) {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isSignup = mode === 'signup';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const { token, user } = await request<{ token: string; user: User }>(`/api/auth/${mode}`, fields);
      session.set(token);
      onDone(user);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <h2 className="text-xl font-semibold">{isSignup ? 'Create your account' : 'Log in'}</h2>
      {isSignup && <Field label="Name" name="name" autoComplete="name" maxLength={60} />}
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field
        label="Password"
        name="password"
        type="password"
        minLength={isSignup ? 6 : undefined}
        autoComplete={isSignup ? 'new-password' : 'current-password'}
      />
      <p role="alert" className="text-sm text-leather empty:hidden">
        {error}
      </p>
      <button
        disabled={busy}
        className="w-full rounded-lg bg-board py-3 font-semibold text-board-ink disabled:opacity-60"
      >
        {busy ? 'Please wait…' : isSignup ? 'Sign up' : 'Log in'}
      </button>
      <button
        type="button"
        onClick={() => {
          setMode(isSignup ? 'login' : 'signup');
          setError('');
        }}
        className="w-full py-2 text-sm underline underline-offset-4"
      >
        {isSignup ? 'I already have an account' : 'Create a new account'}
      </button>
    </form>
  );
}
