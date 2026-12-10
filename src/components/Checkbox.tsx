import { MaterialIcon } from './MaterialIcon';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  className?: string;
}

// Caixa de seleção no padrão do app (a nativa não segue o tema).
export function Checkbox({ checked, onChange, label, className = '' }: CheckboxProps) {
  return (
    <label
      className={`inline-flex items-center gap-gutter-xs font-body text-body-sm text-on-surface-variant cursor-pointer ${className}`}
    >
      <span className="relative inline-flex shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="block w-4 h-4 rounded-[4px] border border-outline bg-surface-container-low transition-colors duration-150 peer-checked:bg-secondary peer-checked:border-secondary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-secondary"
        />
        {checked && (
          <MaterialIcon
            name="check"
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[12px] text-on-secondary pointer-events-none"
          />
        )}
      </span>
      {label}
    </label>
  );
}
