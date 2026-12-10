import { TZDate } from '@date-fns/tz';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  getISODay,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
} from 'date-fns';
import type { CurrentTimer, TimeEntry } from './types';

export interface Range {
  start: number;
  end: number;
}
export interface PeriodRanges {
  today: Range;
  week: Range;
  month: Range;
}
export interface Totals {
  today: number;
  week: number;
  month: number;
}
export interface Goals {
  daily: number;
  weekly: number;
  monthly: number;
}

interface Interval {
  taskId: string | null;
  start: number;
  end: number;
}

export function periodRanges(nowMs: number, tz: string): PeriodRanges {
  const now = new TZDate(nowMs, tz);
  const day = startOfDay(now);
  const week = startOfWeek(now, { weekStartsOn: 1 });
  const month = startOfMonth(now);
  return {
    today: { start: day.getTime(), end: addDays(day, 1).getTime() },
    week: { start: week.getTime(), end: addDays(week, 7).getTime() },
    month: { start: month.getTime(), end: addMonths(month, 1).getTime() },
  };
}

function entryEnd(entry: TimeEntry, nowMs: number): number {
  if (entry.end !== null) return entry.end;
  if (entry.duration >= 0) return entry.start + entry.duration;
  return nowMs; // duração negativa = timer rodando
}

function intervals(entries: TimeEntry[], current: CurrentTimer | null, nowMs: number): Interval[] {
  const list = entries.map((e) => ({ taskId: e.taskId, start: e.start, end: entryEnd(e, nowMs) }));
  if (current && !entries.some((e) => e.id === current.entryId)) {
    list.push({ taskId: current.taskId, start: current.start, end: nowMs });
  }
  return list;
}

function overlapSeconds(i: Interval, r: Range): number {
  return Math.max(0, Math.min(i.end, r.end) - Math.max(i.start, r.start)) / 1000;
}

export function computeTotals(
  entries: TimeEntry[],
  current: CurrentTimer | null,
  nowMs: number,
  tz: string,
): Totals {
  const ranges = periodRanges(nowMs, tz);
  const all = intervals(entries, current, nowMs);
  const sum = (r: Range) => Math.floor(all.reduce((acc, i) => acc + overlapSeconds(i, r), 0));
  return { today: sum(ranges.today), week: sum(ranges.week), month: sum(ranges.month) };
}

export function totalsByTask(
  entries: TimeEntry[],
  current: CurrentTimer | null,
  range: Range,
  nowMs: number,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const i of intervals(entries, current, nowMs)) {
    if (!i.taskId) continue;
    const secs = overlapSeconds(i, range);
    if (secs > 0) result[i.taskId] = Math.floor((result[i.taskId] ?? 0) + secs);
  }
  return result;
}

export function computeGoals(weeklyHours: number, workdays: number[], nowMs: number, tz: string): Goals {
  const daily = weeklyHours / Math.max(1, workdays.length);
  const { month } = periodRanges(nowMs, tz);
  const first = new TZDate(month.start, tz);
  const last = subDays(new TZDate(month.end, tz), 1);
  const workdaysInMonth = eachDayOfInterval({ start: first, end: last }).filter((d) =>
    workdays.includes(getISODay(d)),
  ).length;
  return { daily, weekly: weeklyHours, monthly: daily * workdaysInMonth };
}
