use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Manager};

use super::notify::notify;
use crate::engine::Engine;
use crate::error::AppError;

const VISIBLE_INTERVAL: Duration = Duration::from_secs(60);
const HIDDEN_INTERVAL: Duration = Duration::from_secs(300);
const CURRENT_INTERVAL: Duration = Duration::from_secs(30);
const TRAY_INTERVAL: Duration = Duration::from_secs(30);

fn engine(app: &AppHandle) -> Arc<Engine> {
    app.state::<Arc<Engine>>().inner().clone()
}

fn main_visible(app: &AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

fn log_unexpected(context: &str, err: &AppError) {
    if !matches!(err, AppError::NotLoggedIn | AppError::NoTeam) {
        eprintln!("{context}: {err}");
    }
}

pub fn spawn(app: AppHandle) {
    let app_for_tray = app.clone();
    // Tarefas + horas: 60 s com a janela visível, 5 min oculta; acorda antes via `engine.wake`.
    let a = app.clone();
    tauri::async_runtime::spawn(async move {
        let engine = engine(&a);
        loop {
            if let Err(e) = engine.refresh(false).await {
                log_unexpected("refresh", &e);
            }
            notify(&a);
            let wait = if main_visible(&a) {
                VISIBLE_INTERVAL
            } else {
                HIDDEN_INTERVAL
            };
            tokio::select! {
                _ = tokio::time::sleep(wait) => {}
                _ = engine.wake.notified() => {}
            }
        }
    });

    // Timer atual a cada 30 s: detecta play/pause feito no navegador ou celular.
    tauri::async_runtime::spawn(async move {
        let engine = engine(&app);
        loop {
            tokio::time::sleep(CURRENT_INTERVAL).await;
            let was_online = engine.is_online();
            match engine.poll_current().await {
                Ok(true) => engine.wake.notify_one(), // recarrega as horas
                Ok(false) if !was_online => engine.wake.notify_one(), // voltou a conexão
                Ok(false) => {}
                Err(e) => log_unexpected("timer atual", &e),
            }
            notify(&app);
        }
    });

    // Atualiza o "H:MM" do menu da bandeja.
    let tray_app = app_for_tray;
    tauri::async_runtime::spawn(async move {
        let engine = engine(&tray_app);
        loop {
            tokio::time::sleep(TRAY_INTERVAL).await;
            if let Ok(snapshot) = engine.snapshot() {
                super::tray::refresh(&tray_app, &snapshot);
            }
        }
    });
}
