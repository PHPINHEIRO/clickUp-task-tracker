import { t } from '../i18n/pt-BR';
import { MaterialIcon } from './MaterialIcon';

interface BannerProps {
  tone: 'error' | 'warning' | 'info';
  icon: string;
  message: string;
  onClose?: () => void;
  action?: { label: string; onClick: () => void; disabled?: boolean };
}

const TONES = {
  error: 'bg-error-container text-on-error-container border-error',
  warning: 'bg-tertiary-container text-on-tertiary-container border-tertiary',
  info: 'bg-secondary-container text-on-secondary-container border-secondary',
};

export function Banner({ tone, icon, message, onClose, action }: BannerProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`mx-gutter-lg mt-gutter-sm px-gutter-md py-gutter-sm rounded-md border flex items-center gap-gutter-sm ${TONES[tone]}`}
    >
      <MaterialIcon name={icon} className="text-[18px] shrink-0" />
      <span className="font-body text-body-sm flex-1 min-w-0">{message}</span>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          disabled={action.disabled}
          className="font-label text-label-sm underline underline-offset-4 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          {action.label}
        </button>
      )}
      {onClose && (
        <button type="button" onClick={onClose} aria-label={t.close} className="cursor-pointer shrink-0">
          <MaterialIcon name="close" className="text-[16px]" />
        </button>
      )}
    </div>
  );
}
