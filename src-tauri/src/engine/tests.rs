use serde_json::{json, Value};
use wiremock::matchers::{body_json, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::Engine;
use crate::clickup::error::ApiError;
use crate::domain::AccountSettings;
use crate::error::AppError;
use crate::secrets::MemorySecretStore;
use crate::store::Store;

fn task(id: &str, status: &str, kind: &str) -> Value {
    json!({
        "id": id,
        "name": format!("Tarefa {id}"),
        "status": { "status": status, "color": "#87909e", "type": kind, "orderindex": 0 },
        "date_updated": "1000",
        "url": format!("https://app.clickup.com/t/{id}"),
        "list": { "id": "l1", "name": "Sprint" },
        "space": { "id": "s1" },
        "parent": null
    })
}

fn ok(body: Value) -> ResponseTemplate {
    ResponseTemplate::new(200).set_body_json(body)
}

async fn mount_login(server: &MockServer, teams: Value) {
    Mock::given(method("GET"))
        .and(path("/user"))
        .respond_with(ok(json!({ "user": { "id": 42, "username": "Ana", "email": "ana@ex.com", "timezone": "America/Sao_Paulo" } })))
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team"))
        .respond_with(ok(teams))
        .mount(server)
        .await;
}

/// Monta tudo o que `refresh` chama, exceto `/time_entries/current` (cada teste monta o seu).
async fn mount_sync(server: &MockServer) {
    Mock::given(method("GET"))
        .and(path("/team/t1/space"))
        .respond_with(ok(
            json!({ "spaces": [{ "id": "s1", "name": "Produto", "statuses": [] }] }),
        ))
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/task"))
        .respond_with(ok(json!({
            "tasks": [task("a", "a fazer", "open"), task("b", "concluído", "closed")],
            "last_page": true
        })))
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/list/l1"))
        .respond_with(ok(json!({ "id": "l1", "statuses": [
            { "status": "a fazer", "type": "open", "orderindex": 0, "color": "#d3d3d3" },
            { "status": "em revisão", "type": "custom", "orderindex": 1, "color": "#a875ff" },
            { "status": "concluído", "type": "closed", "orderindex": 2, "color": "#6bc950" }
        ] })))
        .expect(1) // refresh(false) repetido não busca de novo
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries"))
        .respond_with(ok(json!({ "data": [
            { "id": "e1", "task": { "id": "a" }, "start": "1000", "end": "4600", "duration": "3600" }
        ] })))
        .mount(server)
        .await;
}

async fn mount_current(server: &MockServer, data: Value, times: Option<u64>) {
    let mock = Mock::given(method("GET"))
        .and(path("/team/t1/time_entries/current"))
        .respond_with(ok(json!({ "data": data })));
    match times {
        Some(n) => mock.up_to_n_times(n).mount(server).await,
        None => mock.mount(server).await,
    }
}

fn engine(server: &MockServer) -> Engine {
    Engine::new(
        Store::in_memory().unwrap(),
        Box::new(MemorySecretStore::default()),
        &server.uri(),
    )
}

async fn logged_in(server: &MockServer) -> Engine {
    mount_login(
        server,
        json!({ "teams": [{ "id": "t1", "name": "Studio" }] }),
    )
    .await;
    let e = engine(server);
    e.login_with_token("pk_test").await.unwrap();
    e
}

#[tokio::test]
async fn login_saves_account_token_and_single_team() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    let snap = e.snapshot().unwrap();
    let account = snap.active_account.unwrap();
    assert_eq!(account.id, 42);
    assert_eq!(account.active_team_id.as_deref(), Some("t1"));
    assert_eq!(account.timezone.as_deref(), Some("America/Sao_Paulo"));
    assert_eq!(e.secrets.get(42).unwrap().as_deref(), Some("pk_test"));
}

