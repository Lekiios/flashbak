/**
 * Mechanical camera noises, synthesized: no audio file to download on 4G.
 * The AudioContext starts on the first tap, as browsers require.
 */
export class CameraSounds {
  protected context?: AudioContext;

  protected audio(): AudioContext | undefined {
    if (typeof AudioContext === "undefined") return undefined;
    this.context ??= new AudioContext();
    if (this.context.state === "suspended") void this.context.resume();
    return this.context;
  }

  /** A short burst of filtered noise: one mechanical click. */
  protected click(at: number, length: number, frequency: number, gain: number) {
    const audio = this.audio();
    if (!audio) return;
    const samples = Math.ceil(audio.sampleRate * length);
    const buffer = audio.createBuffer(1, samples, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < samples; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / samples) ** 3;
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = 1.2;
    const volume = audio.createGain();
    volume.gain.value = gain;
    source.connect(filter).connect(volume).connect(audio.destination);
    source.start(audio.currentTime + at);
  }

  /** Shutter open, shutter closed. */
  shutter() {
    this.click(0, 0.05, 2_400, 1.6);
    this.click(0.07, 0.07, 1_400, 1.2);
  }

  /** One notch of the winding wheel. */
  tick() {
    this.click(0, 0.012, 4_500, 0.5);
  }

  /** The wheel stops: the next shot is armed. */
  armed() {
    this.click(0, 0.03, 1_800, 1);
    this.click(0.05, 0.04, 900, 1.2);
  }
}

/** Haptics: Android only, ignored elsewhere (D-004). */
export const buzz = (pattern: number | number[]) => {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    navigator.vibrate(pattern);
  }
};
