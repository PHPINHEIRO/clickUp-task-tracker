use serde::{Deserialize, Deserializer};
use serde_json::Value;

fn value_to_i64<E: serde::de::Error>(v: Value) -> Result<i64, E> {
    match v {
        Value::Number(n) => n
            .as_i64()
            .or_else(|| n.as_f64().map(|f| f as i64))
            .ok_or_else(|| E::custom("número inválido")),
        Value::String(s) => s.trim().parse::<i64>().map_err(E::custom),
        other => Err(E::custom(format!("esperava número, veio {other}"))),
    }
}

pub fn de_i64<'de, D: Deserializer<'de>>(d: D) -> Result<i64, D::Error> {
    value_to_i64(Value::deserialize(d)?)
}

pub fn de_opt_i64<'de, D: Deserializer<'de>>(d: D) -> Result<Option<i64>, D::Error> {
    match Value::deserialize(d)? {
        Value::Null => Ok(None),
        Value::String(s) if s.trim().is_empty() => Ok(None),
        v => value_to_i64(v).map(Some),
    }
}

fn default_kind() -> String {
    "custom".to_string()
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiUser {
    pub id: i64,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub timezone: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UserResponse {
    pub user: ApiUser,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiTeam {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub struct TeamsResponse {
    pub teams: Vec<ApiTeam>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiStatus {
    pub status: String,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(rename = "type", default = "default_kind")]
    pub kind: String,
    #[serde(default, deserialize_with = "de_opt_i64")]
    pub orderindex: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct IdName {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiTask {
    pub id: String,
    pub name: String,
    pub status: ApiStatus,
    #[serde(deserialize_with = "de_i64")]
    pub date_updated: i64,
    pub url: String,
    pub list: IdName,
    pub space: IdName,
    #[serde(default)]
    pub parent: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct TasksPage {
    #[serde(default)]
    pub tasks: Vec<ApiTask>,
    #[serde(default)]
    pub last_page: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct ApiList {
    #[serde(default)]
    pub statuses: Vec<ApiStatus>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiSpace {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub statuses: Vec<ApiStatus>,
}

#[derive(Debug, Deserialize)]
pub struct SpacesResponse {
    #[serde(default)]
    pub spaces: Vec<ApiSpace>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApiTimeEntry {
    pub id: String,
    #[serde(default)]
    pub task: Option<Value>,
    #[serde(deserialize_with = "de_i64")]
    pub start: i64,
    #[serde(default, deserialize_with = "de_opt_i64")]
    pub end: Option<i64>,
    #[serde(deserialize_with = "de_i64")]
    pub duration: i64,
}

impl ApiTimeEntry {
    pub fn task_id(&self) -> Option<String> {
        self.task.as_ref()?.get("id")?.as_str().map(str::to_owned)
    }

    pub fn task_name(&self) -> Option<String> {
        self.task.as_ref()?.get("name")?.as_str().map(str::to_owned)
    }
}

#[derive(Debug, Deserialize)]
pub struct TimeEntriesResponse {
    #[serde(default)]
    pub data: Vec<ApiTimeEntry>,
}

#[derive(Debug, Deserialize)]
pub struct EntryResponse {
    pub data: ApiTimeEntry,
}

#[derive(Debug, Deserialize)]
pub struct CurrentEntryResponse {
    #[serde(default)]
    pub data: Option<Value>,
}
