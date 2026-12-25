import { useEffect, useRef, useState } from 'react';
import { spoken, stopSpeaking } from '../app/speech';
import type { LiveData } from '../feed/types';
import { callOf, type Call } from './commentary';

export const canSpeak = 'speechSynthesis' in window;

/** Calls every ball as it is seen, as a caption and with a voice. */
export function useCommentary(data: LiveData, isOn: boolean, hasVoice: boolean): Call | null {
  const [call, setCall] = useState<Call | null>(null);
  const last = useRef<number | null>(null);

  useEffect(() => {
    if (!isOn) {
      last.current = null;
      return setCall(null);
    }
    const ball = data.balls.at(-1);
    if (!ball || last.current === ball.seq) return;
    // What was on before the fan came isn't told again.
    const isFirst = last.current === null;
    last.current = ball.seq;
    if (isFirst) return;
    const next = callOf(ball, data);
    setCall(next);
    if (hasVoice && document.visibilityState === 'visible') say(next);
  }, [data, isOn, hasVoice]);

  useEffect(() => {
    if (!isOn || !hasVoice) return;
    const quiet = () => document.visibilityState === 'hidden' && stopSpeaking();
    document.addEventListener('visibilitychange', quiet);
    return () => {
      document.removeEventListener('visibilitychange', quiet);
      stopSpeaking();
    };
  }, [isOn, hasVoice]);

  return call;
}

/** An Indian voice if the device has one, or else a British one. Devices write `en-IN` or `en_IN`. */
function voiceFor(): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices();
  const of = (lang: string) => voices.filter((voice) => voice.lang.replace('_', '-') === lang);
  const usable = [...of('en-IN'), ...of('en-GB')];
  return usable.find(({ name }) => /natural|google|enhanced/i.test(name)) ?? usable[0] ?? null;
}

function say({ text, isBig }: Call) {
  if (!canSpeak) return;
  const isTalking = speechSynthesis.speaking || speechSynthesis.pending;
  // The voice never falls behind the picture: a quiet ball is skipped, and a big one cuts in.
  if (isTalking && !isBig) return;
  const utterance = new SpeechSynthesisUtterance(spoken(text));
  utterance.lang = 'en-IN';
  utterance.voice = voiceFor();
  utterance.rate = isBig ? 1.22 : 1.12;
  utterance.pitch = isBig ? 1.25 : 1;
  if (!isTalking) return speechSynthesis.speak(utterance);
  speechSynthesis.cancel();
  // Chrome on Android drops a sentence that follows a cancel at once.
  setTimeout(() => speechSynthesis.speak(utterance), 60);
}
