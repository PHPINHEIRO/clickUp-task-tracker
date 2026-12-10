CREATE TABLE accounts (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  color TEXT,
  timezone TEXT,
  active_team_id TEXT,
  is_active INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE teams (
  account_id INTEGER NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (account_id, id)
);

CREATE TABLE account_settings (
  account_id INTEGER PRIMARY KEY,
  weekly_hours REAL NOT NULL DEFAULT 40,
  workdays TEXT NOT NULL DEFAULT '1,2,3,4,5',
  show_pill INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE tasks (
  account_id INTEGER NOT NULL,
  team_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  status TEXT NOT NULL,
  status_color TEXT,
  status_type TEXT NOT NULL,
  status_orderindex INTEGER NOT NULL,
  list_id TEXT NOT NULL,
  list_name TEXT NOT NULL,
  space_id TEXT NOT NULL,
  space_name TEXT NOT NULL,
  date_updated INTEGER NOT NULL,
  parent_id TEXT,
  PRIMARY KEY (account_id, team_id, id)
);

CREATE TABLE list_statuses (
  account_id INTEGER NOT NULL,
  list_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT,
  type TEXT NOT NULL,
  orderindex INTEGER NOT NULL,
  PRIMARY KEY (account_id, list_id, name)
);

CREATE TABLE time_entries (
  account_id INTEGER NOT NULL,
  team_id TEXT NOT NULL,
  id TEXT NOT NULL,
  task_id TEXT,
  start INTEGER NOT NULL,
  "end" INTEGER,
  duration INTEGER NOT NULL,
  PRIMARY KEY (account_id, team_id, id)
);

CREATE TABLE sync_state (
  account_id INTEGER NOT NULL,
  team_id TEXT NOT NULL,
  last_sync_at INTEGER,
  current_entry_id TEXT,
  current_task_id TEXT,
  current_task_name TEXT,
  current_start INTEGER,
  last_task_id TEXT,
  PRIMARY KEY (account_id, team_id)
);
