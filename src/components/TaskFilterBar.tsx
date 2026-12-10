import { useEffect, useRef } from 'react';
import { t } from '../i18n/pt-BR';
import type { FacetOption, StatusOption, TaskFilters } from '../lib/tasks';
import { MaterialIcon } from './MaterialIcon';

interface TaskFilterBarProps {
  filters: TaskFilters;
  onChange: (filters: TaskFilters) => void;
  statusOptions: StatusOption[];
  spaces: FacetOption[];
  lists: (FacetOption & { spaceId: string })[];
  count: number;
}

const CHIP_ON =
  'inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary text-on-primary border border-primary transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0';
const CHIP_OFF =
  'inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-container-low text-on-surface-variant border border-outline-variant hover:border-secondary hover:text-on-surface transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0';
const SELECT =
  'w-full min-w-0 px-gutter-sm py-gutter-xs bg-surface-container-low text-on-surface font-body text-body-sm rounded-sm border border-outline-variant focus:border-secondary focus:outline-none';

// A roda do mouse rola a fila de status na horizontal (sem barra de rolagem).
// Listener nativo não passivo: precisa de preventDefault para a página não rolar junto.
function useWheelScroll() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: globalThis.WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  return ref;
}

export function TaskFilterBar({ filters, onChange, statusOptions, spaces, lists, count }: TaskFilterBarProps) {
  const visibleStatuses = statusOptions.filter((o) => filters.showClosed || o.kind !== 'closed');
  const visibleLists = lists.filter((l) => !filters.spaceId || l.spaceId === filters.spaceId);
  const statusRef = useWheelScroll();
  const set = (patch: Partial<TaskFilters>) => onChange({ ...filters, ...patch });

  return (
    <section aria-label={t.tasks.title} className="flex flex-col gap-gutter-sm">
      <div className="flex items-center justify-between gap-gutter-sm">
        <h2 className="font-label text-label-lg text-on-surface">{t.tasks.title}</h2>
        <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">{t.tasks.count(count)}</span>
      </div>

      <label className="relative flex items-center">
        <MaterialIcon name="search" className="absolute left-gutter-sm text-[16px] text-on-surface-variant" />
        <input
          type="search"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
          placeholder={t.tasks.search}
          aria-label={t.tasks.search}
          className="w-full pl-8 pr-gutter-sm py-gutter-xs bg-surface-container-low text-on-surface font-body text-body-sm rounded-full border border-outline-variant placeholder:text-outline focus:border-secondary focus:outline-none"
        />
      </label>

      <div ref={statusRef} className="flex gap-gutter-xs overflow-x-auto no-scrollbar">
        <button
          type="button"
          aria-pressed={filters.statusKey === null}
          onClick={() => set({ statusKey: null })}
          className={filters.statusKey === null ? CHIP_ON : CHIP_OFF}
        >
          <span className="font-label text-label-sm">{t.tasks.allStatuses}</span>
        </button>
        {visibleStatuses.map((opt) => (
          <button
            key={opt.key}
            type="button"
            aria-pressed={filters.statusKey === opt.key}
            onClick={() => set({ statusKey: opt.key })}
            className={filters.statusKey === opt.key ? CHIP_ON : CHIP_OFF}
          >
            <span
              className="w-2 h-2 rounded-full bg-outline"
              style={opt.color ? { backgroundColor: opt.color } : undefined}
              aria-hidden="true"
            />
            <span className="font-label text-label-sm uppercase">{opt.label}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-gutter-xs">
        <select
          aria-label={t.tasks.allSpaces}
          value={filters.spaceId ?? ''}
          onChange={(e) => set({ spaceId: e.target.value || null, listId: null })}
          className={SELECT}
        >
          <option value="">{t.tasks.allSpaces}</option>
          {spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label={t.tasks.allLists}
          value={filters.listId ?? ''}
          onChange={(e) => set({ listId: e.target.value || null })}
          className={SELECT}
        >
          <option value="">{t.tasks.allLists}</option>
          {visibleLists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>

      <label className="inline-flex items-center gap-gutter-xs font-body text-body-sm text-on-surface-variant cursor-pointer self-start">
        <input
          type="checkbox"
          checked={filters.showClosed}
          onChange={(e) => set({ showClosed: e.target.checked })}
          className="accent-secondary"
        />
        {t.tasks.showClosed}
      </label>
    </section>
  );
}
