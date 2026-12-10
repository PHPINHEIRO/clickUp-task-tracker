interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}

// Interruptor no padrão do app: trilho arredondado com bolinha, cor secundária quando ligado.
export function Toggle({ checked, onChange, label, hint, disabled }: ToggleProps) {
  return (
    <label
      className={`flex items-center justify-between gap-gutter-md ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
    >
      <span className="flex flex-col">
        <span className="font-body text-body-md text-on-surface">{label}</span>
        {hint && <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="block w-9 h-5 rounded-full border border-outline-variant bg-surface-container-low transition-colors duration-150 peer-checked:bg-secondary peer-checked:border-secondary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-secondary"
        />
        <span
          aria-hidden="true"
          className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-on-surface-variant transition-all duration-150 peer-checked:translate-x-4 peer-checked:bg-on-secondary"
        />
      </span>
    </label>
  );
}
