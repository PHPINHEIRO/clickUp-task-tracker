import { t } from '../i18n/pt-BR';
import { formatTime } from '../lib/timer';
import { MaterialIcon } from './MaterialIcon';

interface FloatingPillProps {
  seconds: number;
  taskTitle: string;
  disabled: boolean;
  onPause: () => void;
  onOpenMain: () => void;
}

export function FloatingPill({ seconds, taskTitle, disabled, onPause, onOpenMain }: FloatingPillProps) {
  return (
    <div className="conic-ring rounded-full" data-tauri-drag-region>
      <div
        role="region"
        aria-label={t.pill.region(taskTitle)}
        title={taskTitle}
        data-tauri-drag-region
        className="bg-surface-container-lowest rounded-full pl-4 pr-2 py-2 flex items-center justify-between gap-4 min-w-[208px] cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center gap-2.5" data-tauri-drag-region>
          <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-secondary" aria-hidden="true" data-tauri-drag-region />
          <button
            type="button"
            onClick={onOpenMain}
            title={t.pill.openMain}
            className="font-mono text-mono-lg tabular-nums text-on-surface tracking-tight hover:text-secondary transition-colors duration-150 cursor-pointer"
          >
            {formatTime(seconds)}
          </button>
        </div>
        <button
          type="button"
          onClick={onPause}
          disabled={disabled}
          aria-label={t.pill.pause}
          title={t.pill.pause}
          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-primary text-on-primary border border-primary hover:bg-primary-container transition-colors duration-150 shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <MaterialIcon name="pause" className="text-[20px]" filled />
        </button>
      </div>
    </div>
  );
}
