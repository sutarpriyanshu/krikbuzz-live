import type { Call, Topic } from './commentary';
import lines from './voice/lines.json';

const files = import.meta.glob<string>('./voice/*.mp3', { query: '?url', import: 'default', eager: true });
const BETWEEN_SECONDS = 0.3;
const FADE_SECONDS = 0.07;

/** Two recorded voices. `onLine` gets the words that are being said, and null in between. */
export class Commentators {
  /** False shows the words only. */
  isHeard = true;
  private context: AudioContext | null = null;
  private recordings = new Map<string, Promise<AudioBuffer | null>>();
  private used = new Map<Topic, number>();
  private on: { rank: number; isSecond: boolean } | null = null;
  private source: { node: AudioBufferSourceNode; gain: GainNode } | null = null;
  private timer = 0;
  /** Goes up with every call, so that a recording which arrives late for an older one stays silent. */
  private turn = 0;

  constructor(private onLine: (text: string | null) => void) {}

  /** Starts the sound, which browsers allow only during a tap, and fetches the recordings. */
  open() {
    this.context ??= new AudioContext();
    void this.context.resume();
    for (const path of Object.keys(files)) void this.recording(path);
  }

  call({ topic, after, rank }: Call) {
    if (this.on && !this.on.isSecond && this.on.rank >= rank) return;
    this.hush();
    void this.say(topic, rank, after);
  }

  hush() {
    this.turn += 1;
    clearTimeout(this.timer);
    if (this.source && this.context) {
      const now = this.context.currentTime;
      this.source.gain.gain.setTargetAtTime(0, now, FADE_SECONDS / 3);
      this.source.node.stop(now + FADE_SECONDS);
    }
    this.source = this.on = null;
    this.onLine(null);
  }

  close() {
    this.hush();
    void this.context?.close();
    this.context = null;
    this.recordings.clear();
  }

  private async say(topic: Topic, rank: number, after: Topic | null, isSecond = false) {
    const turn = this.turn;
    this.on = { rank, isSecond };
    const index = this.next(topic);
    const text = lines[topic][index]!;
    const audio = this.isHeard && this.context ? await this.recording(`./voice/${topic}-${index}.mp3`) : null;
    if (turn !== this.turn) return;
    this.onLine(text);
    if (audio && this.context && this.isHeard) {
      const gain = new GainNode(this.context);
      const node = new AudioBufferSourceNode(this.context, { buffer: audio });
      node.connect(gain).connect(this.context.destination);
      node.start();
      this.source = { node, gain };
    }
    const seconds = audio?.duration ?? 1 + text.length / 18;
    this.timer = window.setTimeout(() => {
      this.source = this.on = null;
      this.onLine(null);
      if (after) this.timer = window.setTimeout(() => void this.say(after, rank, null, true), BETWEEN_SECONDS * 1000);
    }, seconds * 1000);
  }

  /** Goes through all lines of a topic before one comes back, from a random start. */
  private next(topic: Topic): number {
    const index = ((this.used.get(topic) ?? Math.floor(Math.random() * 100)) + 1) % lines[topic].length;
    this.used.set(topic, index);
    return index;
  }

  /** Null if it can't be had. The words are still shown then. */
  private recording(path: string): Promise<AudioBuffer | null> {
    let found = this.recordings.get(path);
    if (!found) {
      found = fetch(files[path]!)
        .then((response) => response.arrayBuffer())
        .then((bytes) => this.context!.decodeAudioData(bytes))
        .catch(() => {
          this.recordings.delete(path);
          return null;
        });
      this.recordings.set(path, found);
    }
    return found;
  }
}
