use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::clickup::models::{ApiStatus, ApiTask, ApiTeam, ApiTimeEntry, ApiUser};
use crate::i18n as t;

pub const DEFAULT_SHORTCUT: &str = "Ctrl+Alt+T";
pub const SHORTCUT_KEY: &str = "shortcut";
pub const AUTOSTART_INIT_KEY: &str = "autostart_initialized";

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: i64,
    pub username: String,
    pub email: String,
    pub color: Option<String>,
    pub timezone: Option<String>,
    pub active_team_id: Option<String>,
    pub active_team_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct NewAccount {
    pub id: i64,
    pub username: String,
    pub email: String,
    pub color: Option<String>,
    pub timezone: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Team {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountSettings {
    pub weekly_hours: f64,
    /// 1 = segunda … 7 = domingo
    pub workdays: Vec<u8>,
    pub show_pill: bool,
}

impl Default for AccountSettings {
    fn default() -> Self {
        Self {
            weekly_hours: 40.0,
            workdays: vec![1, 2, 3, 4, 5],
            show_pill: true,
        }
    }
}

impl AccountSettings {
    pub fn validate(&self) -> Result<(), String> {
        if !(1.0..=168.0).contains(&self.weekly_hours) {
            return Err(t::ERR_WEEKLY_HOURS.into());
        }
        if self.workdays.is_empty() || self.workdays.iter().any(|d| !(1..=7).contains(d)) {
            return Err(t::ERR_WORKDAYS.into());
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub shortcut: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Status {
    pub name: String,
    pub color: Option<String>,
    pub kind: String,
    pub orderindex: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub name: String,
    pub url: String,
    pub status: Status,
    pub list_id: String,
    pub list_name: String,
    pub space_id: String,
    pub space_name: String,
    pub date_updated: i64,
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeEntry {
    pub id: String,
    pub task_id: Option<String>,
    pub start: i64,
    pub end: Option<i64>,
    pub duration: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentTimer {
    pub entry_id: String,
    pub task_id: Option<String>,
    pub task_name: Option<String>,
    pub start: i64,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct SyncState {
    pub current: Option<CurrentTimer>,
    pub last_task_id: Option<String>,
    pub last_sync_at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub accounts: Vec<Account>,
    pub active_account: Option<Account>,
    pub teams: Vec<Team>,
    pub settings: AccountSettings,
    pub app_settings: AppSettings,
    pub tasks: Vec<Task>,
    pub list_statuses: HashMap<String, Vec<Status>>,
    pub time_entries: Vec<TimeEntry>,
    pub current_timer: Option<CurrentTimer>,
    pub last_task_id: Option<String>,
    pub online: bool,
    pub syncing: bool,
    pub last_sync_at: Option<i64>,
    pub last_error: Option<String>,
}

impl Snapshot {
    /// Timer só conta para a UI se a tarefa estiver entre as atribuídas ao usuário.
    pub fn visible_timer(&self) -> Option<&CurrentTimer> {
        let timer = self.current_timer.as_ref()?;
        let task_id = timer.task_id.as_ref()?;
        self.tasks.iter().any(|t| &t.id == task_id).then_some(timer)
    }
}

impl From<&ApiStatus> for Status {
    fn from(s: &ApiStatus) -> Self {
        Self {
            name: s.status.clone(),
            color: s.color.clone(),
            kind: s.kind.clone(),
            orderindex: s.orderindex.unwrap_or(0),
        }
    }
}

impl From<&ApiUser> for NewAccount {
    fn from(u: &ApiUser) -> Self {
        Self {
            id: u.id,
            username: u.username.clone().unwrap_or_default(),
            email: u.email.clone().unwrap_or_default(),
            color: u.color.clone(),
            timezone: u.timezone.clone(),
        }
    }
}

impl From<&ApiTeam> for Team {
    fn from(t: &ApiTeam) -> Self {
        Self {
            id: t.id.clone(),
            name: t.name.clone(),
        }
    }
}

impl Task {
    pub fn from_api(t: &ApiTask, space_name: &str) -> Self {
        Self {
            id: t.id.clone(),
            name: t.name.clone(),
            url: t.url.clone(),
            status: Status::from(&t.status),
            list_id: t.list.id.clone(),
            list_name: t.list.name.clone().unwrap_or_default(),
            space_id: t.space.id.clone(),
            space_name: space_name.to_string(),
            date_updated: t.date_updated,
            parent_id: t.parent.clone(),
        }
    }
}

impl From<&ApiTimeEntry> for TimeEntry {
    fn from(e: &ApiTimeEntry) -> Self {
        let end = e
            .end
            .or_else(|| (e.duration >= 0).then(|| e.start + e.duration));
        Self {
            id: e.id.clone(),
            task_id: e.task_id(),
            start: e.start,
            end,
            duration: e.duration,
        }
    }
}

impl From<&ApiTimeEntry> for CurrentTimer {
    fn from(e: &ApiTimeEntry) -> Self {
        Self {
            entry_id: e.id.clone(),
            task_id: e.task_id(),
            task_name: e.task_name(),
            start: e.start,
        }
    }
}

pub fn format_hm(secs: i64) -> String {
    let secs = secs.max(0);
    format!("{}:{:02}", secs / 3600, (secs % 3600) / 60)
}

pub fn truncate_chars(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let cut: String = s.chars().take(max.saturating_sub(1)).collect();
    format!("{cut}…")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn task(id: &str) -> Task {
        Task {
            id: id.into(),
            name: id.into(),
            url: String::new(),
            status: Status {
                name: "a fazer".into(),
                color: None,
                kind: "open".into(),
                orderindex: 0,
            },
            list_id: "l1".into(),
            list_name: String::new(),
            space_id: "s1".into(),
            space_name: String::new(),
            date_updated: 0,
            parent_id: None,
        }
    }

    fn snapshot(tasks: Vec<Task>, timer: Option<CurrentTimer>) -> Snapshot {
        Snapshot {
            accounts: vec![],
            active_account: None,
            teams: vec![],
            settings: AccountSettings::default(),
            app_settings: AppSettings {
                shortcut: DEFAULT_SHORTCUT.into(),
            },
            tasks,
            list_statuses: HashMap::new(),
            time_entries: vec![],
            current_timer: timer,
            last_task_id: None,
            online: true,
            syncing: false,
            last_sync_at: None,
            last_error: None,
        }
    }

    fn timer(task_id: Option<&str>) -> CurrentTimer {
        CurrentTimer {
            entry_id: "e".into(),
            task_id: task_id.map(Into::into),
            task_name: None,
            start: 0,
        }
    }

    #[test]
    fn visible_timer_only_for_assigned_tasks() {
        assert!(snapshot(vec![task("a")], Some(timer(Some("a"))))
            .visible_timer()
            .is_some());
        assert!(snapshot(vec![task("a")], Some(timer(Some("b"))))
            .visible_timer()
            .is_none());
        assert!(snapshot(vec![task("a")], Some(timer(None)))
            .visible_timer()
            .is_none());
        assert!(snapshot(vec![task("a")], None).visible_timer().is_none());
    }

    #[test]
    fn formats_hours_and_minutes() {
        assert_eq!(format_hm(0), "0:00");
        assert_eq!(format_hm(3900), "1:05");
        assert_eq!(format_hm(-10), "0:00");
    }

    #[test]
    fn truncates_by_chars() {
        assert_eq!(truncate_chars("revisão", 10), "revisão");
        assert_eq!(truncate_chars("revisão do fluxo", 8), "revisão…");
    }

    #[test]
    fn validates_settings() {
        assert!(AccountSettings::default().validate().is_ok());
        assert!(AccountSettings {
            weekly_hours: 0.0,
            ..Default::default()
        }
        .validate()
        .is_err());
        assert!(AccountSettings {
            workdays: vec![],
            ..Default::default()
        }
        .validate()
        .is_err());
        assert!(AccountSettings {
            workdays: vec![8],
            ..Default::default()
        }
        .validate()
        .is_err());
    }

    #[test]
    fn finished_entry_gets_end_from_duration() {
        let api: ApiTimeEntry = serde_json::from_value(serde_json::json!({
            "id": "e", "start": "1000", "duration": "500"
        }))
        .unwrap();
        assert_eq!(TimeEntry::from(&api).end, Some(1500));
        let running: ApiTimeEntry = serde_json::from_value(serde_json::json!({
            "id": "r", "start": "1000", "duration": "-500"
        }))
        .unwrap();
        assert_eq!(TimeEntry::from(&running).end, None);
    }
}
