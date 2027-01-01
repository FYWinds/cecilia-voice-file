// The part of the file that gets sent, in seconds of the file.
import { maxRecordDuration } from '@acidify/cecilia-plugin-sdk/model';

export interface Range {
  readonly start: number;
  readonly end: number;
}

export interface Limits {
  readonly duration: number;
  readonly min: number;
  readonly max: number;
}

export type Edge = keyof Range;

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** A voice message lasts half a second to 60 seconds after the speed change. */
export function limitsFor(duration: number, speed: number): Limits {
  return { duration, min: Math.min(0.5 * speed, duration), max: Math.min(maxRecordDuration * speed, duration) };
}

export function withEdge(range: Range, edge: Edge, time: number, { duration, min, max }: Limits): Range {
  return edge === 'start'
    ? { start: clamp(time, Math.max(0, range.end - max), range.end - min), end: range.end }
    : { start: range.start, end: clamp(time, range.start + min, Math.min(duration, range.start + max)) };
}

export function movedTo(range: Range, start: number, { duration }: Limits): Range {
  const length = range.end - range.start;
  const from = clamp(start, 0, duration - length);
  return { start: from, end: from + length };
}

/** A new selection dragged out from `anchor` to `time`. */
export function drawn(anchor: number, time: number, limits: Limits): Range {
  const length = clamp(Math.abs(time - anchor), limits.min, limits.max);
  const start = time < anchor ? anchor - length : anchor;
  return movedTo({ start, end: start + length }, start, limits);
}

/** The same selection under other limits: cut at the end when too long, lengthened when too short. */
export function fitted(range: Range, limits: Limits): Range {
  const length = clamp(range.end - range.start, limits.min, limits.max);
  return movedTo({ start: range.start, end: range.start + length }, range.start, limits);
}

/** `1:02.3` */
export function clock(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const rest = tenths % 600;
  return `${Math.floor(tenths / 600)}:${String(Math.floor(rest / 10)).padStart(2, '0')}.${rest % 10}`;
}
