export type ScreenView = 'login' | 'tasks' | 'pill';

export type TaskStatus = 'A fazer' | 'Em andamento' | 'Em revisão' | 'Concluído';

export type TaskFilter = 'all' | 'Em andamento' | 'A fazer' | 'Em revisão';

export type WorkdayKey = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';

export interface PulseTask {
  id: string;
  cuId: string;
  title: string;
  list: string;
  seconds: number;
  status: TaskStatus;
}

export interface StatusMeta {
  value: TaskStatus;
  idSuffix: string;
  dotClass: string;
  chipClass: string;
}

export interface PersistedState {
  connected: boolean;
  authMethod: 'oauth' | 'token';
  workspaceName: string;
  weeklyHours: number;
  workdays: WorkdayKey[];
  tasks: PulseTask[];
  activeTaskId: string;
  isRunning: boolean;
  showFloatingPill: boolean;
}
