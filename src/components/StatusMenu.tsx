import { t } from '../i18n/pt-BR';
import { statusKey } from '../lib/tasks';
import type { Status } from '../lib/types';
import { MaterialIcon } from './MaterialIcon';

interface StatusMenuProps {
  current: Status;
  options: Status[];
  open: boolean;
  disabled: boolean;
  onToggle: () => void;
  onSelect: (name: string) => void;
}

function Dot({ color }: { color: string | null }) {
  return (
    <span
      className="w-2 h-2 rounded-full shrink-0 bg-outline"
      style={color ? { backgroundColor: color } : undefined}
      aria-hidden="true"
    />
  );
}

export function StatusMenu({ current, options, open, disabled, onToggle, onSelect }: StatusMenuProps) {
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t.tasks.changeStatus}: ${current.name}`}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full border bg-surface-container-low text-on-surface border-outline-variant hover:border-primary transition-colors duration-150 cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Dot color={current.color} />
        <span className="font-label text-label-sm uppercase">{current.name}</span>
        <MaterialIcon name="expand_more" className="text-[14px]" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute left-0 bottom-full mb-1 z-30 w-52 max-h-64 overflow-y-auto bg-surface-container-lowest rounded-md border border-outline-variant p-gutter-xs flex flex-col gap-gutter-xs shadow-xl"
        >
          {options.map((opt) => (
            <button
              key={opt.name}
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(opt.name);
              }}
              className="w-full px-gutter-sm py-gutter-xs rounded-full text-left flex items-center justify-between gap-gutter-sm hover:bg-surface-container-low transition-colors duration-150 cursor-pointer"
            >
              <span className="inline-flex items-center gap-gutter-sm min-w-0">
                <Dot color={opt.color} />
                <span className="font-body text-body-sm text-on-surface uppercase truncate">{opt.name}</span>
              </span>
              {statusKey(opt.name) === statusKey(current.name) && (
                <MaterialIcon name="check" className="text-[16px] text-secondary" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