#[tokio::test]
async fn login_with_several_teams_waits_for_choice() {
    let server = MockServer::start().await;
    mount_login(
        &server,
        json!({ "teams": [{ "id": "t1", "name": "A" }, { "id": "t2", "name": "B" }] }),
    )
    .await;
    let e = engine(&server);
    e.login_with_token("pk_test").await.unwrap();
    let snap = e.snapshot().unwrap();
    assert_eq!(snap.active_account.unwrap().active_team_id, None);
    assert_eq!(snap.teams.len(), 2);
    assert!(matches!(e.refresh(false).await, Err(AppError::NoTeam)));
    e.select_team("t2").unwrap();
    assert!(e.select_team("t9").is_err());
}

#[tokio::test]
async fn login_rejects_bad_tokens() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/user"))
        .respond_with(ResponseTemplate::new(401))
        .mount(&server)
        .await;
    let e = engine(&server);
    assert!(matches!(
        e.login_with_token("abc").await,
        Err(AppError::Invalid(_))
    ));
    assert!(matches!(
        e.login_with_token("pk_ruim").await,
        Err(AppError::Api(ApiError::Unauthorized))
    ));
    assert!(e.snapshot().unwrap().accounts.is_empty());
    assert_eq!(e.secrets.get(42).unwrap(), None);
}

#[tokio::test]
async fn refresh_caches_everything() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(&server, json!({ "id": "e2", "task": { "id": "a", "name": "Tarefa a" }, "start": "5000", "duration": "-10" }), None).await;

    e.refresh(false).await.unwrap();
    e.refresh(false).await.unwrap();

    let snap = e.snapshot().unwrap();
    assert_eq!(snap.tasks.len(), 2);
    assert_eq!(snap.tasks[0].space_name, "Produto");
    assert_eq!(snap.list_statuses["l1"].len(), 3);
    assert_eq!(snap.time_entries[0].duration, 3600);
    assert_eq!(snap.current_timer.as_ref().unwrap().entry_id, "e2");
    assert!(snap.visible_timer().is_some());
    assert!(snap.last_sync_at.is_some());
    assert!(snap.online);
    assert!(!snap.syncing);
}

#[tokio::test]
async fn start_timer_stops_previous_then_starts() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(&server, Value::Null, Some(1)).await; // refresh inicial: nada rodando
    mount_current(
        &server,
        json!({ "id": "e9", "task": { "id": "a" }, "start": "9000", "duration": "-1" }),
        None,
    )
    .await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/stop"))
        .respond_with(ResponseTemplate::new(404))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/start"))
        .and(body_json(json!({ "tid": "a" })))
        .respond_with(ok(json!({ "data": { "id": "e9", "task": { "id": "a" }, "start": "9000", "duration": "-1" } })))
        .expect(1)
        .mount(&server)
        .await;

    e.refresh(false).await.unwrap();
    e.start_timer("a").await.unwrap();
    assert_eq!(e.snapshot().unwrap().current_timer.unwrap().entry_id, "e9");

    // mesma tarefa já rodando: não chama a API de novo (expect(1) acima)
    e.start_timer("a").await.unwrap();
}

#[tokio::test]
async fn stop_timer_keeps_last_task_for_resume() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(
        &server,
        json!({ "id": "e2", "task": { "id": "a" }, "start": "5000", "duration": "-10" }),
        Some(1),
    )
    .await;
    mount_current(&server, Value::Null, None).await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/stop"))
        .respond_with(ok(json!({ "data": {} })))
        .mount(&server)
        .await;

    e.refresh(false).await.unwrap();
    e.stop_timer().await.unwrap();
    let snap = e.snapshot().unwrap();
    assert!(snap.current_timer.is_none());
    assert_eq!(snap.last_task_id.as_deref(), Some("a"));
}

