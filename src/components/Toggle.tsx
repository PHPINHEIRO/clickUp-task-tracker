interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}

export function Toggle({ checked, onChange, label, hint, disabled }: ToggleProps) {
  return (
    <label className="flex items-center justify-between gap-gutter-md cursor-pointer">
      <span className="flex flex-col">
        <span className="font-body text-body-md text-on-surface">{label}</span>
        {hint && <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 accent-secondary cursor-pointer shrink-0 disabled:cursor-not-allowed"
      />
    </label>
  );
}
