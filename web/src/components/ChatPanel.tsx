import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { request, RequestError } from '../api';
import type { ChatMessage, FeedSnapshot } from '../feed/types';
import type { Account } from './Account';

const MAX_LENGTH = 300;

interface Props {
  matchId: string;
  messages: ChatMessage[];
  addMessages: (messages: ChatMessage[]) => void;
  connection: FeedSnapshot['connection'];
  account: Account;
}

export function ChatPanel({ matchId, messages, addMessages, connection, account }: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const path = `/api/matches/${matchId}/chat`;
  const isLive = connection === 'live';

  const load = useCallback(async () => {
    setError('');
    try {
      addMessages((await request<{ messages: ChatMessage[] }>(path)).messages);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path, addMessages]);

  // Loads again after a reconnect, because chat isn't replayed the way balls are.
  useEffect(() => {
    if (isLive) void load();
  }, [isLive, load]);

  return (
    <div>
      <Composer path={path} addMessages={addMessages} account={account} />
      {messages.length > 0 ? (
        <div role="log" aria-label="Chat, newest first" className="border-t border-line">
          <ol className="divide-y divide-line">
            {messages.toReversed().map((message) => (
              <Message key={message.id} message={message} isMine={message.userId === account.user?.id} />
            ))}
          </ol>
        </div>
      ) : error ? (
        <div role="alert" className="px-4 py-8 text-center">
          <p className="text-muted">{error}</p>
          <button onClick={load} className="mt-3 rounded-lg border border-line px-4 py-2 font-medium">
            Try again
          </button>
        </div>
      ) : (
        <p className="px-4 py-8 text-center text-muted">{loading ? 'Loading the chat…' : 'No messages yet. Say hello.'}</p>
      )}
    </div>
  );
}

function Message({ message: { name, text, sentAt }, isMine }: { message: ChatMessage; isMine: boolean }) {
  return (
    <li className="px-4 py-2.5 text-sm">
      <p className="flex justify-between gap-3 text-muted">
        <span className="truncate font-medium">
          {name}
          {isMine && ' (you)'}
        </span>
        <time dateTime={sentAt} className="shrink-0 tabular-nums">
          {new Date(sentAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </time>
      </p>
      <p className="wrap-anywhere text-base">{text}</p>
    </li>
  );
}

function Composer({ path, addMessages, account }: Pick<Props, 'addMessages' | 'account'> & { path: string }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const { user, logOut, askToLogIn } = account;

  if (!user) {
    return (
      <div className="p-4">
        <button onClick={askToLogIn} className="w-full rounded-lg bg-board py-3 font-semibold text-board-ink">
          Log in to chat
        </button>
      </div>
    );
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending || !text.trim()) return;
    setSending(true);
    setError('');
    try {
      const { message } = await request<{ message: ChatMessage }>(path, { text });
      addMessages([message]);
      setText('');
    } catch (err) {
      // The text stays in the box, so nothing has to be typed again.
      setError((err as Error).message);
      if (err instanceof RequestError && err.status === 401) logOut();
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={send} className="p-4">
      <div className="flex gap-2">
        <input
          aria-label="Your message"
          placeholder="Say something about the match"
          value={text}
          onChange={(event) => setText(event.target.value)}
          readOnly={sending}
          maxLength={MAX_LENGTH}
          autoComplete="off"
          enterKeyHint="send"
          className="min-w-0 flex-1 rounded-lg border border-line bg-page px-3 py-2.5 text-base placeholder:text-muted"
        />
        <button
          aria-disabled={sending || !text.trim()}
          className="shrink-0 rounded-lg bg-board px-4 font-semibold text-board-ink aria-disabled:opacity-60"
        >
          Send
        </button>
      </div>
      <p role="alert" className="mt-2 text-sm text-leather empty:hidden">
        {error}
      </p>
    </form>
  );
}
