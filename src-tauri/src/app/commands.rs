use std::sync::Arc;

use tauri::{AppHandle, State};

use super::notify::notify;
use crate::domain::{AccountSettings, Snapshot};
use crate::engine::Engine;
use crate::error::AppError;

type Eng<'a> = State<'a, Arc<Engine>>;

#[tauri::command]
pub fn get_snapshot(engine: Eng<'_>) -> Result<Snapshot, AppError> {
    engine.snapshot()
}

#[tauri::command]
pub async fn login_with_token(
    app: AppHandle,
    engine: Eng<'_>,
    token: String,
) -> Result<(), AppError> {
    engine.login_with_token(&token).await?;
    notify(&app);
    engine.wake.notify_one();
    Ok(())
}

#[tauri::command]
pub fn select_team(app: AppHandle, engine: Eng<'_>, team_id: String) -> Result<(), AppError> {
    engine.select_team(&team_id)?;
    notify(&app);
    engine.wake.notify_one();
    Ok(())
}

#[tauri::command]
pub fn switch_account(app: AppHandle, engine: Eng<'_>, account_id: i64) -> Result<(), AppError> {
    engine.switch_account(account_id)?;
    notify(&app);
    engine.wake.notify_one();
    Ok(())
}

#[tauri::command]
pub fn remove_account(app: AppHandle, engine: Eng<'_>, account_id: i64) -> Result<(), AppError> {
    engine.remove_account(account_id)?;
    notify(&app);
    engine.wake.notify_one();
    Ok(())
}

#[tauri::command]
pub async fn sync_now(app: AppHandle, engine: Eng<'_>) -> Result<(), AppError> {
    let result = engine.refresh(true).await;
    notify(&app);
    result
}

#[tauri::command]
pub async fn start_timer(app: AppHandle, engine: Eng<'_>, task_id: String) -> Result<(), AppError> {
    let result = engine.start_timer(&task_id).await;
    notify(&app);
    result
}

#[tauri::command]
pub async fn stop_timer(app: AppHandle, engine: Eng<'_>) -> Result<(), AppError> {
    let result = engine.stop_timer().await;
    notify(&app);
    result
}

#[tauri::command]
pub async fn resume_timer(app: AppHandle, engine: Eng<'_>) -> Result<(), AppError> {
    let result = engine.resume().await;
    notify(&app);
    result
}

#[tauri::command]
pub async fn set_task_status(
    app: AppHandle,
    engine: Eng<'_>,
    task_id: String,
    status: String,
) -> Result<(), AppError> {
    let result = engine.set_task_status(&task_id, &status).await;
    notify(&app);
    result
}

#[tauri::command]
pub fn update_settings(
    app: AppHandle,
    engine: Eng<'_>,
    settings: AccountSettings,
) -> Result<(), AppError> {
    engine.update_settings(&settings)?;
    notify(&app);
    Ok(())
}

#[tauri::command]
pub fn show_main_window(app: AppHandle) {
    super::windows::show_main(&app);
}

#[tauri::command]
pub fn set_shortcut(app: AppHandle, engine: Eng<'_>, shortcut: String) -> Result<(), AppError> {
    let shortcut = shortcut.trim().to_string();
    let previous = engine.snapshot()?.app_settings.shortcut;
    if let Err(e) = super::shortcut::register(&app, &shortcut) {
        let _ = super::shortcut::register(&app, &previous);
        return Err(e);
    }
    engine.set_app_setting(crate::domain::SHORTCUT_KEY, &shortcut)?;
    notify(&app);
    Ok(())
}
