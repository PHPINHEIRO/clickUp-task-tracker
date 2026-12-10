export interface Account { id: number; username: string; email: string; color: string | null; timezone: string | null; activeTeamId: string | null; activeTeamName: string | null }
export interface Team { id: string; name: string }
export interface AccountSettings { weeklyHours: number; workdays: number[]; showPill: boolean } // workdays: 1=seg … 7=dom
export interface AppSettings { shortcut: string }
export interface Status { name: string; color: string | null; kind: string; orderindex: number }
export interface Task { id: string; name: string; url: string; status: Status; listId: string; listName: string; spaceId: string; spaceName: string; dateUpdated: number; parentId: string | null }
export interface TimeEntry { id: string; taskId: string | null; start: number; end: number | null; duration: number }
export interface CurrentTimer { entryId: string; taskId: string | null; taskName: string | null; start: number }
export interface Snapshot { accounts: Account[]; activeAccount: Account | null; teams: Team[]; settings: AccountSettings; appSettings: AppSettings; tasks: Task[]; listStatuses: Record<string, Status[]>; timeEntries: TimeEntry[]; currentTimer: CurrentTimer | null; lastTaskId: string | null; online: boolean; syncing: boolean; lastSyncAt: number | null; lastError: string | null }
export type Runner = (fn: () => Promise<unknown>) => Promise<boolean>;
