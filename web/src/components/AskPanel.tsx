import { useState, type FormEvent } from 'react';
import { request } from '../api';

interface Answer {
  answer: string;
  answered: boolean;
  /** The stored facts behind the answer. */
  basedOn: string[];
  /** The score at that moment, because the match goes on. */
  asOf: string;
}

export interface Exchange {
  id: number;
  question: string;
  reply: Answer | null;
  error: string;
}

const SUGGESTIONS = ['Who is the top scorer?', 'Which over went for the most runs?', 'Who has bowled best?', 'What happened in the last match?'];

/** The questions and answers of this visit. Kept above the tabs, so switching tabs doesn't lose them. */
export function useAsk(matchId: string) {
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const isBusy = exchanges.some(({ reply, error }) => !reply && !error);

  async function ask(question: string) {
    const id = Date.now();
    const update = (change: Partial<Exchange>) =>
      setExchanges((known) => known.map((exchange) => (exchange.id === id ? { ...exchange, ...change } : exchange)));
    setExchanges((known) => [{ id, question, reply: null, error: '' }, ...known]);
    try {
      update({ reply: await request<Answer>(`/api/matches/${matchId}/ask`, { question }) });
    } catch (err) {
      update({ error: (err as Error).message });
    }
  }
  return { exchanges, ask, isBusy };
}

export function AskPanel({ exchanges, ask, isBusy }: ReturnType<typeof useAsk>) {
  const [question, setQuestion] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isBusy || question.trim().length < 2) return;
    void ask(question.trim());
    setQuestion('');
  }

  return (
    <div>
      <form onSubmit={submit} className="flex gap-2 p-4">
        <input
          aria-label="Your question about the match"
          placeholder="Ask about this match"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={300}
          autoComplete="off"
          enterKeyHint="send"
          className="min-w-0 flex-1 rounded-lg border border-line bg-page px-3 py-2.5 text-base placeholder:text-muted"
        />
        <button
          aria-disabled={isBusy || question.trim().length < 2}
          className="shrink-0 rounded-lg bg-board px-4 font-semibold text-board-ink aria-disabled:opacity-60"
        >
          Ask
        </button>
      </form>

      {exchanges.length === 0 && (
        <div className="px-4 pb-4">
          <p className="text-sm text-muted">The AI answers from the balls stored for this match. If they don't hold the answer, it says so.</p>
          <ul className="mt-3 space-y-2">
            {SUGGESTIONS.map((suggestion) => (
              <li key={suggestion}>
                <button onClick={() => void ask(suggestion)} className="w-full rounded-lg border border-line px-3 py-2.5 text-left text-sm font-medium">
                  {suggestion}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div role="log" aria-label="Answers, newest first">
        <ol className="divide-y divide-line">
          {exchanges.map((exchange) => (
            <li key={exchange.id} className="px-4 py-3">
              <Reply {...exchange} />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function Reply({ question, reply, error }: Exchange) {
  return (
    <>
      <p className="text-sm font-medium text-muted">{question}</p>
      {error ? (
        <p className="mt-1 text-leather">{error}</p>
      ) : !reply ? (
        <p className="mt-1 text-muted">Checking the match data…</p>
      ) : (
        <>
          <p className="mt-1 wrap-anywhere">{reply.answer}</p>
          {reply.basedOn.length > 0 && (
            <details className="mt-1 text-sm text-muted">
              <summary className="w-fit cursor-pointer py-1 underline underline-offset-4">Match data behind this, at {reply.asOf}</summary>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {reply.basedOn.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
