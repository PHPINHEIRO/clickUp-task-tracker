import React, { useEffect, useRef, useState } from 'react';
import { FloatingPill } from './components/FloatingPill';
import { LoginTrayView } from './components/LoginTrayView';
import { MaterialIcon } from './components/MaterialIcon';
import { TaskTrackerTrayView } from './components/TaskTrackerTrayView';
import { DEFAULT_STATE } from './data/initialState';
import { PersistedState, ScreenView, TaskStatus, WorkdayKey } from './types';

const STORAGE_KEY = 'pulsetray_state_v1';

function loadInitialState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      tasks: Array.isArray(parsed.tasks) && parsed.tasks.length > 0 ? parsed.tasks : DEFAULT_STATE.tasks,
      workdays:
        Array.isArray(parsed.workdays) && parsed.workdays.length > 0
          ? parsed.workdays
          : DEFAULT_STATE.workdays,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export default function App() {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [screen, setScreen] = useState<ScreenView>(() =>
    loadInitialState().connected ? 'tasks' : 'login'
  );

  // Drag offset for live desktop corner pill
  const [pillOffset, setPillOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Real-time 1-second timer tick synchronized across Tray Dock, Task Cards, and Floating Pill
  useEffect(() => {
    if (!state.isRunning) return;
    const timerId = window.setInterval(() => {
      setState((prev) => {
        if (!prev.isRunning) return prev;
        return {
          ...prev,
          tasks: prev.tasks.map((task) =>
            task.id === prev.activeTaskId ? { ...task, seconds: task.seconds + 1 } : task
          ),
        };
      });
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [state.isRunning]);

  const activeTask = state.tasks.find((t) => t.id === state.activeTaskId) ?? state.tasks[0];

  const handleToggleRunning = () => {
    setState((prev) => ({ ...prev, isRunning: !prev.isRunning }));
  };

  const handleToggleTaskTimer = (taskId: string) => {
    setState((prev) => {
      if (prev.activeTaskId === taskId) {
        return { ...prev, isRunning: !prev.isRunning };
      }
      return { ...prev, activeTaskId: taskId, isRunning: true };
    });
  };

  const handleChangeTaskStatus = (taskId: string, newStatus: TaskStatus) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t)),
      isRunning:
        newStatus === 'Concluído' && prev.activeTaskId === taskId ? false : prev.isRunning,
    }));
  };

  const handleChangeWeeklyHours = (hours: number) => {
    setState((prev) => ({ ...prev, weeklyHours: hours }));
  };

  const handleToggleWorkday = (day: WorkdayKey) => {
    setState((prev) => {
      const exists = prev.workdays.includes(day);
      if (exists && prev.workdays.length <= 1) {
        return prev;
      }
      const nextDays = exists
        ? prev.workdays.filter((d) => d !== day)
        : [...prev.workdays, day];
      return { ...prev, workdays: nextDays };
    });
  };

  const handleConnectOAuth = () => {
    setState((prev) => ({
      ...prev,
      connected: true,
      authMethod: 'oauth',
    }));
    setScreen('tasks');
  };

  const handleConnectToken = (_token: string) => {
    setState((prev) => ({
      ...prev,
      connected: true,
      authMethod: 'token',
    }));
    setScreen('tasks');
  };

  const handleSync = () => {
    // Re-sync local workspace state smoothly
    setState((prev) => ({ ...prev }));
  };

  const handlePillPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pillOffset.x,
      origY: pillOffset.y,
    };
  };

  const handlePillPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setPillOffset({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePillPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
  };

  return (
    <div className="min-h-screen bg-surface-dim text-on-surface flex flex-col">
      {/* Desktop Stage Bar for Switching Between All 3 PulseTray Surfaces */}
      <header className="w-full bg-surface border-b border-outline-variant px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4 sm:gap-8">
        <span className="font-title text-title-md text-on-surface whitespace-nowrap shrink-0">
          PulseTray
        </span>

        <nav
          aria-label="Telas do aplicativo"
          className="flex items-center gap-1 p-1 bg-surface-container-lowest rounded-full border border-outline-variant overflow-x-auto"
        >
          <button
            type="button"
            onClick={() => setScreen('login')}
            aria-current={screen === 'login' ? 'page' : undefined}
            className={`px-3 py-1.5 rounded-full font-label text-label-sm transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
              screen === 'login'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Conectar ClickUp
          </button>
          <button
            type="button"
            onClick={() => setScreen('tasks')}
            aria-current={screen === 'tasks' ? 'page' : undefined}
            className={`px-3 py-1.5 rounded-full font-label text-label-sm transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
              screen === 'tasks'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Minhas Tarefas
          </button>
          <button
            type="button"
            onClick={() => setScreen('pill')}
            aria-current={screen === 'pill' ? 'page' : undefined}
            className={`px-3 py-1.5 rounded-full font-label text-label-sm transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
              screen === 'pill'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Pill Flutuante
          </button>
        </nav>

        <div className="hidden sm:flex items-center shrink-0">
          <button
            type="button"
            onClick={() =>
              setState((prev) => ({ ...prev, showFloatingPill: !prev.showFloatingPill }))
            }
            disabled={screen === 'pill'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container-low text-on-surface border border-outline-variant hover:border-secondary font-label text-label-sm transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <MaterialIcon
              name={state.showFloatingPill ? 'picture_in_picture_alt' : 'pip'}
              className="text-[16px] text-secondary"
            />
            <span>{state.showFloatingPill ? 'Ocultar Pill' : 'Mostrar Pill'}</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Stage */}
      <div className="flex-1 flex items-start sm:items-center justify-center sm:py-6 sm:px-4 relative">
        {screen === 'login' && (
          <LoginTrayView
            weeklyHours={state.weeklyHours}
            workdays={state.workdays}
            onChangeWeeklyHours={handleChangeWeeklyHours}
            onToggleWorkday={handleToggleWorkday}
            onConnectOAuth={handleConnectOAuth}
            onConnectToken={handleConnectToken}
            onGoToTasks={() => setScreen('tasks')}
          />
        )}

        {screen === 'tasks' && (
          <TaskTrackerTrayView
            workspaceName={state.workspaceName}
            authMethod={state.authMethod}
            tasks={state.tasks}
            activeTaskId={state.activeTaskId}
            isRunning={state.isRunning}
            weeklyHours={state.weeklyHours}
            workdayCount={state.workdays.length}
            onToggleDockTimer={handleToggleRunning}
            onToggleTaskTimer={handleToggleTaskTimer}
            onChangeTaskStatus={handleChangeTaskStatus}
            onOpenAccount={() => setScreen('login')}
            onSync={handleSync}
          />
        )}

        {screen === 'pill' && (
          <main className="flex flex-col items-center justify-center gap-6 py-24 px-4">
            <FloatingPill
              seconds={activeTask.seconds}
              isRunning={state.isRunning}
              onToggle={handleToggleRunning}
              taskTitle={activeTask.title}
            />

            <div className="flex flex-col items-center gap-2 text-center">
              <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-variant">
                <span>{activeTask.title}</span>
                <span aria-hidden="true">·</span>
                <span>{activeTask.list}</span>
              </div>
              <button
                type="button"
                onClick={() => setScreen('tasks')}
                className="font-label text-label-sm text-on-surface underline decoration-secondary decoration-2 underline-offset-4 inline-flex items-center gap-1 hover:text-secondary transition-colors duration-150 cursor-pointer"
              >
                <MaterialIcon name="arrow_back" className="text-[14px]" />
                <span>Voltar para a bandeja de tarefas</span>
              </button>
            </div>
          </main>
        )}

        {/* Live Floating Pill Overlay when viewing Tray screens on desktop */}
        {screen !== 'pill' && state.showFloatingPill && (
          <div
            onPointerDown={handlePillPointerDown}
            onPointerMove={handlePillPointerMove}
            onPointerUp={handlePillPointerUp}
            style={{
              transform: `translate3d(${pillOffset.x}px, ${pillOffset.y}px, 0)`,
            }}
            className="hidden md:block fixed bottom-6 right-6 z-40 cursor-grab active:cursor-grabbing select-none"
          >
            <FloatingPill
              seconds={activeTask.seconds}
              isRunning={state.isRunning}
              onToggle={handleToggleRunning}
              taskTitle={activeTask.title}
              showExpandAction
              onExpandTray={() => setScreen('tasks')}
            />
          </div>
        )}
      </div>
    </div>
  );
}