#[tokio::test]
async fn set_task_status_only_accepts_statuses_of_the_list() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(&server, Value::Null, None).await;
    Mock::given(method("PUT"))
        .and(path("/task/a"))
        .and(body_json(json!({ "status": "em revisão" })))
        .respond_with(ok(json!({ "id": "a" })))
        .expect(1)
        .mount(&server)
        .await;

    e.refresh(false).await.unwrap();
    assert!(matches!(
        e.set_task_status("a", "inexistente").await,
        Err(AppError::Invalid(_))
    ));
    e.set_task_status("a", "EM REVISÃO").await.unwrap();

    let snap = e.snapshot().unwrap();
    let a = snap.tasks.iter().find(|t| t.id == "a").unwrap();
    assert_eq!(a.status.name, "em revisão");
    assert_eq!(a.status.kind, "custom");
}

#[tokio::test]
async fn network_failure_marks_offline_and_keeps_cache() {
    let server = MockServer::start().await;
    let mut e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(&server, Value::Null, None).await;
    e.refresh(false).await.unwrap();

    e.set_base_url("http://127.0.0.1:9");
    assert!(matches!(
        e.refresh(false).await,
        Err(AppError::Api(ApiError::Network(_)))
    ));
    let snap = e.snapshot().unwrap();
    assert!(!snap.online);
    assert_eq!(snap.tasks.len(), 2);
    assert!(snap.last_error.is_some());
    assert!(matches!(e.start_timer("a").await, Err(AppError::Offline)));
    assert!(matches!(
        e.set_task_status("a", "em revisão").await,
        Err(AppError::Offline)
    ));
}

#[tokio::test]
async fn poll_current_reports_changes() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_current(&server, Value::Null, Some(1)).await;
    mount_current(
        &server,
        json!({ "id": "e5", "task": { "id": "a" }, "start": "1", "duration": "-1" }),
        None,
    )
    .await;
    assert!(!e.poll_current().await.unwrap());
    assert!(e.poll_current().await.unwrap());
    assert!(!e.poll_current().await.unwrap());
}

#[tokio::test]
async fn settings_and_account_removal() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    assert!(e
        .update_settings(&AccountSettings {
            weekly_hours: 0.0,
            ..Default::default()
        })
        .is_err());
    let custom = AccountSettings {
        weekly_hours: 30.0,
        workdays: vec![1, 2, 3],
        show_pill: false,
    };
    e.update_settings(&custom).unwrap();
    assert_eq!(e.snapshot().unwrap().settings, custom);

    e.remove_account(42).unwrap();
    let snap = e.snapshot().unwrap();
    assert!(snap.active_account.is_none());
    assert!(snap.accounts.is_empty());
    assert_eq!(e.secrets.get(42).unwrap(), None);
}

#[tokio::test]
async fn unauthorized_in_background_sets_last_error_until_next_success() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries/current"))
        .respond_with(ResponseTemplate::new(401))
        .up_to_n_times(1)
        .mount(&server)
        .await;
    mount_current(&server, Value::Null, None).await;

    assert!(matches!(
        e.poll_current().await,
        Err(AppError::Api(ApiError::Unauthorized))
    ));
    let snap = e.snapshot().unwrap();
    assert_eq!(snap.last_error.as_deref(), Some(crate::i18n::ERR_RELOGIN));
    assert!(snap.online);

    e.poll_current().await.unwrap();
    assert_eq!(e.snapshot().unwrap().last_error, None);
}

#[tokio::test]
async fn rate_limit_in_refresh_sets_last_error() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    Mock::given(method("GET"))
        .and(path("/team/t1/space"))
        .respond_with(ResponseTemplate::new(429))
        .mount(&server)
        .await;
    assert!(e.refresh(false).await.is_err());
    assert!(e.snapshot().unwrap().last_error.is_some());
}

#[tokio::test]
async fn token_is_read_from_keyring_once_and_dropped_on_removal() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_current(&server, Value::Null, None).await;
    e.poll_current().await.unwrap();
    // Sem o cache em memória, isto falharia com NotLoggedIn.
    e.secrets.delete(42).unwrap();
    e.poll_current().await.unwrap();
    e.remove_account(42).unwrap();
    assert!(e.tokens.lock().unwrap().is_empty());
}

