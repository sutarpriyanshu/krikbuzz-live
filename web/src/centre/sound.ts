export type Sound = 'bat' | 'stumps' | 'cheer' | 'roar';

/** The noise of the ground, made on the spot so that there is nothing to download. */
export class CrowdSound {
  private context = new AudioContext();
  private noise: AudioBuffer;
  private crowd: GainNode;

  constructor() {
    const { context } = this;
    this.noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.crowd = context.createGain();
    this.crowd.gain.value = 0.05;
    // Two bands of noise, about where many voices together are.
    for (const [frequency, level] of [[420, 1], [1100, 0.45]] as const) {
      const source = context.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const band = new BiquadFilterNode(context, { type: 'bandpass', frequency, Q: 0.7 });
      source.connect(band).connect(new GainNode(context, { gain: level })).connect(this.crowd);
      source.start(0, frequency / 1000);
    }
    this.crowd.connect(context.destination);
    void context.resume();
  }

  play(sound: Sound) {
    const { currentTime: now } = this.context;
    if (sound === 'bat') return this.knock(1500, 0.05, 0.7);
    if (sound === 'stumps') {
      this.knock(2600, 0.04, 0.6);
      return this.knock(1900, 0.09, 0.4, 0.05);
    }
    const { gain } = this.crowd;
    const seconds = sound === 'roar' ? 4 : 2.6;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(sound === 'roar' ? 0.42 : 0.24, now, 0.12);
    gain.setTargetAtTime(0.05, now + seconds * 0.35, seconds * 0.3);
  }

  /** A short tap, such as bat on ball. */
  private knock(frequency: number, seconds: number, level: number, delay = 0) {
    const { context } = this;
    const at = context.currentTime + delay;
    const source = new AudioBufferSourceNode(context, { buffer: this.noise });
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    source.connect(new BiquadFilterNode(context, { type: 'bandpass', frequency, Q: 2.5 })).connect(gain).connect(context.destination);
    source.start(at, 0, seconds);
  }

  close() {
    void this.context.close();
  }
}
