import type { ReactNode } from 'react';
import { MaterialIcon } from './MaterialIcon';

export type HeaderTone = 'ok' | 'busy' | 'off' | 'none';

interface AppHeaderProps {
  title: string;
  statusLabel?: string;
  tone?: HeaderTone;
  children?: ReactNode;
}

const DOT: Record<HeaderTone, string> = {
  ok: 'bg-success',
  busy: 'bg-secondary animate-pulse',
  off: 'bg-error',
  none: 'hidden',
};

export function AppHeader({ title, statusLabel, tone = 'none', children }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-20 bg-surface border-b border-outline-variant px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm">
      <div className="flex items-center gap-gutter-sm min-w-0">
        <div className="w-8 h-8 rounded-full bg-tertiary text-on-tertiary flex items-center justify-center shrink-0">
          <MaterialIcon name="timer" className="text-[18px]" filled />
        </div>
        <div className="flex flex-col min-w-0">
          <h1 className="font-title text-title-md text-on-surface leading-tight truncate">{title}</h1>
          {statusLabel && (
            <div className="flex items-center gap-gutter-xs">
              <span className={`w-2 h-2 rounded-full shrink-0 ${DOT[tone]}`} aria-hidden="true" />
              <span className="font-mono text-mono-sm text-on-surface-variant truncate">{statusLabel}</span>
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-gutter-xs shrink-0">{children}</div>
    </header>
  );
}
