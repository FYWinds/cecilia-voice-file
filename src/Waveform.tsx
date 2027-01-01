import { type KeyboardEvent, type PointerEvent, useMemo, useRef, type WheelEvent } from 'react';

import { wavePath } from './audio.ts';
import { clamp, clock, drawn, type Edge, type Limits, movedTo, type Range, withEdge } from './selection.ts';

const bars = 160;
const minView = 2;
/** Pointer travel in pixels that turns a click into a drag. */
const dragThreshold = 3;

interface Props {
  peaks: Float32Array;
  limits: Limits;
  range: Range;
  /** The stretch of the file that is on screen. */
  view: Range;
  /** Playback position, if there is one. */
  position: number | null;
  onRange: (range: Range) => void;
  onView: (view: Range) => void;
  onPlayFrom: (time: number) => void;
}

interface Drag {
  kind: Edge | 'move' | 'draw';
  x: number;
  time: number;
  range: Range;
  moved: boolean;
}

export function Waveform({ peaks, limits, range, view, position, onRange, onView, onPlayFrom }: Props) {
  const drag = useRef<Drag>(null);
  const path = useMemo(() => wavePath(peaks, view.start, view.end, bars), [peaks, view]);
  const span = view.end - view.start;
  const percent = (time: number) => ((time - view.start) / span) * 100;
  const isVisible = (time: number) => time >= view.start && time <= view.end;
  const timeAt = (event: PointerEvent<HTMLElement> | WheelEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return view.start + clamp((event.clientX - box.left) / box.width, 0, 1) * span;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const time = timeAt(event);
    const edge = (event.target as HTMLElement).dataset.edge as Edge | undefined;
    const isInside = time >= range.start && time <= range.end;
    drag.current = { kind: edge ?? (isInside ? 'move' : 'draw'), x: event.clientX, time, range, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    if (!current.moved && Math.abs(event.clientX - current.x) < dragThreshold) return;
    current.moved = true;
    const time = timeAt(event);
    const { kind, range: from } = current;
    if (kind === 'draw') onRange(drawn(current.time, time, limits));
    else if (kind === 'move') onRange(movedTo(from, from.start + time - current.time, limits));
    else onRange(withEdge(from, kind, from[kind] + time - current.time, limits));
  };

  const onPointerUp = () => {
    const current = drag.current;
    drag.current = null;
    if (!current || current.moved) return;
    if (current.kind === 'move') onPlayFrom(current.time);
    else if (current.kind === 'draw') onRange(movedTo(range, current.time, limits));
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (drag.current) return;
    // Chromium turns Shift + wheel into a horizontal one.
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      onView(movedTo(view, view.start + (event.deltaX / 1000) * span, limits));
      return;
    }
    const center = timeAt(event);
    const nextSpan = clamp(span * Math.exp(event.deltaY * 0.002), Math.min(minView, limits.duration), limits.duration);
    const start = center - ((center - view.start) / span) * nextSpan;
    onView(movedTo({ start, end: start + nextSpan }, start, limits));
  };

  const handle = (edge: Edge) => {
    const onKeyDown = (event: KeyboardEvent) => {
      const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (direction === 0) return;
      event.preventDefault();
      onRange(withEdge(range, edge, range[edge] + direction * (event.shiftKey ? 1 : 0.1), limits));
    };
    return (
      <div
        role="slider"
        tabIndex={0}
        data-edge={edge}
        aria-label={edge === 'start' ? '起点' : '终点'}
        aria-valuemin={0}
        aria-valuemax={limits.duration}
        aria-valuenow={range[edge]}
        aria-valuetext={clock(range[edge])}
        hidden={!isVisible(range[edge])}
        className={`vf-handle vf-handle--${edge}`}
        style={{ left: `${percent(range[edge])}%` }}
        onKeyDown={onKeyDown}
      />
    );
  };

  const left = clamp(percent(range.start), 0, 100);
  const right = clamp(100 - percent(range.end), 0, 100);
  return (
    <div
      className="vf-wave"
      title="滚轮缩放，Shift + 滚轮平移"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onWheel={onWheel}
    >
      <Bars path={path} className="vf-bars" />
      <div className="vf-selection" style={{ left: `${left}%`, right: `${right}%` }} />
      <Bars path={path} className="vf-bars vf-bars--selected" clipPath={`inset(0 ${right}% 0 ${left}%)`} />
      {position !== null && isVisible(position) && (
        <div className="vf-playhead" style={{ left: `${percent(position)}%` }} />
      )}
      {handle('start')}
      {handle('end')}
    </div>
  );
}

function Bars({ path, className, clipPath }: { path: string; className: string; clipPath?: string }) {
  return (
    <svg
      className={className}
      style={{ clipPath }}
      viewBox={`0 0 ${bars} 100`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}
