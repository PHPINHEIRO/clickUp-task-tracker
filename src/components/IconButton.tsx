import { MaterialIcon } from './MaterialIcon';

interface IconButtonProps {
  icon: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  spinning?: boolean;
  filled?: boolean;
  size?: 'sm' | 'md';
  variant?: 'default' | 'primary';
}

const BASE =
  'inline-flex items-center justify-center rounded-full border transition-colors duration-150 ease-out shrink-0 ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ' +
  'cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

const VARIANTS = {
  default: 'bg-surface-container-low text-on-surface border-outline-variant hover:border-secondary hover:text-secondary',
  primary: 'bg-primary text-on-primary border-primary hover:bg-primary-container',
};

export function IconButton({
  icon,
  label,
  onClick,
  disabled,
  spinning,
  filled,
  size = 'md',
  variant = 'default',
}: IconButtonProps) {
  const dim = size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  const iconSize = size === 'sm' ? 'text-[18px]' : 'text-[20px]';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`${BASE} ${dim} ${VARIANTS[variant]}`}
    >
      <MaterialIcon name={icon} filled={filled} className={`${iconSize} ${spinning ? 'animate-spin' : ''}`} />
    </button>
  );
}
