use super::Store;
use crate::domain::*;

fn account(id: i64) -> NewAccount {
    NewAccount {
        id,
        username: format!("user{id}"),
        email: format!("u{id}@ex.com"),
        color: None,
        timezone: Some("America/Sao_Paulo".into()),
    }
}

fn team(id: &str, name: &str) -> Team {
    Team {
        id: id.into(),
        name: name.into(),
    }
}

fn status(name: &str, kind: &str, orderindex: i64) -> Status {
    Status {
        name: name.into(),
        color: Some("#87909e".into()),
        kind: kind.into(),
        orderindex,
    }
}

fn task(id: &str) -> Task {
    Task {
        id: id.into(),
        name: format!("Tarefa {id}"),
        url: format!("https://app.clickup.com/t/{id}"),
        status: status("a fazer", "open", 0),
        list_id: "l1".into(),
        list_name: "Sprint".into(),
        space_id: "s1".into(),
        space_name: "Produto".into(),
        date_updated: 1,
        parent_id: None,
    }
}

fn timer(entry: &str, task_id: &str) -> CurrentTimer {
    CurrentTimer {
        entry_id: entry.into(),
        task_id: Some(task_id.into()),
        task_name: None,
        start: 10,
    }
}

#[test]
fn migrations_are_idempotent_on_disk() {
    let path = std::env::temp_dir().join(format!("cutt-store-{}.sqlite3", std::process::id()));
    let _ = std::fs::remove_file(&path);
    {
        let s = Store::open(&path).unwrap();
        s.set_app_setting("k", "v").unwrap();
    }
    let s = Store::open(&path).unwrap();
    assert_eq!(s.app_setting("k").unwrap().as_deref(), Some("v"));
    let version: i64 = s
        .conn
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .unwrap();
    assert_eq!(version, 1);
    drop(s);
    std::fs::remove_file(&path).unwrap();
}

#[test]
fn active_account_and_team() {
    let s = Store::in_memory().unwrap();
    s.upsert_account(&account(1)).unwrap();
    s.upsert_account(&account(2)).unwrap();
    s.replace_teams(1, &[team("t1", "Studio")]).unwrap();
    assert!(s.active_account().unwrap().is_none());

    s.set_active_account(1).unwrap();
    assert!(!s.set_active_team(1, "desconhecido").unwrap());
    assert!(s.set_active_team(1, "t1").unwrap());
    let a = s.active_account().unwrap().unwrap();
    assert_eq!(a.id, 1);
    assert_eq!(a.active_team_name.as_deref(), Some("Studio"));

    s.set_active_account(2).unwrap();
    assert_eq!(s.active_account().unwrap().unwrap().id, 2);
    assert_eq!(s.list_accounts().unwrap().len(), 2);
}

#[test]
fn replace_teams_clears_vanished_active_team() {
    let s = Store::in_memory().unwrap();
    s.upsert_account(&account(1)).unwrap();
    s.set_active_account(1).unwrap();
    s.replace_teams(1, &[team("t1", "Studio")]).unwrap();
    s.set_active_team(1, "t1").unwrap();
    s.replace_teams(1, &[team("t2", "Outro")]).unwrap();
    assert_eq!(s.active_account().unwrap().unwrap().active_team_id, None);
}

#[test]
fn settings_default_then_saved() {
    let s = Store::in_memory().unwrap();
    s.upsert_account(&account(1)).unwrap();
    assert_eq!(s.account_settings(1).unwrap(), AccountSettings::default());
    let custom = AccountSettings {
        weekly_hours: 30.0,
        workdays: vec![1, 3, 5],
        show_pill: false,
    };
    s.save_account_settings(1, &custom).unwrap();
    assert_eq!(s.account_settings(1).unwrap(), custom);
}