#[tokio::test]
async fn slow_poll_cannot_overwrite_timer_started_meanwhile() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries"))
        .respond_with(ok(json!({ "data": [] })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries/current"))
        .respond_with(ok(json!({ "data": null })).set_delay(std::time::Duration::from_millis(400)))
        .up_to_n_times(1)
        .mount(&server)
        .await;
    mount_current(
        &server,
        json!({ "id": "e9", "task": { "id": "a" }, "start": "9000", "duration": "-1" }),
        None,
    )
    .await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/stop"))
        .respond_with(ResponseTemplate::new(404))
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/start"))
        .respond_with(ok(json!({ "data": { "id": "e9", "task": { "id": "a" }, "start": "9000", "duration": "-1" } })))
        .mount(&server)
        .await;

    let start = async {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        e.start_timer("a").await
    };
    let (poll, started) = tokio::join!(e.poll_current(), start);
    poll.unwrap();
    started.unwrap();
    assert_eq!(e.snapshot().unwrap().current_timer.unwrap().entry_id, "e9");
}

/// Atrasa `/team/t1/task` para dar tempo de observar uma busca em andamento.
async fn mount_slow_tasks(server: &MockServer, calls: u64) {
    Mock::given(method("GET"))
        .and(path("/team/t1/task"))
        .respond_with(
            ok(json!({ "tasks": [task("a", "a fazer", "open")], "last_page": true }))
                .set_delay(std::time::Duration::from_millis(300)),
        )
        .expect(calls)
        .mount(server)
        .await;
}

#[tokio::test]
async fn concurrent_refreshes_share_one_fetch_and_syncing_stays_on() {
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::Arc;
    use std::time::Duration;

    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_slow_tasks(&server, 1).await; // as 3 chamadas viram 1 só
    mount_sync(&server).await;
    mount_current(&server, Value::Null, None).await;
    let changes = Arc::new(AtomicU32::new(0));
    let counter = changes.clone();
    e.set_on_change(move || {
        counter.fetch_add(1, Ordering::SeqCst);
    });

    let (a, b, c, during) = tokio::join!(
        e.refresh(false),
        e.refresh(false),
        e.refresh(false),
        async {
            tokio::time::sleep(Duration::from_millis(100)).await;
            e.snapshot().unwrap().syncing
        }
    );
    a.unwrap();
    b.unwrap();
    c.unwrap();
    assert!(during, "syncing deve estar ligado durante a busca");
    assert!(!e.snapshot().unwrap().syncing);
    assert_eq!(
        changes.load(Ordering::SeqCst),
        2,
        "avisa ao ligar e ao desligar"
    );
}

#[tokio::test]
async fn refresh_in_flight_cannot_write_rows_for_a_removed_account() {
    use std::time::Duration;

    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_slow_tasks(&server, 1).await;
    mount_sync(&server).await;
    mount_current(&server, Value::Null, None).await;

    let (refreshed, removed) = tokio::join!(e.refresh(false), async {
        tokio::time::sleep(Duration::from_millis(100)).await;
        e.remove_account(42)
    });
    removed.unwrap();
    assert!(matches!(refreshed, Err(AppError::NotLoggedIn)));
    let store = e.store();
    assert!(store.tasks(42, "t1").unwrap().is_empty());
    assert!(store.time_entries(42, "t1").unwrap().is_empty());
    assert!(store.list_statuses(42).unwrap().is_empty());
    assert_eq!(store.sync_state(42, "t1").unwrap().last_sync_at, None);
}

#[tokio::test]
async fn last_task_ignores_tasks_the_user_is_not_assigned_to() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_sync(&server).await;
    mount_current(
        &server,
        json!({ "id": "e7", "task": { "id": "alheia" }, "start": "5000", "duration": "-10" }),
        Some(1),
    )
    .await;
    mount_current(&server, Value::Null, None).await;

    e.refresh(false).await.unwrap();
    e.refresh(false).await.unwrap(); // timer atual some: a tarefa alheia não vira "última"
    assert_eq!(e.snapshot().unwrap().last_task_id, None);
    assert!(matches!(e.resume().await, Err(AppError::Invalid(_))));
}

