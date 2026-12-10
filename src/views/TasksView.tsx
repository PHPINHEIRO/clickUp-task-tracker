import { openUrl } from '@tauri-apps/plugin-opener';
import { useEffect, useMemo, useState } from 'react';
import { AppHeader, type HeaderTone } from '../components/AppHeader';
import { Banner } from '../components/Banner';
import { IconButton } from '../components/IconButton';
import { TaskCard } from '../components/TaskCard';
import { TaskFilterBar } from '../components/TaskFilterBar';
import { TimerDock } from '../components/TimerDock';
import { useNow } from '../hooks/useNow';
import { t } from '../i18n/pt-BR';
import { api } from '../lib/api';
import { computeGoals, computeTotals, periodRanges, totalsByTask } from '../lib/periods';
import {
  DEFAULT_FILTERS,
  facetOptions,
  filterTasks,
  sortTasks,
  statusesForTask,
  statusFilterOptions,
  type TaskFilters,
  visibleTimer,
} from '../lib/tasks';
import { elapsedSeconds, formatClock } from '../lib/timer';
import type { Runner, Snapshot } from '../lib/types';

interface TasksViewProps {
  snapshot: Snapshot;
  run: Runner;
  onOpenSettings?: () => void;
  onOpenAccounts: () => void;
}

const localTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function TasksView({ snapshot, run, onOpenSettings, onOpenAccounts }: TasksViewProps) {
  const timer = visibleTimer(snapshot.currentTimer, snapshot.tasks);
  const now = useNow(timer ? 1000 : 30_000);
  const tz = snapshot.activeAccount?.timezone ?? localTz();
  const [filters, setFilters] = useState<TaskFilters>(DEFAULT_FILTERS);
  const [menuTaskId, setMenuTaskId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const online = snapshot.online;

  useEffect(() => {
    if (!menuTaskId) return;
    const close = () => setMenuTaskId(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuTaskId]);

  const totals = useMemo(
    () => computeTotals(snapshot.timeEntries, snapshot.currentTimer, now, tz),
    [snapshot.timeEntries, snapshot.currentTimer, now, tz],
  );
  const goals = useMemo(
    () => computeGoals(snapshot.settings.weeklyHours, snapshot.settings.workdays, now, tz),
    [snapshot.settings, now, tz],
  );
  const todayByTask = useMemo(
    () => totalsByTask(snapshot.timeEntries, snapshot.currentTimer, periodRanges(now, tz).today, now),
    [snapshot.timeEntries, snapshot.currentTimer, now, tz],
  );
  const statusOptions = useMemo(
    () => statusFilterOptions(snapshot.listStatuses, snapshot.tasks),
    [snapshot.listStatuses, snapshot.tasks],
  );
  const facets = useMemo(() => facetOptions(snapshot.tasks), [snapshot.tasks]);
  const visible = useMemo(
    () => sortTasks(filterTasks(snapshot.tasks, filters), timer?.taskId ?? null),
    [snapshot.tasks, filters, timer?.taskId],
  );

  const dockTaskId = timer?.taskId ?? snapshot.lastTaskId;
  const dockTask = snapshot.tasks.find((task) => task.id === dockTaskId) ?? null;
  const dockSeconds = timer ? elapsedSeconds(timer.start, now) : dockTask ? (todayByTask[dockTask.id] ?? 0) : 0;

  const busy = syncing || snapshot.syncing;
  const tone: HeaderTone = !online ? 'off' : busy ? 'busy' : 'ok';
  const statusLabel = !online ? t.header.offline : busy ? t.header.syncing : t.header.connected;

  const sync = async () => {
    setSyncing(true);
    await run(() => api.syncNow());
    setSyncing(false);
  };

  const toggleTimer = (taskId: string) => {
    setMenuTaskId(null);
    if (timer?.taskId === taskId) run(() => api.stopTimer());
    else run(() => api.startTimer(taskId));
  };

  return (
    <>
      <AppHeader title={snapshot.activeAccount?.activeTeamName ?? t.appName} statusLabel={statusLabel} tone={tone}>
        <IconButton icon="sync" label={t.header.sync} size="sm" spinning={busy} disabled={busy} onClick={sync} />
        <IconButton
          icon="settings"
          label={t.header.settings}
          size="sm"
          disabled={!onOpenSettings}
          onClick={() => onOpenSettings?.()}
        />
        <IconButton icon="manage_accounts" label={t.header.accounts} size="sm" onClick={onOpenAccounts} />
      </AppHeader>

      {!online && (
        <Banner
          tone="warning"
          icon="cloud_off"
          message={t.offline(snapshot.lastSyncAt ? formatClock(snapshot.lastSyncAt, tz) : null)}
        />
      )}

      <main className="flex-1 overflow-y-auto px-gutter-lg py-gutter-md flex flex-col gap-gutter-md">
        <TimerDock
          task={dockTask}
          running={!!timer}
          seconds={dockSeconds}
          totals={totals}
          goals={goals}
          canControl={online}
          onToggle={() => (timer ? run(() => api.stopTimer()) : run(() => api.resumeTimer()))}
          onOpen={(url) => openUrl(url)}
        />

        <TaskFilterBar
          filters={filters}
          onChange={(f) => {
            setFilters(f);
            setMenuTaskId(null);
          }}
          statusOptions={statusOptions}
          spaces={facets.spaces}
          lists={facets.lists}
          count={visible.length}
        />

        <section aria-label={t.tasks.title} className="flex flex-col gap-gutter-sm pb-gutter-md">
          {visible.length === 0 ? (
            <div className="p-gutter-lg bg-surface-container-lowest rounded-md border border-outline-variant flex flex-col items-center text-center gap-gutter-sm">
              <p className="font-body text-body-sm text-on-surface-variant">
                {snapshot.tasks.length === 0 ? t.tasks.emptyNoTasks : t.tasks.empty}
              </p>
              {snapshot.tasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilters(DEFAULT_FILTERS)}
                  className="px-gutter-md py-gutter-xs rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary font-label text-label-sm cursor-pointer"
                >
                  {t.tasks.clear}
                </button>
              )}
            </div>
          ) : (
            visible.map((task) => {
              const running = timer?.taskId === task.id;
              return (
                <TaskCard
                  key={task.id}
                  task={task}
                  running={running}
                  seconds={todayByTask[task.id] ?? 0}
                  statuses={statusesForTask(task, snapshot.listStatuses)}
                  menuOpen={menuTaskId === task.id}
                  canControl={online}
                  onToggleMenu={() => setMenuTaskId(menuTaskId === task.id ? null : task.id)}
                  onSelectStatus={(name) => {
                    setMenuTaskId(null);
                    if (name !== task.status.name) run(() => api.setTaskStatus(task.id, name));
                  }}
                  onToggleTimer={() => toggleTimer(task.id)}
                  onOpen={() => openUrl(task.url)}
                />
              );
            })
          )}
        </section>
      </main>
    </>
  );
}
