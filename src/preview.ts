import { type Samples, sampleRate } from './audio.ts';

/** Plays one clip at a time, exactly the samples that would be sent. */
export class Preview {
  #context: AudioContext | undefined;
  #source: AudioBufferSourceNode | undefined;
  #startedAt = 0;

  play(samples: Samples, offset: number, onEnded: () => void) {
    this.stop();
    this.#context ??= new AudioContext({ sampleRate });
    const buffer = this.#context.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples, 0);
    const source = this.#context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.#context.destination);
    source.onended = onEnded;
    source.start(0, offset);
    this.#source = source;
    this.#startedAt = this.#context.currentTime - offset;
  }

  /** Seconds into the clip. */
  get time() {
    return this.#context ? this.#context.currentTime - this.#startedAt : 0;
  }

  stop() {
    if (!this.#source) return;
    this.#source.onended = null;
    this.#source.stop();
    this.#source = undefined;
  }

  dispose() {
    this.stop();
    void this.#context?.close();
    this.#context = undefined;
  }
}
