use std::collections::{HashMap, HashSet};

use rusqlite::{params, OptionalExtension, Row};

use super::Store;
use crate::domain::{CurrentTimer, Status, SyncState, Task, TimeEntry};

const TASK_COLS: &str = "id, name, url, status, status_color, status_type, status_orderindex,
  list_id, list_name, space_id, space_name, date_updated, parent_id";

fn row_to_task(r: &Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: r.get(0)?,
        name: r.get(1)?,
        url: r.get(2)?,
        status: Status {
            name: r.get(3)?,
            color: r.get(4)?,
            kind: r.get(5)?,
            orderindex: r.get(6)?,
        },
        list_id: r.get(7)?,
        list_name: r.get(8)?,
        space_id: r.get(9)?,
        space_name: r.get(10)?,
        date_updated: r.get(11)?,
        parent_id: r.get(12)?,
    })
}

impl Store {
    pub fn replace_tasks(
        &self,
        account_id: i64,
        team_id: &str,
        tasks: &[Task],
    ) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "DELETE FROM tasks WHERE account_id = ?1 AND team_id = ?2",
            params![account_id, team_id],
        )?;
        for t in tasks {
            tx.execute(
                &format!(
                    "INSERT INTO tasks (account_id, team_id, {TASK_COLS})
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)"
                ),
                params![
                    account_id,
                    team_id,
                    t.id,
                    t.name,
                    t.url,
                    t.status.name,
                    t.status.color,
                    t.status.kind,
                    t.status.orderindex,
                    t.list_id,
                    t.list_name,
                    t.space_id,
                    t.space_name,
                    t.date_updated,
                    t.parent_id
                ],
            )?;
        }
        tx.commit()
    }

    pub fn tasks(&self, account_id: i64, team_id: &str) -> rusqlite::Result<Vec<Task>> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {TASK_COLS} FROM tasks WHERE account_id = ?1 AND team_id = ?2"
        ))?;
        let rows = stmt.query_map(params![account_id, team_id], row_to_task)?;
        rows.collect()
    }

    pub fn update_task_status(
        &self,
        account_id: i64,
        team_id: &str,
        task_id: &str,
        status: &Status,
        date_updated: i64,
    ) -> rusqlite::Result<()> {
        self.conn.execute(
            "UPDATE tasks SET status = ?4, status_color = ?5, status_type = ?6, status_orderindex = ?7,
               date_updated = ?8
             WHERE account_id = ?1 AND team_id = ?2 AND id = ?3",
            params![
                account_id, team_id, task_id, status.name, status.color, status.kind,
                status.orderindex, date_updated
            ],
        )?;
        Ok(())
    }

    pub fn replace_list_statuses(
        &self,
        account_id: i64,
        list_id: &str,
        statuses: &[Status],
    ) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "DELETE FROM list_statuses WHERE account_id = ?1 AND list_id = ?2",
            params![account_id, list_id],
        )?;
        for s in statuses {
            tx.execute(
                "INSERT OR REPLACE INTO list_statuses (account_id, list_id, name, color, type, orderindex)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![account_id, list_id, s.name, s.color, s.kind, s.orderindex],
            )?;
        }
        tx.commit()
    }

    pub fn list_statuses(&self, account_id: i64) -> rusqlite::Result<HashMap<String, Vec<Status>>> {
        let mut stmt = self.conn.prepare(
            "SELECT list_id, name, color, type, orderindex FROM list_statuses
             WHERE account_id = ?1 ORDER BY list_id, orderindex",
        )?;
        let rows = stmt.query_map(params![account_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                Status {
                    name: r.get(1)?,
                    color: r.get(2)?,
                    kind: r.get(3)?,
                    orderindex: r.get(4)?,
                },
            ))
        })?;
        let mut map: HashMap<String, Vec<Status>> = HashMap::new();
        for row in rows {
            let (list_id, status) = row?;
            map.entry(list_id).or_default().push(status);
        }
        Ok(map)
    }

    pub fn known_list_ids(&self, account_id: i64) -> rusqlite::Result<HashSet<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT DISTINCT list_id FROM list_statuses WHERE account_id = ?1")?;
        let rows = stmt.query_map(params![account_id], |r| r.get::<_, String>(0))?;
        rows.collect()
    }

    pub fn replace_time_entries(
        &self,
        account_id: i64,
        team_id: &str,
        entries: &[TimeEntry],
    ) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "DELETE FROM time_entries WHERE account_id = ?1 AND team_id = ?2",
            params![account_id, team_id],
        )?;
        for e in entries {
            tx.execute(
                "INSERT OR REPLACE INTO time_entries (account_id, team_id, id, task_id, start, \"end\", duration)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![account_id, team_id, e.id, e.task_id, e.start, e.end, e.duration],
            )?;
        }
        tx.commit()
    }

    pub fn time_entries(&self, account_id: i64, team_id: &str) -> rusqlite::Result<Vec<TimeEntry>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, task_id, start, \"end\", duration FROM time_entries
             WHERE account_id = ?1 AND team_id = ?2 ORDER BY start",
        )?;
        let rows = stmt.query_map(params![account_id, team_id], |r| {
            Ok(TimeEntry {
                id: r.get(0)?,
                task_id: r.get(1)?,
                start: r.get(2)?,
                end: r.get(3)?,
                duration: r.get(4)?,
            })
        })?;
        rows.collect()
    }

    fn ensure_sync_row(&self, account_id: i64, team_id: &str) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT OR IGNORE INTO sync_state (account_id, team_id) VALUES (?1, ?2)",
            params![account_id, team_id],
        )?;
        Ok(())
    }

    /// Ao limpar o timer, a tarefa que estava rodando vira `last_task_id` (usada por "Retomar"),
    /// mas só se ela estiver nas tarefas do usuário (nunca uma tarefa alheia).
    pub fn set_current_timer(
        &self,
        account_id: i64,
        team_id: &str,
        timer: Option<&CurrentTimer>,
    ) -> rusqlite::Result<()> {
        self.ensure_sync_row(account_id, team_id)?;
        match timer {
            Some(t) => self.conn.execute(
                "UPDATE sync_state SET current_entry_id = ?3, current_task_id = ?4, current_task_name = ?5,
                   current_start = ?6, last_task_id = CASE WHEN ?4 IN (SELECT id FROM tasks WHERE account_id = ?1 AND team_id = ?2)
                     THEN ?4 ELSE last_task_id END
                 WHERE account_id = ?1 AND team_id = ?2",
                params![account_id, team_id, t.entry_id, t.task_id, t.task_name, t.start],
            )?,
            None => self.conn.execute(
                "UPDATE sync_state SET last_task_id = CASE WHEN current_task_id IN (SELECT id FROM tasks WHERE account_id = ?1 AND team_id = ?2)
                     THEN current_task_id ELSE last_task_id END,
                   current_entry_id = NULL, current_task_id = NULL, current_task_name = NULL, current_start = NULL
                 WHERE account_id = ?1 AND team_id = ?2",
                params![account_id, team_id],
            )?,
        };
        Ok(())
    }

    pub fn sync_state(&self, account_id: i64, team_id: &str) -> rusqlite::Result<SyncState> {
        let found = self
            .conn
            .query_row(
                "SELECT current_entry_id, current_task_id, current_task_name, current_start, last_task_id, last_sync_at
                 FROM sync_state WHERE account_id = ?1 AND team_id = ?2",
                params![account_id, team_id],
                |r| {
                    let entry_id: Option<String> = r.get(0)?;
                    let start: Option<i64> = r.get(3)?;
                    let current = match (entry_id, start) {
                        (Some(entry_id), Some(start)) => Some(CurrentTimer {
                            entry_id,
                            task_id: r.get(1)?,
                            task_name: r.get(2)?,
                            start,
                        }),
                        _ => None,
                    };
                    Ok(SyncState { current, last_task_id: r.get(4)?, last_sync_at: r.get(5)? })
                },
            )
            .optional()?;
        Ok(found.unwrap_or_default())
    }

    pub fn set_last_sync(&self, account_id: i64, team_id: &str, at: i64) -> rusqlite::Result<()> {
        self.ensure_sync_row(account_id, team_id)?;
        self.conn.execute(
            "UPDATE sync_state SET last_sync_at = ?3 WHERE account_id = ?1 AND team_id = ?2",
            params![account_id, team_id, at],
        )?;
        Ok(())
    }
}
