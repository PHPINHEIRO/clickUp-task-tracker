use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::header::HeaderValue;
use reqwest::{Method, StatusCode};
use serde::de::DeserializeOwned;
use serde_json::{json, Value};

use super::error::ApiError;
use super::models::*;

pub const DEFAULT_BASE_URL: &str = "https://api.clickup.com/api/v2";
const PAGE_SIZE: usize = 100;
const MAX_PAGES: u32 = 50;

#[derive(Clone)]
pub struct ClickUpClient {
    http: reqwest::Client,
    base: String,
    token: String,
    max_retries: u32,
    backoff_floor: Duration,
    backoff_cap: Duration,
}

impl ClickUpClient {
    pub fn new(base: &str, token: &str) -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .user_agent(concat!("clickup-task-tracker/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("cliente HTTP");
        Self {
            http,
            base: base.trim_end_matches('/').to_string(),
            token: token.to_string(),
            max_retries: 3,
            backoff_floor: Duration::from_secs(1),
            backoff_cap: Duration::from_secs(60),
        }
    }

    pub fn with_backoff(mut self, floor: Duration, cap: Duration) -> Self {
        self.backoff_floor = floor;
        self.backoff_cap = cap;
        self
    }

    fn backoff(&self, reset: Option<&HeaderValue>, attempt: u32) -> Duration {
        let from_header = reset
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.trim().parse::<u64>().ok())
            .and_then(|reset_secs| {
                let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();
                Some(Duration::from_secs(reset_secs.saturating_sub(now)))
            });
        let exponential = self.backoff_floor * 2u32.pow(attempt);
        from_header
            .unwrap_or(exponential)
            .clamp(self.backoff_floor, self.backoff_cap)
    }

    async fn request<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        query: &[(&str, String)],
        body: Option<Value>,
    ) -> Result<T, ApiError> {
        let url = format!("{}{}", self.base, path);
        let mut attempt = 0;
        loop {
            let mut req = self
                .http
                .request(method.clone(), &url)
                .header("Authorization", &self.token)
                .query(query);
            if let Some(b) = &body {
                req = req.json(b);
            }
            let resp = req.send().await.map_err(ApiError::network)?;
            let status = resp.status();

            if status == StatusCode::TOO_MANY_REQUESTS {
                if attempt >= self.max_retries {
                    return Err(ApiError::RateLimited);
                }
                let wait = self.backoff(resp.headers().get("X-RateLimit-Reset"), attempt);
                tokio::time::sleep(wait).await;
                attempt += 1;
                continue;
            }
            if status == StatusCode::UNAUTHORIZED {
                return Err(ApiError::Unauthorized);
            }

            let text = resp.text().await.map_err(ApiError::network)?;
            if !status.is_success() {
                return Err(ApiError::Http {
                    status: status.as_u16(),
                    body: text.chars().take(300).collect(),
                });
            }
            let text = if text.trim().is_empty() {
                "null".to_string()
            } else {
                text
            };
            return serde_json::from_str(&text).map_err(ApiError::decode);
        }
    }

    pub async fn get_user(&self) -> Result<ApiUser, ApiError> {
        let r: UserResponse = self.request(Method::GET, "/user", &[], None).await?;
        Ok(r.user)
    }

    pub async fn get_teams(&self) -> Result<Vec<ApiTeam>, ApiError> {
        let r: TeamsResponse = self.request(Method::GET, "/team", &[], None).await?;
        Ok(r.teams)
    }

    pub async fn get_spaces(&self, team_id: &str) -> Result<Vec<ApiSpace>, ApiError> {
        let q = [("archived", "false".to_string())];
        let r: SpacesResponse = self
            .request(Method::GET, &format!("/team/{team_id}/space"), &q, None)
            .await?;
        Ok(r.spaces)
    }

    pub async fn get_space(&self, space_id: &str) -> Result<ApiSpace, ApiError> {
        self.request(Method::GET, &format!("/space/{space_id}"), &[], None)
            .await
    }

    pub async fn get_assigned_tasks(
        &self,
        team_id: &str,
        user_id: i64,
    ) -> Result<Vec<ApiTask>, ApiError> {
        let mut all = Vec::new();
        for page in 0..MAX_PAGES {
            let q = [
                ("page", page.to_string()),
                ("assignees[]", user_id.to_string()),
                ("subtasks", "true".to_string()),
                ("include_closed", "true".to_string()),
                ("order_by", "updated".to_string()),
            ];
            let r: TasksPage = self
                .request(Method::GET, &format!("/team/{team_id}/task"), &q, None)
                .await?;
            let count = r.tasks.len();
            all.extend(r.tasks);
            let last = r.last_page.unwrap_or(count < PAGE_SIZE);
            if last || count == 0 {
                break;
            }
        }
        Ok(all)
    }

    pub async fn get_list_statuses(&self, list_id: &str) -> Result<Vec<ApiStatus>, ApiError> {
        let r: ApiList = self
            .request(Method::GET, &format!("/list/{list_id}"), &[], None)
            .await?;
        Ok(r.statuses)
    }

    pub async fn update_task_status(&self, task_id: &str, status: &str) -> Result<(), ApiError> {
        let _: Value = self
            .request(
                Method::PUT,
                &format!("/task/{task_id}"),
                &[],
                Some(json!({ "status": status })),
            )
            .await?;
        Ok(())
    }

    pub async fn start_timer(
        &self,
        team_id: &str,
        task_id: &str,
    ) -> Result<ApiTimeEntry, ApiError> {
        let r: EntryResponse = self
            .request(
                Method::POST,
                &format!("/team/{team_id}/time_entries/start"),
                &[],
                Some(json!({ "tid": task_id })),
            )
            .await?;
        Ok(r.data)
    }

    pub async fn stop_timer(&self, team_id: &str) -> Result<(), ApiError> {
        let _: Value = self
            .request(
                Method::POST,
                &format!("/team/{team_id}/time_entries/stop"),
                &[],
                None,
            )
            .await?;
        Ok(())
    }

    pub async fn current_timer(&self, team_id: &str) -> Result<Option<ApiTimeEntry>, ApiError> {
        let r: CurrentEntryResponse = self
            .request(
                Method::GET,
                &format!("/team/{team_id}/time_entries/current"),
                &[],
                None,
            )
            .await?;
        match r.data {
            Some(v) if v.get("id").is_some() => serde_json::from_value(v)
                .map(Some)
                .map_err(ApiError::decode),
            _ => Ok(None),
        }
    }

    pub async fn time_entries(
        &self,
        team_id: &str,
        start_ms: i64,
        end_ms: i64,
    ) -> Result<Vec<ApiTimeEntry>, ApiError> {
        let q = [
            ("start_date", start_ms.to_string()),
            ("end_date", end_ms.to_string()),
        ];
        let r: TimeEntriesResponse = self
            .request(
                Method::GET,
                &format!("/team/{team_id}/time_entries"),
                &q,
                None,
            )
            .await?;
        Ok(r.data)
    }
}
