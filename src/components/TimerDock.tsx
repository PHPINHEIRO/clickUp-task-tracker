import { t } from '../i18n/pt-BR';
import type { Goals, Totals } from '../lib/periods';
import { formatTime } from '../lib/timer';
import type { Task } from '../lib/types';
import { GoalMeter } from './GoalMeter';
import { IconButton } from './IconButton';

interface TimerDockProps {
  task: Task | null;
  running: boolean;
  seconds: number;
  totals: Totals;
  goals: Goals;
  canControl: boolean;
  onToggle: () => void;
  onOpen: (url: string) => void;
}

export function TimerDock({ task, running, seconds, totals, goals, canControl, onToggle, onOpen }: TimerDockProps) {
  return (
    <section aria-label={t.dock.running}>
      <div className="conic-ring rounded-md">
        <article className="w-full p-gutter-md bg-surface-container-lowest rounded-md flex flex-col gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${running ? 'bg-secondary' : 'bg-outline'}`}
                aria-hidden="true"
              />
              <span className={`font-mono text-mono-sm ${running ? 'text-on-surface' : 'text-on-surface-variant'}`}>
                {running ? t.dock.running : t.dock.paused}
              </span>
            </div>
            <span className="font-mono text-mono-lg tabular-nums text-on-surface">{formatTime(seconds)}</span>
          </header>

          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex flex-col gap-gutter-xs min-w-0">
              <h2 className="font-title text-title-md text-on-surface truncate">{task?.name ?? t.dock.noTask}</h2>
              <p className="font-body text-body-sm text-on-surface-variant truncate">
                {task ? `${task.spaceName} • ${task.listName}` : t.dock.noTaskHint}
              </p>
            </div>
            {task && (
              <div className="flex items-center gap-gutter-xs shrink-0">
                <IconButton icon="open_in_new" label={t.dock.open} onClick={() => onOpen(task.url)} />
                <IconButton
                  icon={running ? 'pause' : 'play_arrow'}
                  label={running ? t.dock.pause : t.dock.resume}
                  variant={running ? 'primary' : 'default'}
                  filled
                  disabled={!canControl}
                  onClick={onToggle}
                />
              </div>
            )}
          </div>

          <div className="pt-gutter-sm border-t border-outline-variant grid grid-cols-3 gap-gutter-sm">
            <GoalMeter
              icon="schedule"
              label={t.dock.today}
              seconds={totals.today}
              goalHours={goals.daily}
              iconClass="text-secondary"
              barClass="bg-secondary"
            />
            <GoalMeter
              icon="date_range"
              label={t.dock.week}
              seconds={totals.week}
              goalHours={goals.weekly}
              iconClass="text-success"
              barClass="bg-success"
            />
            <GoalMeter
              icon="calendar_month"
              label={t.dock.month}
              seconds={totals.month}
              goalHours={goals.monthly}
              iconClass="text-tertiary"
              barClass="bg-tertiary"
            />
          </div>
        </article>
      </div>
    </section>
  );
}
