import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { AccountSettings, Snapshot } from './types';

export const api = {
  getSnapshot: () => invoke<Snapshot>('get_snapshot'),
  loginWithToken: (token: string) => invoke<void>('login_with_token', { token }),
  selectTeam: (teamId: string) => invoke<void>('select_team', { teamId }),
  switchAccount: (accountId: number) => invoke<void>('switch_account', { accountId }),
  removeAccount: (accountId: number) => invoke<void>('remove_account', { accountId }),
  syncNow: () => invoke<void>('sync_now'),
  startTimer: (taskId: string) => invoke<void>('start_timer', { taskId }),
  stopTimer: () => invoke<void>('stop_timer'),
  resumeTimer: () => invoke<void>('resume_timer'),
  setTaskStatus: (taskId: string, status: string) => invoke<void>('set_task_status', { taskId, status }),
  updateSettings: (settings: AccountSettings) => invoke<void>('update_settings', { settings }),
  setShortcut: (shortcut: string) => invoke<void>('set_shortcut', { shortcut }),
  showMainWindow: () => invoke<void>('show_main_window'),
};

export function onSnapshot(cb: (snapshot: Snapshot) => void): Promise<UnlistenFn> {
  return listen<Snapshot>('snapshot', (event) => cb(event.payload));
}
