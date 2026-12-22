import { useEffect, useRef, useState } from 'react';
import { request, RequestError, session, type User } from '../api';
import { AuthForm } from './AuthForm';

/** The logged-in fan, or null for a visitor. Visitors can follow the match but not join in. */
export function useAccount() {
  const [user, setUser] = useState<User | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!session.get()) return;
    request<{ user: User }>('/api/auth/me')
      .then((result) => setUser(result.user))
      .catch((error) => {
        if (error instanceof RequestError && error.status === 401) session.clear();
      });
  }, []);

  function logOut() {
    session.clear();
    setUser(null);
  }

  const askToLogIn = () => dialog.current?.showModal();

  return { user, setUser, logOut, askToLogIn, dialog };
}

export type Account = ReturnType<typeof useAccount>;

export function AccountMenu({ user, setUser, logOut, askToLogIn, dialog }: Account) {
  // A new key each time the dialog closes gives the next visitor an empty form.
  const [formKey, setFormKey] = useState(0);

  if (user) {
    return (
      <div className="flex min-w-0 items-center gap-3 text-sm">
        <span className="truncate">
          {user.name}
          {user.role === 'admin' && <span className="text-muted"> (admin)</span>}
        </span>
        <button onClick={logOut} className="shrink-0 rounded-lg border border-line px-3 py-2 font-medium">
          Log out
        </button>
      </div>
    );
  }
  return (
    <>
      <button onClick={askToLogIn} className="rounded-lg border border-line px-3 py-2 text-sm font-medium">
        Log in or sign up
      </button>
      <dialog
        ref={dialog}
        aria-label="Log in or sign up"
        onClose={() => setFormKey(formKey + 1)}
        className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-xl bg-surface p-5 text-ink backdrop:bg-black/50"
      >
        <AuthForm key={formKey} onDone={setUser} />
        <button onClick={() => dialog.current?.close()} className="mt-1 w-full py-2 text-sm font-medium text-muted">
          Close
        </button>
      </dialog>
    </>
  );
}
