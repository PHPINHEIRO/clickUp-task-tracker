use rusqlite::{params, OptionalExtension, Row};

use super::Store;
use crate::domain::{Account, AccountSettings, NewAccount, Team};

const ACCOUNT_SELECT: &str =
    "SELECT a.id, a.username, a.email, a.color, a.timezone, a.active_team_id, t.name
     FROM accounts a
     LEFT JOIN teams t ON t.account_id = a.id AND t.id = a.active_team_id";

const ACCOUNT_TABLES: &[&str] = &[
    "teams",
    "account_settings",
    "tasks",
    "list_statuses",
    "time_entries",
    "sync_state",
];

fn row_to_account(r: &Row) -> rusqlite::Result<Account> {
    Ok(Account {
        id: r.get(0)?,
        username: r.get(1)?,
        email: r.get(2)?,
        color: r.get(3)?,
        timezone: r.get(4)?,
        active_team_id: r.get(5)?,
        active_team_name: r.get(6)?,
    })
}

fn parse_workdays(csv: &str) -> Vec<u8> {
    csv.split(',')
        .filter_map(|d| d.trim().parse::<u8>().ok())
        .filter(|d| (1..=7).contains(d))
        .collect()
}

impl Store {
    pub fn upsert_account(&self, a: &NewAccount) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO accounts (id, username, email, color, timezone) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET username = excluded.username, email = excluded.email,
               color = excluded.color, timezone = excluded.timezone",
            params![a.id, a.username, a.email, a.color, a.timezone],
        )?;
        self.conn.execute(
            "INSERT OR IGNORE INTO account_settings (account_id) VALUES (?1)",
            params![a.id],
        )?;
        Ok(())
    }

    pub fn set_active_account(&self, id: i64) -> rusqlite::Result<()> {
        self.conn.execute(
            "UPDATE accounts SET is_active = CASE WHEN id = ?1 THEN 1 ELSE 0 END",
            params![id],
        )?;
        Ok(())
    }

    pub fn active_account(&self) -> rusqlite::Result<Option<Account>> {
        self.conn
            .query_row(
                &format!("{ACCOUNT_SELECT} WHERE a.is_active = 1"),
                [],
                row_to_account,
            )
            .optional()
    }

    pub fn list_accounts(&self) -> rusqlite::Result<Vec<Account>> {
        let mut stmt = self
            .conn
            .prepare(&format!("{ACCOUNT_SELECT} ORDER BY a.username"))?;
        let rows = stmt.query_map([], row_to_account)?;
        rows.collect()
    }

    pub fn account_exists(&self, id: i64) -> rusqlite::Result<bool> {
        self.conn
            .query_row("SELECT 1 FROM accounts WHERE id = ?1", params![id], |_| {
                Ok(())
            })
            .optional()
            .map(|found| found.is_some())
    }

    pub fn remove_account(&self, id: i64) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        for table in ACCOUNT_TABLES {
            tx.execute(
                &format!("DELETE FROM {table} WHERE account_id = ?1"),
                params![id],
            )?;
        }
        tx.execute("DELETE FROM accounts WHERE id = ?1", params![id])?;
        tx.commit()
    }

    pub fn replace_teams(&self, account_id: i64, teams: &[Team]) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "DELETE FROM teams WHERE account_id = ?1",
            params![account_id],
        )?;
        for t in teams {
            tx.execute(
                "INSERT INTO teams (account_id, id, name) VALUES (?1, ?2, ?3)",
                params![account_id, t.id, t.name],
            )?;
        }
        tx.execute(
            "UPDATE accounts SET active_team_id = NULL
             WHERE id = ?1 AND active_team_id IS NOT NULL
               AND active_team_id NOT IN (SELECT id FROM teams WHERE account_id = ?1)",
            params![account_id],
        )?;
        tx.commit()
    }

    pub fn teams(&self, account_id: i64) -> rusqlite::Result<Vec<Team>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name FROM teams WHERE account_id = ?1 ORDER BY name")?;
        let rows = stmt.query_map(params![account_id], |r| {
            Ok(Team {
                id: r.get(0)?,
                name: r.get(1)?,
            })
        })?;
        rows.collect()
    }

    /// Retorna `false` se o team não pertence à conta.
    pub fn set_active_team(&self, account_id: i64, team_id: &str) -> rusqlite::Result<bool> {
        let changed = self.conn.execute(
            "UPDATE accounts SET active_team_id = ?2
             WHERE id = ?1 AND EXISTS (SELECT 1 FROM teams WHERE account_id = ?1 AND id = ?2)",
            params![account_id, team_id],
        )?;
        Ok(changed == 1)
    }

    pub fn account_settings(&self, account_id: i64) -> rusqlite::Result<AccountSettings> {
        let found = self
            .conn
            .query_row(
                "SELECT weekly_hours, workdays, show_pill FROM account_settings WHERE account_id = ?1",
                params![account_id],
                |r| {
                    let csv: String = r.get(1)?;
                    Ok(AccountSettings {
                        weekly_hours: r.get(0)?,
                        workdays: parse_workdays(&csv),
                        show_pill: r.get::<_, i64>(2)? != 0,
                    })
                },
            )
            .optional()?;
        Ok(found.unwrap_or_default())
    }

    pub fn save_account_settings(
        &self,
        account_id: i64,
        s: &AccountSettings,
    ) -> rusqlite::Result<()> {
        let csv = s
            .workdays
            .iter()
            .map(u8::to_string)
            .collect::<Vec<_>>()
            .join(",");
        self.conn.execute(
            "INSERT INTO account_settings (account_id, weekly_hours, workdays, show_pill) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(account_id) DO UPDATE SET weekly_hours = excluded.weekly_hours,
               workdays = excluded.workdays, show_pill = excluded.show_pill",
            params![account_id, s.weekly_hours, csv, s.show_pill as i64],
        )?;
        Ok(())
    }

    pub fn app_setting(&self, key: &str) -> rusqlite::Result<Option<String>> {
        self.conn
            .query_row(
                "SELECT value FROM app_settings WHERE key = ?1",
                params![key],
                |r| r.get(0),
            )
            .optional()
    }

    pub fn set_app_setting(&self, key: &str, value: &str) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }
}
