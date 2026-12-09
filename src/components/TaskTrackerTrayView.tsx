import React, { useEffect, useRef, useState } from 'react';
import {
  formatGoalHours,
  formatTime,
  getStatusMeta,
  STATUS_OPTIONS,
  WEEK_PREVIOUS_DAYS_SECONDS,
} from '../data/initialState';
import { PulseTask, TaskFilter, TaskStatus } from '../types';
import { MaterialIcon } from './MaterialIcon';

interface TaskTrackerTrayViewProps {
  workspaceName: string;
  authMethod: 'oauth' | 'token';
  tasks: PulseTask[];
  activeTaskId: string;
  isRunning: boolean;
  weeklyHours: number;
  workdayCount: number;
  onToggleDockTimer: () => void;
  onToggleTaskTimer: (taskId: string) => void;
  onChangeTaskStatus: (taskId: string, status: TaskStatus) => void;
  onOpenAccount: () => void;
  onSync: () => void;
}

const FILTER_OPTIONS: { value: TaskFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'Em andamento', label: 'Em andamento' },
  { value: 'A fazer', label: 'A fazer' },
  { value: 'Em revisão', label: 'Revisão' },
];

export const TaskTrackerTrayView: React.FC<TaskTrackerTrayViewProps> = ({
  workspaceName,
  authMethod,
  tasks,
  activeTaskId,
  isRunning,
  weeklyHours,
  workdayCount,
  onToggleDockTimer,
  onToggleTaskTimer,
  onChangeTaskStatus,
  onOpenAccount,
  onSync,
}) => {
  const [currentFilter, setCurrentFilter] = useState<TaskFilter>('all');
  const [openMenuTaskId, setOpenMenuTaskId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState(false);
  const taskListRef = useRef<HTMLElement>(null);

  const activeTask = tasks.find((t) => t.id === activeTaskId) ?? tasks[0];
  const visibleTasks =
    currentFilter === 'all' ? tasks : tasks.filter((t) => t.status === currentFilter);

  const totalTodaySeconds = tasks.reduce((sum, t) => sum + t.seconds, 0);
  const totalWeekSeconds = WEEK_PREVIOUS_DAYS_SECONDS + totalTodaySeconds;

  const dailyGoalHours = Math.max(1, weeklyHours) / Math.max(1, workdayCount);
  const weeklyGoalHours = Math.max(1, weeklyHours);

  const dailyGoalPct = Math.min(100, (totalTodaySeconds / (dailyGoalHours * 3600)) * 100);
  const weeklyGoalPct = Math.min(100, (totalWeekSeconds / (weeklyGoalHours * 3600)) * 100);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (openMenuTaskId && taskListRef.current && !taskListRef.current.contains(e.target as Node)) {
        setOpenMenuTaskId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openMenuTaskId) {
        setOpenMenuTaskId(null);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('click', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuTaskId]);

  const handleSyncClick = () => {
    if (isSyncing) return;
    setIsSyncing(true);
    onSync();
    window.setTimeout(() => {
      setIsSyncing(false);
      setSyncNotice(true);
      window.setTimeout(() => setSyncNotice(false), 1800);
    }, 550);
  };

  return (
    <div className="min-h-screen sm:min-h-[760px] w-full max-w-[400px] mx-auto bg-surface flex flex-col border-x border-outline-variant sm:border sm:rounded-md sm:overflow-hidden sm:shadow-2xl">
      {/* Tray Header */}
      <header className="sticky top-0 z-20 bg-surface border-b border-outline-variant px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <div className="w-8 h-8 rounded-full bg-tertiary text-on-tertiary flex items-center justify-center shrink-0">
            <MaterialIcon name="timer" className="text-[18px]" filled />
          </div>
          <div className="flex flex-col min-w-0">
            <h1 className="font-title text-title-md text-on-surface leading-tight truncate">
              {workspaceName}
            </h1>
            <div className="flex items-center gap-gutter-xs">
              <span className="w-2 h-2 rounded-full bg-success shrink-0" aria-hidden="true" />
              <span className="font-mono text-mono-sm text-on-surface-variant truncate">
                {syncNotice
                  ? 'SINCRONIZADO AGORA'
                  : authMethod === 'token'
                    ? 'API TOKEN CONECTADO'
                    : 'CLICKUP CONECTADO'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-gutter-xs shrink-0">
          <button
            id="sync-btn"
            type="button"
            onClick={handleSyncClick}
            aria-label="Sincronizar tarefas"
            title="Sincronizar tarefas"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary hover:text-secondary transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer"
          >
            <MaterialIcon name="sync" className={`text-[18px] ${isSyncing ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onOpenAccount}
            aria-label="Conta e conexão ClickUp"
            title="Conta e conexão ClickUp"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary hover:text-secondary transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer"
          >
            <MaterialIcon name="manage_accounts" className="text-[18px]" />
          </button>
        </div>
      </header>

      {/* Main Tray Content */}
      <main className="flex-1 px-gutter-lg py-gutter-md flex flex-col gap-gutter-md">
        {/* Active Timer Dock (Single Hero Conic Border Element) */}
        <section aria-label="Cronômetro ativo">
          <div className="conic-ring rounded-md">
            <article
              id="active-dock"
              className="w-full p-gutter-md bg-surface-container-lowest rounded-md flex flex-col gap-gutter-sm"
            >
              <header className="flex items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-xs">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 transition-colors duration-150 ${
                      isRunning ? 'bg-secondary' : 'bg-outline'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    id="dock-state-label"
                    className={`font-mono text-mono-sm ${
                      isRunning ? 'text-on-surface' : 'text-on-surface-variant'
                    }`}
                  >
                    {isRunning ? 'EM EXECUÇÃO' : 'PAUSADO'}
                  </span>
                </div>
                <span
                  id="dock-timer"
                  className="font-mono text-mono-lg tabular-nums text-on-surface"
                >
                  {formatTime(activeTask.seconds)}
                </span>
              </header>

              <div className="flex items-center justify-between gap-gutter-sm">
                <div className="flex flex-col gap-gutter-xs min-w-0">
                  <h2 id="dock-task-title" className="font-title text-title-md text-on-surface truncate">
                    {activeTask.title}
                  </h2>
                  <p id="dock-task-list" className="font-body text-body-sm text-on-surface-variant truncate">
                    {activeTask.list}
                  </p>
                </div>

                <div className="flex items-center gap-gutter-xs shrink-0">
                  <a
                    id="dock-clickup-link"
                    href={`https://app.clickup.com/t/${activeTask.cuId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Abrir tarefa ativa no ClickUp"
                    title="Abrir no ClickUp"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary hover:text-secondary transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <MaterialIcon name="open_in_new" className="text-[18px]" />
                  </a>

                  <button
                    id="dock-toggle-btn"
                    type="button"
                    onClick={onToggleDockTimer}
                    aria-label={isRunning ? 'Pausar tarefa atual' : 'Retomar tarefa atual'}
                    className={
                      isRunning
                        ? 'inline-flex items-center justify-center w-9 h-9 rounded-full bg-primary text-on-primary border border-primary hover:bg-primary-container transition-colors duration-150 ease-out shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer'
                        : 'inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary transition-colors duration-150 ease-out shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer'
                    }
                  >
                    <MaterialIcon
                      name={isRunning ? 'pause' : 'play_arrow'}
                      className="text-[20px]"
                      filled
                    />
                  </button>
                </div>
              </div>

              <div className="pt-gutter-sm border-t border-outline-variant grid grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between gap-gutter-xs">
                    <span className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-on-surface-variant">
                      <MaterialIcon name="schedule" className="text-[15px] text-secondary" />
                      <span>Hoje</span>
                    </span>
                    <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                      / {formatGoalHours(dailyGoalHours)}
                    </span>
                  </div>
                  <span id="dock-total-today" className="font-mono text-title-md tabular-nums text-on-surface">
                    {formatTime(totalTodaySeconds)}
                  </span>
                  <div
                    id="daily-goal-progressbar"
                    className="w-full h-1.5 rounded-full bg-surface-container-low overflow-hidden"
                    role="progressbar"
                    aria-label={`Progresso da meta diária de ${formatGoalHours(dailyGoalHours)}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(dailyGoalPct)}
                  >
                    <div
                      id="daily-goal-fill"
                      className="h-full rounded-full bg-secondary transition-all duration-150 ease-out"
                      style={{ width: `${dailyGoalPct.toFixed(1)}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-gutter-xs pl-gutter-md border-l border-outline-variant">
                  <div className="flex items-center justify-between gap-gutter-xs">
                    <span className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-on-surface-variant">
                      <MaterialIcon name="date_range" className="text-[15px] text-success" />
                      <span>Semana</span>
                    </span>
                    <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                      / {formatGoalHours(weeklyGoalHours)}
                    </span>
                  </div>
                  <span id="dock-total-week" className="font-mono text-title-md tabular-nums text-on-surface">
                    {formatTime(totalWeekSeconds)}
                  </span>
                  <div
                    id="weekly-goal-progressbar"
                    className="w-full h-1.5 rounded-full bg-surface-container-low overflow-hidden"
                    role="progressbar"
                    aria-label={`Progresso da meta semanal de ${formatGoalHours(weeklyGoalHours)}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(weeklyGoalPct)}
                  >
                    <div
                      id="weekly-goal-fill"
                      className="h-full rounded-full bg-success transition-all duration-150 ease-out"
                      style={{ width: `${weeklyGoalPct.toFixed(1)}%` }}
                    />
                  </div>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* Quick Filter Bar */}
        <section aria-label="Filtros de tarefas" className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-lg text-on-surface">Minhas tarefas</h2>
            <span id="task-count" className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
              {visibleTasks.length} {visibleTasks.length === 1 ? 'tarefa' : 'tarefas'}
            </span>
          </div>

          <div id="filter-bar" className="flex flex-wrap items-center gap-gutter-xs">
            {FILTER_OPTIONS.map((filterOpt) => {
              const active = currentFilter === filterOpt.value;
              return (
                <button
                  key={filterOpt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setCurrentFilter(filterOpt.value);
                    setOpenMenuTaskId(null);
                  }}
                  className={
                    active
                      ? 'inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary text-on-primary border border-primary transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0'
                      : 'inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-container-low text-on-surface-variant border border-outline-variant hover:border-secondary hover:text-on-surface transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0'
                  }
                >
                  <span className="font-label text-label-sm">{filterOpt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Task List */}
        <section
          ref={taskListRef}
          aria-label="Lista de tarefas do ClickUp"
          id="task-list"
          className="flex flex-col gap-gutter-sm"
        >
          {visibleTasks.length === 0 ? (
            <div className="p-gutter-lg bg-surface-container-lowest rounded-md border border-outline-variant flex flex-col items-center text-center gap-gutter-sm">
              <p className="font-body text-body-sm text-on-surface-variant">
                Nenhuma tarefa encontrada neste filtro.
              </p>
              <button
                type="button"
                onClick={() => setCurrentFilter('all')}
                className="px-gutter-md py-gutter-xs rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary font-label text-label-sm transition-colors duration-150 cursor-pointer"
              >
                Mostrar todas
              </button>
            </div>
          ) : (
            visibleTasks.map((task) => {
              const isCurrent = task.id === activeTaskId;
              const isTaskRunning = isCurrent && isRunning;
              const statusMeta = getStatusMeta(task.status);
              const menuOpen = openMenuTaskId === task.id;

              return (
                <article
                  key={task.id}
                  className={`relative w-full p-gutter-md bg-surface-container-lowest rounded-md border ${
                    isTaskRunning ? 'border-secondary' : 'border-outline-variant'
                  } flex flex-col gap-gutter-sm transition-colors duration-150`}
                >
                  <header className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex flex-col gap-gutter-xs min-w-0">
                      <h3 className="font-title text-title-md text-on-surface">{task.title}</h3>
                      <p className="font-body text-body-sm text-on-surface-variant">{task.list}</p>
                    </div>
                    <span
                      className={`font-mono text-mono-sm tabular-nums ${
                        isTaskRunning ? 'text-on-surface' : 'text-on-surface-variant'
                      } shrink-0`}
                    >
                      {formatTime(task.seconds)}
                    </span>
                  </header>

                  <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-surface-container">
                    <div className="relative">
                      <button
                        type="button"
                        aria-expanded={menuOpen}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuTaskId(menuOpen ? null : task.id);
                        }}
                        className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full border ${statusMeta.chipClass} hover:border-primary transition-colors duration-150 cursor-pointer whitespace-nowrap`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${statusMeta.dotClass}`}
                          aria-hidden="true"
                        />
                        <span className="font-label text-label-sm">{task.status}</span>
                        <MaterialIcon name="expand_more" className="text-[14px]" />
                      </button>

                      {menuOpen && (
                        <div
                          role="menu"
                          className="absolute left-0 bottom-full mb-1 z-30 w-44 bg-surface-container-lowest rounded-md border border-outline-variant p-gutter-xs flex flex-col gap-gutter-xs shadow-xl"
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              role="menuitem"
                              onClick={(e) => {
                                e.stopPropagation();
                                onChangeTaskStatus(task.id, opt.value);
                                setOpenMenuTaskId(null);
                              }}
                              className="w-full px-gutter-sm py-gutter-xs rounded-full text-left flex items-center justify-between gap-gutter-sm hover:bg-surface-container-low transition-colors duration-150 cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-gutter-sm">
                                <span
                                  className={`w-2 h-2 rounded-full ${opt.dotClass}`}
                                  aria-hidden="true"
                                />
                                <span className="font-body text-body-sm text-on-surface">
                                  {opt.value}
                                </span>
                              </span>
                              {opt.value === task.status && (
                                <MaterialIcon name="check" className="text-[16px] text-secondary" />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-gutter-xs shrink-0">
                      <a
                        href={`https://app.clickup.com/t/${task.cuId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Abrir ${task.title} no ClickUp`}
                        title="Abrir no ClickUp"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary hover:text-secondary transition-colors duration-150 ease-out"
                      >
                        <MaterialIcon name="open_in_new" className="text-[16px]" />
                      </a>

                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuTaskId(null);
                          onToggleTaskTimer(task.id);
                        }}
                        aria-label={isTaskRunning ? 'Pausar tarefa' : 'Iniciar tarefa'}
                        className={`${
                          isTaskRunning
                            ? 'inline-flex items-center justify-center w-8 h-8 rounded-full bg-primary text-on-primary border border-primary hover:bg-primary-container'
                            : 'inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary hover:text-secondary'
                        } transition-colors duration-150 ease-out cursor-pointer`}
                      >
                        <MaterialIcon
                          name={isTaskRunning ? 'pause' : 'play_arrow'}
                          className="text-[18px]"
                          filled={isTaskRunning}
                        />
                      </button>
                    </div>
                  </footer>
                </article>
              );
            })
          )}
        </section>
      </main>

      {/* Tray Footer */}
      <footer className="bg-surface-container-low border-t border-outline-variant px-gutter-lg py-gutter-sm flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-xs">
          <MaterialIcon name="schedule" className="text-[16px] text-on-surface-variant" />
          <span className="font-body text-body-sm text-on-surface-variant">Hoje:</span>
          <span id="total-today" className="font-mono text-mono-sm tabular-nums text-on-surface">
            {formatTime(totalTodaySeconds)}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenAccount}
          className="font-label text-label-sm text-on-surface underline decoration-secondary decoration-2 underline-offset-4 inline-flex items-center gap-gutter-xs hover:text-secondary transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>Trocar conta</span>
          <MaterialIcon name="arrow_forward" className="text-[14px]" />
        </button>
      </footer>
    </div>
  );
};
