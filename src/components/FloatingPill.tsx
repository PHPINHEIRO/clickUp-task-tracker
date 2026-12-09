import React from 'react';
import { formatTime } from '../data/initialState';
import { MaterialIcon } from './MaterialIcon';

interface FloatingPillProps {
  seconds: number;
  isRunning: boolean;
  onToggle: () => void;
  taskTitle?: string;
  onExpandTray?: () => void;
  showExpandAction?: boolean;
}

export const FloatingPill: React.FC<FloatingPillProps> = ({
  seconds,
  isRunning,
  onToggle,
  taskTitle,
  onExpandTray,
  showExpandAction = false,
}) => {
  return (
    <div
      id="pill-ring"
      className={
        isRunning
          ? 'conic-ring rounded-full shadow-lg transition-all duration-150 ease-out'
          : 'bg-outline-variant p-[1.5px] rounded-full shadow-lg transition-all duration-150 ease-out'
      }
    >
      <div
        role="region"
        aria-label={taskTitle ? `Cronômetro flutuante: ${taskTitle}` : 'Cronômetro flutuante'}
        className="bg-surface-container-lowest rounded-full pl-4 pr-2 py-2 flex items-center justify-between gap-4 min-w-[208px]"
      >
        <div className="flex items-center gap-2.5">
          <span
            id="status-dot"
            className={`w-2.5 h-2.5 rounded-full shrink-0 transition-colors duration-150 ${
              isRunning ? 'bg-secondary' : 'bg-outline'
            }`}
            aria-hidden="true"
          />
          {showExpandAction && onExpandTray ? (
            <button
              type="button"
              onClick={onExpandTray}
              title={taskTitle ? `Abrir bandeja — ${taskTitle}` : 'Abrir bandeja'}
              className="font-mono text-mono-lg tabular-nums text-on-surface tracking-tight hover:text-secondary transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-sm"
            >
              {formatTime(seconds)}
            </button>
          ) : (
            <span
              id="pill-timer"
              className="font-mono text-mono-lg tabular-nums text-on-surface tracking-tight"
            >
              {formatTime(seconds)}
            </span>
          )}
        </div>

        <button
          id="pill-toggle-btn"
          type="button"
          onClick={onToggle}
          aria-label={isRunning ? 'Parar cronômetro' : 'Iniciar cronômetro'}
          title={isRunning ? 'Parar' : 'Iniciar'}
          className={
            isRunning
              ? 'inline-flex items-center justify-center w-9 h-9 rounded-full bg-primary text-on-primary border border-primary hover:bg-primary-container transition-colors duration-150 ease-out shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer'
              : 'inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary hover:text-secondary transition-colors duration-150 ease-out shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer'
          }
        >
          <MaterialIcon
            name={isRunning ? 'stop' : 'play_arrow'}
            className="text-[20px]"
            filled
          />
        </button>
      </div>
    </div>
  );
};
