import { afterEach, expect, it, vi } from 'vitest';
import { listen, spoken } from '../src/app/speech';

afterEach(() => vi.unstubAllGlobals());

/** Hears whatever the test says. */
class FakeRecognition {
  static last: FakeRecognition;
  onresult!: (event: { results: unknown }) => void;
  onerror!: (event: { error: string }) => void;
  onend!: (() => void) | null;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {}
  abort() {
    this.onend?.();
  }
  hear(transcript: string, isFinal: boolean) {
    this.onresult({ results: [Object.assign([{ transcript }], { isFinal })] });
  }
}

function start() {
  vi.stubGlobal('window', { webkitSpeechRecognition: FakeRecognition });
  vi.stubGlobal('navigator', { language: 'en-IN' });
  const on = { text: vi.fn(), done: vi.fn(), problem: vi.fn() };
  return { on, cancel: listen(on), voice: FakeRecognition.last };
}

it('shows the words as they come, and asks once the fan stops talking', () => {
  const { on, voice } = start();
  voice.hear('who is', false);
  expect(on.text).toHaveBeenLastCalledWith('who is');
  expect(on.done).not.toHaveBeenCalled();
  voice.hear('who is batting', true);
  voice.onend!();
  expect(on.done).toHaveBeenCalledWith('who is batting');
});

it('explains a blocked microphone and silence', () => {
  const blocked = start();
  blocked.voice.onerror({ error: 'not-allowed' });
  blocked.voice.onend!();
  expect(blocked.on.problem).toHaveBeenCalledWith(expect.stringContaining('microphone is blocked'));
  const silent = start();
  silent.voice.onend!();
  expect(silent.on.problem).toHaveBeenCalledWith(expect.stringContaining("didn't hear"));
});

it('asks nothing after it is cancelled', () => {
  const { on, cancel, voice } = start();
  voice.hear('who is batting', true);
  cancel();
  expect(on.done).not.toHaveBeenCalled();
  expect(on.problem).not.toHaveBeenCalled();
});

it('reads scores the way a commentator does', () => {
  expect(spoken('Desert Dynamos are 41/2 after 5.3 overs.')).toBe('Desert Dynamos are 41 for 2 after 5.3 overs.');
});
