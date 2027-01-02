// From a picked file to the samples that get sent. Everything after decoding is mono at QQ's own voice sample rate.
import type { RendererExtensionContext } from '@acidify/cecilia-plugin-sdk/renderer';

export const sampleRate = 24_000;

export type Samples = Float32Array<ArrayBuffer>;

const megabyte = 1024 * 1024;
const maxFileBytes = 200 * megabyte;
/** Decoding holds the whole file in memory as floats, so length matters more than file size. */
const maxFileSeconds = 20 * 60;
/** Files that do not state their length are only trusted up to this size. */
const maxUntimedBytes = 20 * megabyte;
const minFileSeconds = 0.5;

const extensions = [
  ...['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'weba', 'silk', 'slk', 'amr'],
  ...['mp4', 'm4v', 'mov', 'webm', 'mkv'],
];

export const acceptedFiles = ['audio/*', 'video/*', ...extensions.map((extension) => `.${extension}`)].join(',');

export function isMediaFile(file: File): boolean {
  if (/^(audio|video)\//.test(file.type)) return true;
  return extensions.includes(file.name.split('.').at(-1)?.toLowerCase() ?? '');
}

/** QQ's own voice files: SILK V3, often with a leading 0x02 byte and often named `.amr`. */
async function isSilk(file: File) {
  const head = await file.slice(0, 10).text();
  return head.startsWith('#!SILK_V3') || head.startsWith('\u0002#!SILK_V3');
}

/** The length the file states, or undefined when it states none or the browser cannot tell. */
async function statedDuration(file: File): Promise<number | undefined> {
  const url = URL.createObjectURL(file);
  const audio = new Audio();
  audio.preload = 'metadata';
  const { promise, resolve } = Promise.withResolvers<number | undefined>();
  audio.onloadedmetadata = () => resolve(Number.isFinite(audio.duration) ? audio.duration : undefined);
  audio.onerror = () => resolve(undefined);
  audio.src = url;
  try {
    return await promise;
  } finally {
    audio.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

async function decodeMono(file: File): Promise<Samples> {
  const duration = await statedDuration(file);
  if (duration !== undefined && duration > maxFileSeconds) throw new Error('文件太长，最长支持 20 分钟');
  if (duration === undefined && file.size > maxUntimedBytes) throw new Error('读不出文件时长，且文件超过 20 MB');

  let decoded: AudioBuffer;
  try {
    // Decoding in a context also resamples to the context's rate.
    decoded = await new OfflineAudioContext(1, 1, sampleRate).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error('无法读取：没有音轨，或不支持这种格式');
  }
  if (decoded.numberOfChannels === 1 || decoded.length === 0) return decoded.getChannelData(0);
  // Web Audio's own downmix knows the channel layouts.
  const mixer = new OfflineAudioContext(1, decoded.length, sampleRate);
  const source = mixer.createBufferSource();
  source.buffer = decoded;
  source.connect(mixer.destination);
  source.start();
  return (await mixer.startRendering()).getChannelData(0);
}

export async function decodeFile(file: File, media: RendererExtensionContext['media']): Promise<Samples> {
  if (file.size > maxFileBytes) throw new Error('文件太大，最大支持 200 MB');
  let samples: Samples;
  if (await isSilk(file)) {
    const silk = new Uint8Array(await file.arrayBuffer());
    const { data } = await media.decodeVoice(silk, { format: 'pcm', sampleRate });
    samples = fromPcm16(data);
  } else {
    samples = await decodeMono(file);
  }
  if (samples.length < minFileSeconds * sampleRate) throw new Error('音频太短');
  return samples;
}

function fromPcm16(bytes: Uint8Array): Samples {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samples = new Float32Array(bytes.byteLength >> 1);
  for (let i = 0; i < samples.length; i += 1) samples[i] = view.getInt16(i * 2, true) / 0x8000;
  return samples;
}

function toPcm16(samples: Samples): Uint8Array {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) pcm[i] = Math.max(-1, Math.min(1, samples[i]!)) * 0x7fff;
  return new Uint8Array(pcm.buffer);
}

const silkHeaderSize = 10;
/** Every SILK packet holds 20 ms. */
const packetSize = sampleRate / 50;
const chunkSize = 60 * sampleRate;
const warmUpPackets = 50;

/**
 * Encodes to SILK, a minute at a time because Cecilia takes no more than 12 MB of samples at once. Each later chunk
 * starts a second early and drops the packets of that second, so the encoder has settled by the time its packets count
 * and the seams cannot be heard. Gives up with `undefined` once `isWanted` says no.
 */
export async function encodeClip(
  clip: Samples,
  media: RendererExtensionContext['media'],
  isWanted: () => boolean,
): Promise<Uint8Array | undefined> {
  const parts: Uint8Array[] = [];
  for (let at = 0; at < clip.length; at += chunkSize) {
    const from = at === 0 ? 0 : at - warmUpPackets * packetSize;
    const { data } = await media.encodeVoice(toPcm16(clip.subarray(from, at + chunkSize)), { sampleRate });
    if (!isWanted()) return undefined;
    parts.push(at === 0 ? data : data.subarray(packetOffset(data, warmUpPackets)));
  }
  if (parts.length === 1) return parts[0];
  const silk = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    silk.set(part, offset);
    offset += part.length;
  }
  return silk;
}

/** Where a packet starts: each one follows its own length, a 16-bit little-endian number. */
function packetOffset(silk: Uint8Array, index: number): number {
  let offset = silkHeaderSize;
  for (let i = 0; i < index; i += 1) offset += 2 + silk[offset]! + silk[offset + 1]! * 0x100;
  return offset;
}

const frameSize = 960;
const hopSize = frameSize / 2;
const searchRadius = 288;

/**
 * Changes the speed and keeps the pitch (WSOLA): 40 ms frames are laid over each other at half a frame's distance, each
 * taken from where it best continues the one before, within 12 ms of its nominal place.
 */
export function changeSpeed(input: Samples, speed: number): Samples {
  if (speed === 1) return input;
  const output = new Float32Array(Math.round(input.length / speed));
  const lastStart = input.length - frameSize;
  let previous = 0;
  for (let at = 0; at < output.length; at += hopSize) {
    let start = Math.min(lastStart, Math.round(at * speed));
    if (at > 0) start = bestContinuation(input, previous + hopSize, start, lastStart);
    const length = Math.min(frameSize, output.length - at);
    for (let i = 0; i < length; i += 1) {
      // Hann halves add up to one; nothing overlaps the very first half.
      const gain = at === 0 && i < hopSize ? 1 : 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frameSize);
      output[at + i]! += input[start + i]! * gain;
    }
    previous = start;
  }
  return output;
}

function bestContinuation(input: Samples, wanted: number, nominal: number, lastStart: number) {
  const template = Math.min(wanted, lastStart);
  const similarity = (start: number, step: number) => {
    let product = 0;
    let energy = 1e-9;
    for (let i = 0; i < hopSize; i += step) {
      const sample = input[start + i]!;
      product += sample * input[template + i]!;
      energy += sample * sample;
    }
    return product / Math.sqrt(energy);
  };
  const search = (from: number, to: number, step: number) => {
    let best = Math.max(0, Math.min(lastStart, nominal));
    let bestScore = -Infinity;
    for (let start = Math.max(0, from); start <= Math.min(lastStart, to); start += step) {
      const score = similarity(start, step);
      if (score > bestScore) {
        bestScore = score;
        best = start;
      }
    }
    return best;
  };
  const coarse = search(nominal - searchRadius, nominal + searchRadius, 4);
  return search(coarse - 3, coarse + 3, 1);
}

const peakSize = sampleRate / 100;

/** Loudest sample of every 10 ms, scaled so that the loudest of all is 1. */
export function measurePeaks(samples: Samples): Float32Array {
  const peaks = new Float32Array(Math.ceil(samples.length / peakSize));
  let loudest = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const level = Math.abs(samples[i]!);
    const slot = Math.floor(i / peakSize);
    if (level > peaks[slot]!) peaks[slot] = level;
    if (level > loudest) loudest = level;
  }
  if (loudest > 0) for (let i = 0; i < peaks.length; i += 1) peaks[i]! /= loudest;
  return peaks;
}

/** An SVG path of `bars` vertical strokes (one unit apart, 100 units high) for the seconds `from`–`to`. */
export function wavePath(peaks: Float32Array, from: number, to: number, bars: number): string {
  const perBar = ((to - from) * 100) / bars;
  let path = '';
  for (let bar = 0; bar < bars; bar += 1) {
    const first = Math.floor(from * 100 + bar * perBar);
    const last = Math.max(first + 1, Math.floor(from * 100 + (bar + 1) * perBar));
    let level = 0;
    for (let i = first; i < last && i < peaks.length; i += 1) level = Math.max(level, peaks[i]!);
    const half = 2 + level * 44;
    path += `M${bar + 0.5} ${(50 - half).toFixed(1)}V${(50 + half).toFixed(1)}`;
  }
  return path;
}
