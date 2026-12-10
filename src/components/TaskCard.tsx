import { t } from '../i18n/pt-BR';
import { formatTime } from '../lib/timer';
import type { Status, Task } from '../lib/types';
import { IconButton } from './IconButton';
import { MaterialIcon } from './MaterialIcon';
import { StatusMenu } from './StatusMenu';
import { StopButton } from './StopButton';

interface TaskCardProps {
  task: Task;
  running: boolean;
  seconds: number;
  statuses: Status[];
  menuOpen: boolean;
  canControl: boolean;
  onToggleMenu: () => void;
  onSelectStatus: (name: string) => void;
  onToggleTimer: () => void;
  onOpen: () => void;
}

export function TaskCard({
  task,
  running,
  seconds,
  statuses,
  menuOpen,
  canControl,
  onToggleMenu,
  onSelectStatus,
  onToggleTimer,
  onOpen,
}: TaskCardProps) {
  return (
    <article
      className={`relative w-full p-gutter-md bg-surface-container-lowest rounded-md border ${
        running ? 'border-secondary' : 'border-outline-variant'
      } flex flex-col gap-gutter-sm transition-colors duration-150`}
    >
      <header className="flex items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <h3 className="font-title text-title-md text-on-surface break-words">{task.name}</h3>
          <p className="font-body text-body-sm text-on-surface-variant truncate">
            {task.parentId && (
              <span className="inline-flex items-center gap-0.5 mr-1" title={t.tasks.subtask}>
                <MaterialIcon name="subdirectory_arrow_right" className="text-[14px]" />
              </span>
            )}
            {task.spaceName} • {task.listName}
          </p>
        </div>
        <span
          className={`font-mono text-mono-sm tabular-nums shrink-0 ${running ? 'text-on-surface' : 'text-on-surface-variant'}`}
          title={t.tasks.today}
        >
          {formatTime(seconds)}
        </span>
      </header>

      <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-surface-container">
        <StatusMenu
          current={task.status}
          options={statuses}
          open={menuOpen}
          disabled={!canControl}
          onToggle={onToggleMenu}
          onSelect={onSelectStatus}
        />
        <div className="flex items-center gap-gutter-xs shrink-0">
          <IconButton icon="open_in_new" size="sm" label={t.tasks.open(task.name)} onClick={onOpen} />
          {running ? (
            <StopButton size="sm" label={t.tasks.pause} disabled={!canControl} onClick={onToggleTimer} />
          ) : (
            <IconButton icon="play_arrow" size="sm" label={t.tasks.start} disabled={!canControl} onClick={onToggleTimer} />
          )}
        </div>
      </footer>
    </article>
  );
}
