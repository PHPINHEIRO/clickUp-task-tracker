interface StopButtonProps {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md';
}

const DIM = { xs: 'w-6 h-6', sm: 'w-8 h-8', md: 'w-9 h-9' };
const GLYPH = { xs: 'w-2.5 h-2.5', sm: 'w-3 h-3', md: 'w-3 h-3' };

// Botão oficial de parar o timer: círculo vermelho com um quadrado arredondado ao centro.
export function StopButton({ label, onClick, disabled, size = 'md' }: StopButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center p-0 rounded-full shrink-0 ${DIM[size]} bg-[#E5484D] border border-[#E5484D] hover:bg-[#CE3A40] hover:border-[#CE3A40] transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5484D]`}
    >
      <span className={`block rounded-[3px] bg-white ${GLYPH[size]}`} aria-hidden="true" />
    </button>
  );
}
