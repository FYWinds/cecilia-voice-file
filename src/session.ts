// The one file being edited. The toolbar button opens it, the bar above the composer shows it.
import type { ComposerToolbarContext, RendererExtensionContext } from '@acidify/cecilia-plugin-sdk/renderer';
import type { RefObject } from 'react';

import { acceptedFiles, decodeFile, type Samples } from './audio.ts';

interface SessionBase {
  readonly fileName: string;
  /** What the button that opened the file was last rendered with: the way to send. */
  readonly toolbar: RefObject<ComposerToolbarContext>;
}

export type Session = SessionBase &
  (
    | { readonly phase: 'loading' }
    | { readonly phase: 'error'; readonly message: string }
    | { readonly phase: 'ready'; readonly samples: Samples }
  );

export interface VoiceFiles {
  get(this: void): Session | null;
  subscribe(this: void, listener: () => void): () => void;
  /** Opens a file, replacing the one that is open. */
  open(file: File, toolbar: RefObject<ComposerToolbarContext>): Promise<void>;
  /** Asks for a file and opens it. */
  pick(toolbar: RefObject<ComposerToolbarContext>): void;
  close(this: void): void;
}

export function createVoiceFiles(media: RendererExtensionContext['media']): VoiceFiles {
  const listeners = new Set<() => void>();
  let session: Session | null = null;

  const set = (next: Session | null) => {
    session = next;
    for (const listener of listeners) listener();
  };

  const open = async (file: File, toolbar: RefObject<ComposerToolbarContext>) => {
    const base = { fileName: file.name, toolbar };
    const loading: Session = { ...base, phase: 'loading' };
    set(loading);
    let next: Session;
    try {
      next = { ...base, phase: 'ready', samples: await decodeFile(file, media) };
    } catch (error) {
      next = { ...base, phase: 'error', message: errorText(error) };
    }
    // Closed or replaced by another file in the meantime.
    if (session === loading) set(next);
  };

  return {
    get: () => session,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    open,
    pick(toolbar: RefObject<ComposerToolbarContext>) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = acceptedFiles;
      input.onchange = () => {
        const file = input.files?.[0];
        if (file) void open(file, toolbar);
      };
      input.click();
    },
    close() {
      if (session) set(null);
    },
  };
}

export function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '处理失败，请重试';
}
