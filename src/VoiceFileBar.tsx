import type { Peer } from '@acidify/cecilia-plugin-sdk/model';
import type { RendererExtensionContext } from '@acidify/cecilia-plugin-sdk/renderer';
import { Button, Popover, Spinner, Tooltip } from '@acidify/cecilia-plugin-sdk/ui';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { changeSpeed, encodeClip, measurePeaks, type Samples, sampleRate } from './audio.ts';
import { CloseIcon, CutEndIcon, CutStartIcon, PauseIcon, PlayIcon, SendIcon } from './icons.tsx';
import { Preview } from './preview.ts';
import { clock, type Edge, fitted, limitsFor, type Range, withEdge } from './selection.ts';
import { errorText, type Session, type VoiceFiles } from './session.ts';
import { Waveform } from './Waveform.tsx';

const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface BarProps {
  peer: Peer;
  online: boolean;
  files: VoiceFiles;
  media: RendererExtensionContext['media'];
  /** The longest voice message the settings allow; may be `Infinity`. */
  maxSeconds: number;
}

/** Sits above the composer while a file is open. */
export function VoiceFileBar({ peer, online, files, media, maxSeconds }: BarProps) {
  const session = useSyncExternalStore(files.subscribe, files.get);
  // Leaving the conversation drops the file, as Cecilia's own recording bar does.
  useEffect(() => files.close, [files, peer.scene, peer.uin]);
  if (!session) return null;
  if (session.phase === 'ready') {
    // Another limit starts the selection over.
    return (
      <Editor key={maxSeconds} session={session} online={online} files={files} media={media} maxSeconds={maxSeconds} />
    );
  }
  return (
    <div role="region" aria-label="语音文件" className="vf-bar">
      <div className="vf-row">
        {session.phase === 'loading' ? (
          <>
            <Spinner size="sm" />
            <span className="vf-name">正在读取 {session.fileName}</span>
          </>
        ) : (
          <>
            <span role="alert" className="vf-name vf-danger" title={session.fileName}>
              {session.message}
            </span>
            <Button variant="secondary" size="sm" onPress={() => files.pick(session.toolbar)}>
              换一个文件
            </Button>
          </>
        )}
        <CloseButton onPress={files.close} />
      </div>
    </div>
  );
}

function CloseButton({ onPress }: { onPress: () => void }) {
  return (
    <Button variant="ghost" size="sm" isIconOnly aria-label="取消" className="vf-button" onPress={onPress}>
      <CloseIcon />
    </Button>
  );
}

interface EditorProps extends Omit<BarProps, 'peer'> {
  session: Extract<Session, { phase: 'ready' }>;
}

