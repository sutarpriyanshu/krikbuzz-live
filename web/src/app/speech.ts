/** The part of the browsers' speech recognition that we use. Not in the standard DOM types. */
interface Recognition extends EventTarget {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

function recognitionClass(): (new () => Recognition) | undefined {
  const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as Record<string, new () => Recognition>;
  return SpeechRecognition ?? webkitSpeechRecognition;
}

export const canListen = () => recognitionClass() !== undefined;

const PROBLEMS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it for this site, or type your question.',
  'service-not-allowed': "Voice isn't available in this browser. Type your question instead.",
  'audio-capture': 'No microphone was found. Type your question instead.',
  network: 'Your browser needs a connection to understand speech. Try again, or type your question.',
};
const HEARD_NOTHING = "I didn't hear a question. Tap the microphone and try again.";

/** Listens for one question. `onText` gets the words so far. Returns a way to cancel. */
export function listen(on: { text: (text: string) => void; done: (question: string) => void; problem: (message: string) => void }) {
  const recognition = new (recognitionClass()!)();
  // Indian English also understands cricket names and mixed Hindi best, unless the phone is in Hindi.
  recognition.lang = navigator.language.startsWith('hi') ? 'hi-IN' : 'en-IN';
  recognition.interimResults = true;
  let question = '';
  let problem = '';
  recognition.onresult = ({ results }) => {
    const parts = Array.from(results);
    on.text(parts.map((part) => part[0]!.transcript).join('').trim());
    question = parts.filter((part) => part.isFinal).map((part) => part[0]!.transcript).join('').trim();
  };
  recognition.onerror = ({ error }) => (problem = PROBLEMS[error] ?? HEARD_NOTHING);
  recognition.onend = () => (question.length >= 2 ? on.done(question) : on.problem(problem || HEARD_NOTHING));
  recognition.start();
  return () => {
    recognition.onend = null;
    recognition.onresult = null;
    recognition.abort();
  };
}

/** Scores are read the way a commentator says them: "41/2" is "41 for 2". */
export const spoken = (text: string) => text.replace(/\b(\d+)\/(\d+)\b/g, '$1 for $2');

/** Reads an answer aloud. An iPhone allows this only if `prepareToSpeak` ran during a tap. */
export function speak(text: string, onEnd: () => void) {
  if (!('speechSynthesis' in window)) return onEnd();
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(spoken(text));
  utterance.lang = /[\u0900-\u097f]/.test(text) ? 'hi-IN' : 'en-IN';
  utterance.onend = onEnd;
  utterance.onerror = onEnd;
  speechSynthesis.speak(utterance);
}
export function prepareToSpeak() {
  if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
}
export function stopSpeaking() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
