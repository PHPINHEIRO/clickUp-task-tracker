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
        className="bg-surface-container-lowest rounded-full pl-3 pr-1.5 py-1.5 flex items-center justify-between gap-3 min-w-[146px] cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center gap-2" data-tauri-drag-region>
          <span className="w-2 h-2 rounded-full shrink-0 bg-secondary" aria-hidden="true" data-tauri-drag-region />
          <button
            type="button"
            onClick={onOpenMain}
            title={t.pill.openMain}
            className="font-mono text-[14px] leading-[17px] tabular-nums text-on-surface tracking-tight hover:text-secondary transition-colors duration-150 cursor-pointer"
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
          className="inline-flex items-center justify-center w-5 h-5 p-0 leading-none rounded-md bg-[#DC2626] text-white border border-[#DC2626] hover:bg-[#B91C1C] hover:border-[#B91C1C] transition-colors duration-150 shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <MaterialIcon name="stop" className="text-[12px] leading-none block" filled />
        </button>
      </div>
    </div>
  );
}
