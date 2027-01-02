import type { Peer } from '@acidify/cecilia-plugin-sdk/model';
import { type ComposerToolbarContext, defineRendererPlugin } from '@acidify/cecilia-plugin-sdk/renderer';
import { Button } from '@acidify/cecilia-plugin-sdk/ui';
import { useLayoutEffect, useRef, useState } from 'react';

import { isMediaFile } from './audio.ts';
import { VoiceFileIcon } from './icons.tsx';
import { createVoiceFiles, type VoiceFiles } from './session.ts';
import { VoiceFileBar } from './VoiceFileBar.tsx';
import './styles.css';

export default defineRendererPlugin({
  activate(ctx) {
    const files = createVoiceFiles(ctx.media);

    ctx.composer.registerToolbarButton({
      id: 'voice-file',
      label: '语音文件',
      defaultSide: 'left',
      priority: 85,
      renderIcon: (sizeClass) => <VoiceFileIcon className={sizeClass} />,
      render: (toolbar) => <VoiceFileButton toolbar={toolbar} files={files} />,
    });

    ctx.slots.register('composer.above', {
      id: 'voice-file-bar',
      render: ({ peer, online }) => <ConfiguredBar peer={peer} online={online} />,
    });

    function ConfiguredBar({ peer, online }: { peer: Peer; online: boolean }) {
      const { maxLength } = ctx.config.useConfig<{ maxLength: string }>();
      const maxSeconds = maxLength === 'unlimited' ? Infinity : Number(maxLength);
      return <VoiceFileBar peer={peer} online={online} files={files} media={ctx.media} maxSeconds={maxSeconds} />;
    }

    // While a file is open, dropping another one on the chat replaces it instead of sending it as a file.
    ctx.composer.onDrop(({ files: dropped }) => {
      const session = files.get();
      const file = dropped[0];
      if (!session || dropped.length !== 1 || !file || !isMediaFile(file)) return undefined;
      void files.open(file, session.toolbar);
      return { action: 'handled' };
    });

    ctx.subscriptions.add(files.close);
  },
});

function VoiceFileButton({ toolbar, files }: { toolbar: ComposerToolbarContext; files: VoiceFiles }) {
  const latest = useRef(toolbar);
  latest.current = toolbar;
  const anchor = useRef<HTMLSpanElement>(null);
  const [isInDialog, setInDialog] = useState(false);
  // The reply box of the message preview dialog has this toolbar too, but no place above it for the bar.
  useLayoutEffect(() => setInDialog(anchor.current?.closest('[role="dialog"]') != null), []);

  return (
    <span ref={anchor} className="vf-anchor">
      {!isInDialog && (
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          isDisabled={toolbar.disabled || toolbar.peer.scene === 'dataline'}
          aria-label="选择文件作为语音发送"
          className="vf-button"
          onPress={() => files.pick(latest)}
        >
          <VoiceFileIcon />
        </Button>
      )}
    </span>
  );
}
