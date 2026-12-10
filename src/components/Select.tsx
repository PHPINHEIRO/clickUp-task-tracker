import { useEffect, useRef, useState } from 'react';
import { MaterialIcon } from './MaterialIcon';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
  size?: 'sm' | 'md';
}

// Dropdown próprio: o <select> nativo abre branco no WebKitGTK e ignora o tema.
export function Select({ value, options, onChange, ariaLabel, className = '', size = 'sm' }: SelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const text = size === 'md' ? 'text-body-md py-gutter-sm' : 'text-body-sm py-gutter-xs';

  return (
    <div ref={rootRef} className={`relative min-w-0 ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className={`w-full min-w-0 px-gutter-sm ${text} bg-surface-container-low text-on-surface font-body rounded-sm border border-outline-variant hover:border-secondary focus:border-secondary focus:outline-none flex items-center justify-between gap-gutter-xs cursor-pointer`}
      >
        <span className="truncate">{current?.label}</span>
        <MaterialIcon name="expand_more" className="text-[16px] shrink-0" />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 top-full mt-1 z-30 max-h-60 overflow-y-auto bg-surface-container-lowest rounded-md border border-outline-variant p-gutter-xs flex flex-col gap-gutter-xs shadow-xl"
        >
          {options.map((o) => (
            <li key={o.value} role="option" aria-selected={o.value === value}>
              <button
                type="button"
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className="w-full px-gutter-sm py-gutter-xs rounded-sm text-left flex items-center justify-between gap-gutter-sm font-body text-body-sm text-on-surface hover:bg-surface-container-low cursor-pointer"
              >
                <span className="truncate">{o.label}</span>
                {o.value === value && <MaterialIcon name="check" className="text-[16px] text-secondary shrink-0" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
