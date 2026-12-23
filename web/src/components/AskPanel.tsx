import { useEffect, useRef, useState, type FormEvent } from 'react';
import { request } from '../api';
import { canListen, listen, prepareToSpeak, speak, stopSpeaking } from '../app/speech';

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

  /** Resolves to the answer, or null if there was a problem. */
  async function ask(question: string): Promise<string | null> {
    const id = Date.now();
    const update = (change: Partial<Exchange>) =>
      setExchanges((known) => known.map((exchange) => (exchange.id === id ? { ...exchange, ...change } : exchange)));
    setExchanges((known) => [{ id, question, reply: null, error: '' }, ...known]);
    try {
      const reply = await request<Answer>(`/api/matches/${matchId}/ask`, { question });
      update({ reply });
      return reply.answer;
    } catch (err) {
      update({ error: (err as Error).message });
      return null;
    }
  }
  return { exchanges, ask, isBusy };
}

export function AskPanel({ exchanges, ask, isBusy }: ReturnType<typeof useAsk>) {
  const [question, setQuestion] = useState('');
  const voice = useVoice(ask, setQuestion);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isBusy || question.trim().length < 2) return;
    voice.stop();
    void ask(question.trim());
    setQuestion('');
  }

  return (
    <div>
      <form onSubmit={submit} className="flex gap-2 p-4">
        <input
          aria-label="Your question about the match"
          placeholder={voice.status === 'listening' ? 'Listening…' : 'Ask about this match'}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={300}
          autoComplete="off"
          enterKeyHint="send"
          className="field flex-1"
        />
        {canListen() && (
          <button
            type="button"
            aria-label={{ idle: 'Ask by voice', listening: 'Stop listening', speaking: 'Stop speaking' }[voice.status]}
            aria-disabled={isBusy}
            onClick={() => (voice.status !== 'idle' ? voice.stop() : isBusy || voice.start())}
            className={`min-w-12 shrink-0 rounded-lg border-2 px-3 ${voice.status === 'idle' ? 'border-line' : 'border-danger text-danger'}`}
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {voice.status === 'idle' ? (
                <>
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </>
              ) : (
                <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
              )}
            </svg>
          </button>
        )}
        <button
          aria-disabled={isBusy || question.trim().length < 2}
          className="button shrink-0"
        >
          Ask
        </button>
      </form>
      <p role="status" className={voice.problem ? 'px-4 pb-3 text-sm text-danger' : 'sr-only'}>
        {voice.problem || (voice.status === 'listening' ? 'Listening' : '')}
      </p>

      {exchanges.length === 0 && (
        <div className="px-4 pb-4">
          <p className="text-sm text-muted">The AI answers from the balls stored for this match. If they don't hold the answer, it says so.{canListen() && ' Tap the microphone to ask out loud and hear the answer.'}</p>
          <ul className="mt-3 grid gap-2 lg:grid-cols-2">
            {SUGGESTIONS.map((suggestion) => (
              <li key={suggestion}>
                <button onClick={() => void ask(suggestion)} className="min-h-12 w-full rounded-lg bg-page px-4 text-left font-semibold hover:bg-ink hover:text-page">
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

/** Hears a question, asks it, and reads the answer aloud. */
function useVoice(ask: (question: string) => Promise<string | null>, showWords: (text: string) => void) {
  const [status, setStatus] = useState<'idle' | 'listening' | 'speaking'>('idle');
  const [problem, setProblem] = useState('');
  const cancel = useRef(() => {});
  useEffect(() => () => cancel.current(), []);

  function start() {
    let isCancelled = false;
    setProblem('');
    setStatus('listening');
    stopSpeaking();
    prepareToSpeak();
    const stopListening = listen({
      text: showWords,
      problem(message) {
        setProblem(message);
        setStatus('idle');
      },
      async done(question) {
        showWords('');
        setStatus('idle');
        const answer = await ask(question);
        if (!answer || isCancelled) return;
        setStatus('speaking');
        speak(answer, () => isCancelled || setStatus('idle'));
      },
    });
    cancel.current = () => {
      isCancelled = true;
      stopListening();
      stopSpeaking();
    };
  }
  function stop() {
    cancel.current();
    setStatus('idle');
  }
  return { status, problem, start, stop };
}

function Reply({ question, reply, error }: Exchange) {
  return (
    <>
      <p className="text-lg font-semibold">{question}</p>
      {error ? (
        <p className="mt-1 text-danger">{error}</p>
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
