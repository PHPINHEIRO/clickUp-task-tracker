import { useEffect } from 'react';
import { FloatingPill } from '../components/FloatingPill';
import { useNow } from '../hooks/useNow';
import { useSnapshot } from '../hooks/useSnapshot';
import { api } from '../lib/api';
import { visibleTimer } from '../lib/tasks';
import { elapsedSeconds } from '../lib/timer';

export default function PillApp() {
  const snapshot = useSnapshot();
  const now = useNow(1000);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.classList.remove('bg-surface');
    document.body.style.background = 'transparent';
  }, []);

  const timer = snapshot ? visibleTimer(snapshot.currentTimer, snapshot.tasks) : null;
  if (!snapshot || !timer) return null;
  const task = snapshot.tasks.find((x) => x.id === timer.taskId);

  return (
    <div className="h-screen w-screen flex items-center justify-center" data-tauri-drag-region>
      <FloatingPill
        seconds={elapsedSeconds(timer.start, now)}
        taskTitle={task?.name ?? timer.taskName ?? ''}
        disabled={!snapshot.online}
        onPause={() => api.stopTimer().catch((e) => console.error('stop_timer', e))}
        onOpenMain={() => api.showMainWindow()}
      />
    </div>
  );
}
