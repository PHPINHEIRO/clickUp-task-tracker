import type { CurrentTimer, Status, Task } from './types';

export const STATUS_TYPE_ORDER: Record<string, number> = { open: 0, custom: 1, done: 2, closed: 3 };

const typeRank = (kind: string) => STATUS_TYPE_ORDER[kind] ?? STATUS_TYPE_ORDER.custom;

export const statusKey = (name: string) => name.trim().toLocaleLowerCase('pt-BR');

const normalize = (s: string) =>
  s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');

export interface StatusOption {
  key: string;
  label: string;
  color: string | null;
  kind: string;
}

export interface TaskFilters {
  statusKey: string | null;
  spaceId: string | null;
  listId: string | null;
  query: string;
  showClosed: boolean;
}

export const DEFAULT_FILTERS: TaskFilters = {
  statusKey: null,
  spaceId: null,
  listId: null,
  query: '',
  showClosed: false,
};

export interface FacetOption {
  id: string;
  name: string;
}

export function statusFilterOptions(listStatuses: Record<string, Status[]>, tasks: Task[]): StatusOption[] {
  const map = new Map<string, StatusOption & { order: number }>();
  const add = (s: Status) => {
    const key = statusKey(s.name);
    if (!map.has(key)) map.set(key, { key, label: s.name, color: s.color, kind: s.kind, order: s.orderindex });
  };
  Object.values(listStatuses).flat().forEach(add);
  tasks.forEach((t) => add(t.status));
  return [...map.values()]
    .sort(
      (a, b) =>
        typeRank(a.kind) - typeRank(b.kind) || a.order - b.order || a.label.localeCompare(b.label, 'pt-BR'),
    )
    .map(({ key, label, color, kind }) => ({ key, label, color, kind }));
}

export function filterTasks(tasks: Task[], f: TaskFilters): Task[] {
  const q = normalize(f.query.trim());
  return tasks.filter(
    (t) =>
      (f.showClosed || t.status.kind !== 'closed') &&
      (!f.statusKey || statusKey(t.status.name) === f.statusKey) &&
      (!f.spaceId || t.spaceId === f.spaceId) &&
      (!f.listId || t.listId === f.listId) &&
      (!q || normalize(t.name).includes(q)),
  );
}

export function sortTasks(tasks: Task[], runningTaskId: string | null): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.id === runningTaskId) return -1;
    if (b.id === runningTaskId) return 1;
    return typeRank(a.status.kind) - typeRank(b.status.kind) || b.dateUpdated - a.dateUpdated;
  });
}

export function visibleTimer(current: CurrentTimer | null, tasks: Task[]): CurrentTimer | null {
  if (!current?.taskId) return null;
  return tasks.some((t) => t.id === current.taskId) ? current : null;
}

export function statusesForTask(task: Task, listStatuses: Record<string, Status[]>): Status[] {
  const list = listStatuses[task.listId];
  if (!list || list.length === 0) return [task.status];
  return [...list].sort((a, b) => a.orderindex - b.orderindex);
}

export function facetOptions(tasks: Task[]): {
  spaces: FacetOption[];
  lists: (FacetOption & { spaceId: string })[];
} {
  const spaces = new Map<string, FacetOption>();
  const lists = new Map<string, FacetOption & { spaceId: string }>();
  for (const t of tasks) {
    // Tarefas de spaces que a API de spaces não devolve (privados, de convidado) chegam sem nome.
    spaces.set(t.spaceId, { id: t.spaceId, name: t.spaceName.trim() || `Space ${t.spaceId}` });
    lists.set(t.listId, { id: t.listId, name: t.listName.trim() || `Lista ${t.listId}`, spaceId: t.spaceId });
  }
  const byName = (a: FacetOption, b: FacetOption) => a.name.localeCompare(b.name, 'pt-BR');
  return { spaces: [...spaces.values()].sort(byName), lists: [...lists.values()].sort(byName) };
}
