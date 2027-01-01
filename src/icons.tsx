import type { ReactNode } from 'react';

interface IconProps {
  className?: string;
}

// Lucide's outlines, drawn inline: the SDK bridges no icon set.
function Icon({ className = 'vf-icon', filled, children }: IconProps & { filled?: boolean; children: ReactNode }) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function VoiceFileIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M14 2v5a1 1 0 0 0 1 1h5" />
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
      <path d="M8.5 13v4M12 11.5v7M15.5 13v4" />
    </Icon>
  );
}

export function PlayIcon() {
  return (
    <Icon filled>
      <path d="M7 4.5v15l12-7.5z" />
    </Icon>
  );
}

export function PauseIcon() {
  return (
    <Icon filled>
      <path d="M7 5h2v14H7zM15 5h2v14h-2z" />
    </Icon>
  );
}

export function CutStartIcon() {
  return (
    <Icon>
      <path d="M4 4v16M20 12H9M13 7l-5 5 5 5" />
    </Icon>
  );
}

export function CutEndIcon() {
  return (
    <Icon>
      <path d="M20 4v16M4 12h11M11 7l5 5-5 5" />
    </Icon>
  );
}

export function CloseIcon() {
  return (
    <Icon>
      <path d="M18 6 6 18M6 6l12 12" />
    </Icon>
  );
}

export function SendIcon() {
  return (
    <Icon>
      <path d="m5 12 7-7 7 7M12 19V5" />
    </Icon>
  );
}
