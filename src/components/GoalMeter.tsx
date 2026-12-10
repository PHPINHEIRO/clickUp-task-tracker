import { formatGoalHours, formatHm } from '../lib/timer';
import { MaterialIcon } from './MaterialIcon';

interface GoalMeterProps {
  icon: string;
  label: string;
  seconds: number;
  goalHours: number;
  iconClass: string;
  barClass: string;
}

export function GoalMeter({ icon, label, seconds, goalHours, iconClass, barClass }: GoalMeterProps) {
  const pct = goalHours > 0 ? Math.min(100, (seconds / (goalHours * 3600)) * 100) : 0;
  return (
    <div className="flex flex-col gap-gutter-xs min-w-0">
      <span className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-on-surface-variant">
        <MaterialIcon name={icon} className={`text-[15px] ${iconClass}`} />
        <span>{label}</span>
      </span>
      <span className="font-mono text-mono-sm tabular-nums text-on-surface whitespace-nowrap">
        {formatHm(seconds)} <span className="text-on-surface-variant">/ {formatGoalHours(goalHours)}</span>
      </span>
      <div
        role="progressbar"
        aria-label={`${label}: ${Math.round(pct)}%`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        className="w-full h-1.5 rounded-full bg-surface-container-low overflow-hidden"
      >
        <div
          className={`h-full rounded-full ${barClass} transition-all duration-150 ease-out`}
          style={{ width: `${pct.toFixed(1)}%` }}
        />
      </div>
    </div>
  );
}