function Editor({ session, online, files, media, maxSeconds }: EditorProps) {
  const { samples, fileName, toolbar } = session;
  const duration = samples.length / sampleRate;
  const peaks = useMemo(() => measurePeaks(samples), [samples]);
  const [speed, setSpeed] = useState(1);
  const limits = useMemo(() => limitsFor(duration, speed, maxSeconds), [duration, speed, maxSeconds]);
  const [range, setRange] = useState<Range>({ start: 0, end: limits.max });
  const [view, setView] = useState<Range>({ start: 0, end: duration });
  const [isPlaying, setPlaying] = useState(false);
  const [position, setPosition] = useState<number | null>(null);
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const [isSpeedOpen, setSpeedOpen] = useState(false);
  const [preview] = useState(() => new Preview());
  const bar = useRef<HTMLDivElement>(null);
  const rendered = useRef<{ range: Range; speed: number; clip: Samples }>(null);

  useEffect(() => {
    bar.current?.focus({ preventScroll: true });
    return () => preview.dispose();
  }, [preview]);

  useEffect(() => {
    if (!isPlaying) return;
    let frame = requestAnimationFrame(function tick() {
      setPosition(Math.min(range.end, range.start + preview.time * speed));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, preview, range, speed]);

  /** What is heard in the preview and what is sent. */
  const render = () => {
    const last = rendered.current;
    if (last && last.range === range && last.speed === speed) return last.clip;
    const cut = samples.subarray(Math.round(range.start * sampleRate), Math.round(range.end * sampleRate));
    const clip = changeSpeed(cut, speed);
    rendered.current = { range, speed, clip };
    return clip;
  };

  const pause = () => {
    preview.stop();
    setPlaying(false);
  };

  const playFrom = (time: number) => {
    preview.play(render(), (time - range.start) / speed, () => {
      setPlaying(false);
      setPosition(null);
    });
    setPosition(time);
    setPlaying(true);
  };

  const togglePlay = () => {
    if (isPlaying) pause();
    else playFrom(position ?? range.start);
  };

  const changeRange = (next: Range) => {
    pause();
    setPosition(null);
    setRange(next);
  };

  const cutAtPosition = (edge: Edge) => {
    if (position !== null) changeRange(withEdge(range, edge, position, limits));
  };

  const changeSpeedTo = (next: number) => {
    setSpeedOpen(false);
    setSpeed(next);
    changeRange(fitted(range, limitsFor(duration, next, maxSeconds)));
  };

  const send = async () => {
    if (isSending || !online) return;
    pause();
    setError(undefined);
    setSending(true);
    try {
      const clip = render();
      const data = await encodeClip(clip, media, () => files.get() === session);
      // Cancelled while encoding.
      if (!data) return;
      // Sending is silently ignored in a conversation that cannot be written to.
      if (toolbar.current.disabled) throw new Error('当前会话无法发送消息');
      await toolbar.current.sendContent(
        [{ type: 'record', data, duration: Math.max(1, Math.round(clip.length / sampleRate)) }],
        { source: 'voice', consumeReply: false },
      );
      if (files.get() === session) files.close();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // React also passes on what happens inside the speed popover.
    if (!event.currentTarget.contains(event.target as Node)) return;
    const isOnButton = (event.target as HTMLElement).closest('button') !== null;
    const isModified = event.ctrlKey || event.altKey || event.metaKey;
    const action = {
      ' ': isOnButton ? undefined : togglePlay,
      Enter: isOnButton ? undefined : () => void send(),
      Escape: files.close,
      '[': () => cutAtPosition('start'),
      ']': () => cutAtPosition('end'),
    }[event.key];
    if (!action || isModified || isSending) return;
    event.preventDefault();
    // Cecilia moves typed characters into the composer.
    event.stopPropagation();
    action();
  };

  const length = (range.end - range.start) / speed;
  const isAtLimit = length >= maxSeconds - 0.001;
  return (
    <div ref={bar} role="region" aria-label="语音文件" tabIndex={-1} className="vf-bar" onKeyDown={onKeyDown}>
      <div className="vf-row" inert={isSending}>
        <Button
          variant="secondary"
          size="sm"
          isIconOnly
          aria-label={isPlaying ? '暂停试听' : '试听'}
          className="vf-button"
          onPress={togglePlay}
        >
          {isPlaying ? <PauseIcon /> : <PlayIcon />}
        </Button>
        <Waveform
          peaks={peaks}
          limits={limits}
          range={range}
          view={view}
          position={position}
          onRange={changeRange}
          onView={setView}
          onPlayFrom={playFrom}
        />
      </div>
      <div className="vf-row">
        {error ? (
          <span role="alert" className="vf-name vf-danger" title={error}>
            {error}
          </span>
        ) : (
          <span className="vf-name" title={fileName}>
            {fileName}
          </span>
        )}
        <span className="vf-time">
          {clock(range.start)} – {clock(range.end)}
        </span>
        <span className="vf-length" title={isAtLimit ? `最长 ${maxSeconds} 秒，可以在插件设置里调整` : undefined}>
          {length.toFixed(1)} 秒
        </span>
        <div className="vf-tools" inert={isSending}>
          <Tooltip content="从播放位置开始 [">
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              isDisabled={position === null}
              aria-label="从播放位置开始"
              className="vf-button"
              onPress={() => cutAtPosition('start')}
            >
              <CutStartIcon />
            </Button>
          </Tooltip>
          <Tooltip content="到播放位置结束 ]">
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              isDisabled={position === null}
              aria-label="到播放位置结束"
              className="vf-button"
              onPress={() => cutAtPosition('end')}
            >
              <CutEndIcon />
            </Button>
          </Tooltip>
          <Popover
            aria-label="变速"
            placement="top"
            isOpen={isSpeedOpen}
            onOpenChange={setSpeedOpen}
            trigger={
              <Button variant="ghost" size="sm" aria-label={`变速，当前 ${speed} 倍`} className="vf-speed">
                {speed}×
              </Button>
            }
          >
            <div className="vf-speeds">
              {speeds.map((value) => (
                <Button
                  key={value}
                  variant={value === speed ? 'secondary' : 'ghost'}
                  size="sm"
                  className="vf-speed"
                  onPress={() => changeSpeedTo(value)}
                >
                  {value}×
                </Button>
              ))}
            </div>
          </Popover>
        </div>
        <CloseButton onPress={files.close} />
        <Button
          variant="primary"
          size="sm"
          isIconOnly
          isDisabled={!online}
          isPending={isSending}
          aria-label="发送语音"
          className="vf-button"
          onPress={() => void send()}
        >
          {isSending ? <Spinner size="sm" /> : <SendIcon />}
        </Button>
      </div>
    </div>
  );
}