#[tokio::test]
async fn poisoned_locks_do_not_break_later_calls() {
    let server = MockServer::start().await;
    let e = std::sync::Arc::new(logged_in(&server).await);
    let e2 = e.clone();
    let _ = std::thread::spawn(move || {
        let _store = e2.store();
        let _rt = e2.runtime();
        panic!("falha com os locks presos");
    })
    .join();
    assert!(e.snapshot().is_ok());
    assert!(e.is_online());
}

#[test]
fn user_facing_errors_are_pt_br_without_technical_detail() {
    let db = AppError::from(rusqlite::Error::QueryReturnedNoRows);
    assert_eq!(db.to_string(), "erro no banco de dados local");
    assert_eq!(
        AppError::secret("No matching entry found in secure storage").to_string(),
        "erro no cofre de senhas do sistema"
    );
    assert_eq!(
        AppError::from(ApiError::network("connection refused")).to_string(),
        "sem conexão com o ClickUp"
    );
    assert_eq!(
        AppError::from(ApiError::decode("expected value at line 1")).to_string(),
        "resposta inesperada do ClickUp"
    );
}

async fn mount_hidden_space_sync(server: &MockServer) {
    Mock::given(method("GET"))
        .and(path("/team/t1/space"))
        .respond_with(ok(json!({ "spaces": [] })))
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/task"))
        .respond_with(ok(json!({
            "tasks": [task("a", "a fazer", "open"), task("b", "a fazer", "open")],
            "last_page": true
        })))
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/list/l1"))
        .respond_with(ok(json!({ "id": "l1", "statuses": [] })))
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries"))
        .respond_with(ok(json!({ "data": [] })))
        .mount(server)
        .await;
    mount_current(server, Value::Null, None).await;
}

#[tokio::test]
async fn refresh_resolves_space_missing_from_listing_once() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_hidden_space_sync(&server).await;
    Mock::given(method("GET"))
        .and(path("/space/s1"))
        .respond_with(ok(json!({
            "id": "s1", "name": "Privado",
            "statuses": [{ "status": "aberto", "type": "open", "orderindex": 0, "color": "#d3d3d3" }]
        })))
        .expect(1) // duas tarefas no mesmo space: uma única busca
        .mount(&server)
        .await;

    e.refresh(false).await.unwrap();

    let snap = e.snapshot().unwrap();
    assert_eq!(snap.tasks.len(), 2);
    assert!(snap.tasks.iter().all(|t| t.space_name == "Privado"));
    assert_eq!(snap.list_statuses["l1"].len(), 1);
}

#[tokio::test]
async fn refresh_keeps_empty_space_name_when_space_lookup_fails() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_hidden_space_sync(&server).await;
    Mock::given(method("GET"))
        .and(path("/space/s1"))
        .respond_with(ResponseTemplate::new(404).set_body_string("nope"))
        .mount(&server)
        .await;

    e.refresh(false).await.unwrap();

    let snap = e.snapshot().unwrap();
    assert_eq!(snap.tasks.len(), 2);
    assert!(snap.tasks.iter().all(|t| t.space_name.is_empty()));
}

#[tokio::test]
async fn refresh_ignores_unauthorized_from_space_lookup() {
    let server = MockServer::start().await;
    let e = logged_in(&server).await;
    mount_hidden_space_sync(&server).await;
    Mock::given(method("GET"))
        .and(path("/space/s1"))
        .respond_with(ResponseTemplate::new(401).set_body_string("no access to this space"))
        .mount(&server)
        .await;

    e.refresh(false).await.unwrap();

    let snap = e.snapshot().unwrap();
    assert_eq!(snap.tasks.len(), 2);
    assert!(snap.last_error.is_none());
}
