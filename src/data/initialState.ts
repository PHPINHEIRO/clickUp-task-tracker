import { PersistedState, PulseTask, StatusMeta, WorkdayKey } from '../types';

export const STATUS_OPTIONS: StatusMeta[] = [
  {
    value: 'A fazer',
    idSuffix: 'todo',
    dotClass: 'bg-outline',
    chipClass: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
  },
  {
    value: 'Em andamento',
    idSuffix: 'progress',
    dotClass: 'bg-on-secondary',
    chipClass: 'bg-secondary text-on-secondary border-secondary',
  },
  {
    value: 'Em revisão',
    idSuffix: 'review',
    dotClass: 'bg-tertiary',
    chipClass: 'bg-tertiary-container text-on-tertiary-container border-tertiary',
  },
  {
    value: 'Concluído',
    idSuffix: 'done',
    dotClass: 'bg-on-success-container',
    chipClass: 'bg-success-container text-on-success-container border-success',
  },
];

export const WORKDAY_OPTIONS: { key: WorkdayKey; label: string }[] = [
  { key: 'seg', label: 'Seg' },
  { key: 'ter', label: 'Ter' },
  { key: 'qua', label: 'Qua' },
  { key: 'qui', label: 'Qui' },
  { key: 'sex', label: 'Sex' },
  { key: 'sab', label: 'Sáb' },
  { key: 'dom', label: 'Dom' },
];

export const INITIAL_TASKS: PulseTask[] = [
  {
    id: 't1',
    cuId: '86a4k9m2p',
    title: 'Revisar fluxo OAuth2',
    list: 'Produto Core • Sprint 14',
    seconds: 2535,
    status: 'Em andamento',
  },
  {
    id: 't2',
    cuId: '86a4k9m7q',
    title: 'Ajustar endpoint de webhook',
    list: 'Integrações • API v2',
    seconds: 4500,
    status: 'Em andamento',
  },
  {
    id: 't3',
    cuId: '86a4k9n1r',
    title: 'Atualizar copy do onboarding',
    list: 'Growth • Q4',
    seconds: 1720,
    status: 'Em revisão',
  },
  {
    id: 't4',
    cuId: '86a4k9n4w',
    title: 'Corrigir ícone na bandeja do Windows',
    list: 'Desktop App',
    seconds: 0,
    status: 'A fazer',
  },
  {
    id: 't5',
    cuId: '86a4k9p0x',
    title: 'Validar refresh de API token',
    list: 'Segurança',
    seconds: 1145,
    status: 'Concluído',
  },
];

export const WEEK_PREVIOUS_DAYS_SECONDS = 15 * 3600 + 45 * 60;

export const DEFAULT_STATE: PersistedState = {
  connected: false,
  authMethod: 'oauth',
  workspaceName: 'Studio Produto BR',
  weeklyHours: 40,
  workdays: ['seg', 'ter', 'qua', 'qui', 'sex'],
  tasks: INITIAL_TASKS,
  activeTaskId: 't1',
  isRunning: true,
  showFloatingPill: true,
};

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = String(Math.floor(safe / 3600)).padStart(2, '0');
  const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
}

export function formatGoalHours(hours: number): string {
  if (Number.isInteger(hours)) {
    return `${String(hours).padStart(2, '0')}h`;
  }
  return `${hours.toFixed(1).replace('.', ',')}h`;
}

export function getStatusMeta(status: string): StatusMeta {
  return STATUS_OPTIONS.find((item) => item.value === status) ?? STATUS_OPTIONS[0];
}
