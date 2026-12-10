import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FILTERS,
  facetOptions,
  filterTasks,
  sortTasks,
  statusesForTask,
  statusFilterOptions,
  visibleTimer,
} from './tasks';
import type { Status, Task } from './types';

const st = (name: string, kind: string, orderindex = 0, color: string | null = '#87909e'): Status => ({
  name,
  kind,
  orderindex,
  color,
});

const task = (id: string, status: Status, over: Partial<Task> = {}): Task => ({
  id,
  name: `Tarefa ${id}`,
  url: `https://app.clickup.com/t/${id}`,
  status,
  listId: 'l1',
  listName: 'Sprint',
  spaceId: 's1',
  spaceName: 'Produto',
  dateUpdated: 0,
  parentId: null,
  ...over,
});

const OPEN = st('a fazer', 'open', 0, '#d3d3d3');
const REVIEW = st('Em revisão', 'custom', 1, '#a875ff');
const DONE = st('concluído', 'done', 2);
const CLOSED = st('fechado', 'closed', 3);

describe('statusFilterOptions', () => {
  it('une statuses das listas sem diferenciar maiúsculas e mantém a cor da primeira ocorrência', () => {
    const options = statusFilterOptions(
      {
        l1: [OPEN, REVIEW, CLOSED],
        l2: [st('A FAZER', 'open', 0, '#000000'), st('em revisão', 'custom', 1, '#ffffff')],
      },
      [],
    );
    expect(options).toEqual([
      { key: 'a fazer', label: 'a fazer', color: '#d3d3d3', kind: 'open' },
      { key: 'em revisão', label: 'Em revisão', color: '#a875ff', kind: 'custom' },
      { key: 'fechado', label: 'fechado', color: '#87909e', kind: 'closed' },
    ]);
  });

  it('inclui o status da própria tarefa quando a lista não tem statuses em cache', () => {
    expect(statusFilterOptions({}, [task('a', DONE)]).map((o) => o.key)).toEqual(['concluído']);
  });
});

describe('filterTasks', () => {
  const tasks = [
    task('a', OPEN, { name: 'Revisão do orçamento' }),
    task('b', REVIEW, { spaceId: 's2', listId: 'l2' }),
    task('c', CLOSED),
  ];

  it('esconde fechadas por padrão', () => {
    expect(filterTasks(tasks, DEFAULT_FILTERS).map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('mostra fechadas quando pedido', () => {
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, showClosed: true }).map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });

  it('filtra por status sem diferenciar maiúsculas', () => {
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, statusKey: 'em revisão' }).map((t) => t.id)).toEqual(['b']);
  });

  it('filtra por space e por lista', () => {
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, spaceId: 's2' }).map((t) => t.id)).toEqual(['b']);
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, listId: 'l1' }).map((t) => t.id)).toEqual(['a']);
  });

  it('busca ignorando acentos e maiúsculas', () => {
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, query: 'REVISAO orc' }).map((t) => t.id)).toEqual([]);
    expect(filterTasks(tasks, { ...DEFAULT_FILTERS, query: 'REVISAO do orc' }).map((t) => t.id)).toEqual(['a']);
  });
});

describe('sortTasks', () => {
  it('fixa a tarefa com timer no topo, agrupa por tipo e ordena por atualização', () => {
    const tasks = [
      task('closed', CLOSED, { dateUpdated: 900 }),
      task('custom-old', REVIEW, { dateUpdated: 100 }),
      task('open-old', OPEN, { dateUpdated: 100 }),
      task('done', DONE, { dateUpdated: 800 }),
      task('open-new', OPEN, { dateUpdated: 500 }),
      task('running', CLOSED, { dateUpdated: 1 }),
      task('custom-new', REVIEW, { dateUpdated: 700 }),
    ];
    expect(sortTasks(tasks, 'running').map((t) => t.id)).toEqual([
      'running',
      'open-new',
      'open-old',
      'custom-new',
      'custom-old',
      'done',
      'closed',
    ]);
  });
});

describe('visibleTimer', () => {
  const timer = { entryId: 'e', taskId: 'a', taskName: 'A', start: 0 };
  it('mostra o timer de tarefa atribuída', () => {
    expect(visibleTimer(timer, [task('a', OPEN)])).toBe(timer);
  });
  it('ignora timer de tarefa que não está na lista do usuário', () => {
    expect(visibleTimer(timer, [task('b', OPEN)])).toBeNull();
    expect(visibleTimer({ ...timer, taskId: null }, [task('a', OPEN)])).toBeNull();
    expect(visibleTimer(null, [task('a', OPEN)])).toBeNull();
  });
});

describe('statusesForTask', () => {
  it('usa os statuses da lista da tarefa na ordem do ClickUp', () => {
    expect(statusesForTask(task('a', OPEN), { l1: [REVIEW, OPEN] }).map((s) => s.name)).toEqual([
      'a fazer',
      'Em revisão',
    ]);
  });
  it('sem cache da lista, oferece só o status atual', () => {
    expect(statusesForTask(task('a', OPEN), {})).toEqual([OPEN]);
  });
});

describe('facetOptions', () => {
  it('lista spaces e listas únicos em ordem alfabética', () => {
    const tasks = [
      task('a', OPEN, { spaceId: 's2', spaceName: 'Vendas', listId: 'l2', listName: 'Leads' }),
      task('b', OPEN),
      task('c', OPEN),
    ];
    expect(facetOptions(tasks)).toEqual({
      spaces: [
        { id: 's1', name: 'Produto' },
        { id: 's2', name: 'Vendas' },
      ],
      lists: [
        { id: 'l2', name: 'Leads', spaceId: 's2' },
        { id: 'l1', name: 'Sprint', spaceId: 's1' },
      ],
    });
  });

  it('dá nome de reserva a space e lista sem nome, para não aparecerem em branco', () => {
    const tasks = [task('a', OPEN, { spaceId: '99', spaceName: '', listId: '7', listName: ' ' })];
    expect(facetOptions(tasks)).toEqual({
      spaces: [{ id: '99', name: 'Space 99' }],
      lists: [{ id: '7', name: 'Lista 7', spaceId: '99' }],
    });
  });
});
