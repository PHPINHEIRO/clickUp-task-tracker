use std::time::Duration;

use serde_json::{json, Value};
use wiremock::matchers::{body_json, header, method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::client::ClickUpClient;
use super::error::ApiError;

fn client(server: &MockServer) -> ClickUpClient {
    ClickUpClient::new(&server.uri(), "pk_test")
        .with_backoff(Duration::from_millis(5), Duration::from_millis(20))
}

fn task(id: &str) -> Value {
    json!({
        "id": id,
        "name": format!("Tarefa {id}"),
        "status": { "status": "a fazer", "color": "#d3d3d3", "type": "open", "orderindex": "2" },
        "date_updated": "1700000000000",
        "url": format!("https://app.clickup.com/t/{id}"),
        "list": { "id": "l1", "name": "Sprint" },
        "space": { "id": "s1" },
        "parent": null
    })
}

#[tokio::test]
async fn get_user_sends_raw_token_and_parses_user() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/user"))
        .and(header("Authorization", "pk_test"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "user": { "id": 42, "username": "Ana", "email": "ana@ex.com", "color": null, "timezone": "America/Sao_Paulo" }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let user = client(&server).get_user().await.unwrap();
    assert_eq!(user.id, 42);
    assert_eq!(user.timezone.as_deref(), Some("America/Sao_Paulo"));
}

#[tokio::test]
async fn assigned_tasks_follow_pagination_and_parse_lenient_numbers() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/team/t1/task"))
        .and(query_param("page", "0"))
        .and(query_param("assignees[]", "42"))
        .and(query_param("subtasks", "true"))
        .and(query_param("include_closed", "true"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "tasks": [task("a")], "last_page": false })),
        )
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/task"))
        .and(query_param("page", "1"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "tasks": [task("b")], "last_page": true })),
        )
        .expect(1)
        .mount(&server)
        .await;

    let tasks = client(&server).get_assigned_tasks("t1", 42).await.unwrap();
    let ids: Vec<_> = tasks.iter().map(|t| t.id.as_str()).collect();
    assert_eq!(ids, ["a", "b"]);
    assert_eq!(tasks[0].date_updated, 1_700_000_000_000);
    assert_eq!(tasks[0].status.orderindex, Some(2));
}

#[tokio::test]
async fn retries_after_429() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/team"))
        .respond_with(ResponseTemplate::new(429).insert_header("X-RateLimit-Reset", "0"))
        .up_to_n_times(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "teams": [{ "id": "t1", "name": "Studio" }] })),
        )
        .mount(&server)
        .await;

    let teams = client(&server).get_teams().await.unwrap();
    assert_eq!(teams[0].name, "Studio");
}

#[tokio::test]
async fn gives_up_after_repeated_429() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/team"))
        .respond_with(ResponseTemplate::new(429))
        .expect(4) // 1 tentativa + 3 novas
        .mount(&server)
        .await;

    let err = client(&server).get_teams().await.unwrap_err();
    assert!(matches!(err, ApiError::RateLimited));
}

#[tokio::test]
async fn maps_401_to_unauthorized() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/user"))
        .respond_with(
            ResponseTemplate::new(401)
                .set_body_json(json!({ "err": "Token invalid", "ECODE": "OAUTH_025" })),
        )
        .mount(&server)
        .await;

    assert!(matches!(
        client(&server).get_user().await.unwrap_err(),
        ApiError::Unauthorized
    ));
}

#[tokio::test]
async fn maps_connection_failure_to_network() {
    let c = ClickUpClient::new("http://127.0.0.1:9", "pk_test");
    assert!(matches!(
        c.get_user().await.unwrap_err(),
        ApiError::Network(_)
    ));
}

#[tokio::test]
async fn current_timer_handles_empty_and_running() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries/current"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "data": null })))
        .up_to_n_times(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries/current"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "data": { "id": "e1", "task": { "id": "a", "name": "Tarefa a" }, "start": "1000", "duration": "-500" }
        })))
        .mount(&server)
        .await;

    let c = client(&server);
    assert!(c.current_timer("t1").await.unwrap().is_none());
    let running = c.current_timer("t1").await.unwrap().unwrap();
    assert_eq!(running.task_id().as_deref(), Some("a"));
    assert_eq!(running.task_name().as_deref(), Some("Tarefa a"));
    assert_eq!(running.start, 1000);
    assert!(running.duration < 0);
    assert_eq!(running.end, None);
}

#[tokio::test]
async fn update_status_sends_only_status() {
    let server = MockServer::start().await;
    Mock::given(method("PUT"))
        .and(path("/task/abc"))
        .and(body_json(json!({ "status": "em revisão" })))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "id": "abc" })))
        .expect(1)
        .mount(&server)
        .await;

    client(&server)
        .update_task_status("abc", "em revisão")
        .await
        .unwrap();
}

#[tokio::test]
async fn start_and_stop_timer() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/start"))
        .and(body_json(json!({ "tid": "abc" })))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "data": { "id": "e9", "task": { "id": "abc" }, "start": "9000", "duration": "-1" }
        })))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/team/t1/time_entries/stop"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "data": {} })))
        .expect(1)
        .mount(&server)
        .await;

    let c = client(&server);
    let entry = c.start_timer("t1", "abc").await.unwrap();
    assert_eq!(entry.id, "e9");
    c.stop_timer("t1").await.unwrap();
}

#[tokio::test]
async fn time_entries_send_range_in_ms() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/team/t1/time_entries"))
        .and(query_param("start_date", "100"))
        .and(query_param("end_date", "200"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "data": [{ "id": "e1", "task": { "id": "a" }, "start": "120", "end": "180", "duration": "60" }]
        })))
        .expect(1)
        .mount(&server)
        .await;

    let entries = client(&server).time_entries("t1", 100, 200).await.unwrap();
    assert_eq!(entries[0].end, Some(180));
    assert_eq!(entries[0].duration, 60);
}

#[tokio::test]
async fn get_space_parses_name_and_statuses() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/space/5109150"))
        .and(header("Authorization", "pk_test"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "id": "5109150", "name": "Privado",
            "statuses": [{ "status": "a fazer", "type": "open", "orderindex": 0, "color": "#d3d3d3" }]
        })))
        .expect(1)
        .mount(&server)
        .await;

    let space = client(&server).get_space("5109150").await.unwrap();
    assert_eq!(space.name, "Privado");
    assert_eq!(space.statuses.len(), 1);
}

#[tokio::test]
async fn get_space_not_found_is_http_error() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/space/9"))
        .respond_with(ResponseTemplate::new(404).set_body_string("nope"))
        .mount(&server)
        .await;

    let err = client(&server).get_space("9").await.unwrap_err();
    assert!(matches!(err, ApiError::Http { status: 404, .. }));
}