#[test]
fn replace_tasks_drops_old_rows_and_updates_status() {
    let s = Store::in_memory().unwrap();
    s.replace_tasks(1, "t1", &[task("a"), task("b")]).unwrap();
    s.replace_tasks(1, "t1", &[task("b")]).unwrap();
    let tasks = s.tasks(1, "t1").unwrap();
    assert_eq!(tasks.len(), 1);
    assert_eq!(tasks[0], task("b"));

    let review = status("em revisão", "custom", 1);
    s.update_task_status(1, "t1", "b", &review, 99).unwrap();
    let updated = &s.tasks(1, "t1").unwrap()[0];
    assert_eq!(updated.status, review);
    assert_eq!(updated.date_updated, 99);
}

#[test]
fn list_statuses_are_ordered_and_tracked() {
    let s = Store::in_memory().unwrap();
    s.replace_list_statuses(1, "l1", &[status("b", "custom", 1), status("a", "open", 0)])
        .unwrap();
    let map = s.list_statuses(1).unwrap();
    let names: Vec<_> = map["l1"].iter().map(|st| st.name.as_str()).collect();
    assert_eq!(names, ["a", "b"]);
    assert!(s.known_list_ids(1).unwrap().contains("l1"));
}

#[test]
fn time_entries_roundtrip() {
    let s = Store::in_memory().unwrap();
    let e = TimeEntry {
        id: "e1".into(),
        task_id: Some("a".into()),
        start: 1,
        end: Some(5),
        duration: 4,
    };
    s.replace_time_entries(1, "t1", std::slice::from_ref(&e))
        .unwrap();
    assert_eq!(s.time_entries(1, "t1").unwrap(), vec![e]);
}

#[test]
fn clearing_current_timer_keeps_last_task() {
    let s = Store::in_memory().unwrap();
    s.replace_tasks(1, "t1", &[task("a")]).unwrap();
    s.set_current_timer(1, "t1", Some(&timer("e1", "a")))
        .unwrap();
    assert_eq!(
        s.sync_state(1, "t1").unwrap().current,
        Some(timer("e1", "a"))
    );
    s.set_current_timer(1, "t1", None).unwrap();
    let st = s.sync_state(1, "t1").unwrap();
    assert_eq!(st.current, None);
    assert_eq!(st.last_task_id.as_deref(), Some("a"));
    s.set_last_sync(1, "t1", 1234).unwrap();
    assert_eq!(s.sync_state(1, "t1").unwrap().last_sync_at, Some(1234));
}

#[test]
fn last_task_is_only_recorded_for_cached_tasks() {
    let s = Store::in_memory().unwrap();
    s.replace_tasks(1, "t1", &[task("a")]).unwrap();
    s.set_current_timer(1, "t1", Some(&timer("e1", "alheia")))
        .unwrap();
    assert_eq!(s.sync_state(1, "t1").unwrap().last_task_id, None);
    s.set_current_timer(1, "t1", None).unwrap();
    assert_eq!(s.sync_state(1, "t1").unwrap().last_task_id, None);
    s.set_current_timer(1, "t1", Some(&timer("e2", "a")))
        .unwrap();
    s.set_current_timer(1, "t1", Some(&timer("e3", "alheia")))
        .unwrap();
    s.set_current_timer(1, "t1", None).unwrap();
    assert_eq!(
        s.sync_state(1, "t1").unwrap().last_task_id.as_deref(),
        Some("a")
    );
}

#[test]
fn remove_account_deletes_its_cache() {
    let s = Store::in_memory().unwrap();
    s.upsert_account(&account(1)).unwrap();
    s.set_active_account(1).unwrap();
    s.replace_tasks(1, "t1", &[task("a")]).unwrap();
    s.set_current_timer(1, "t1", Some(&timer("e1", "a")))
        .unwrap();
    s.remove_account(1).unwrap();
    assert!(s.list_accounts().unwrap().is_empty());
    assert!(s.tasks(1, "t1").unwrap().is_empty());
    assert_eq!(s.sync_state(1, "t1").unwrap(), SyncState::default());
}
