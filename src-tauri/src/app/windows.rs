use std::sync::Arc;

use tauri::{AppHandle, Manager, Window, WindowEvent};

pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        // Janela visível: reavalia o intervalo (60 s) e atualiza agora.
        if let Some(engine) = app.try_state::<Arc<crate::engine::Engine>>() {
            engine.wake.notify_one();
        }
    }
}

/// Fechar a principal ou a pill (Alt+F4) só esconde; o app continua na bandeja e `sync_pill` segue valendo.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if matches!(window.label(), "main" | "pill") {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}

/// Mostra a pill só com timer visível e a opção ligada.
pub fn sync_pill(app: &AppHandle, snapshot: &crate::domain::Snapshot) {
    let want = snapshot.settings.show_pill && snapshot.visible_timer().is_some();
    if let Some(pill) = app.get_webview_window("pill") {
        let visible = pill.is_visible().unwrap_or(false);
        if want && !visible {
            let _ = pill.show();
        } else if !want && visible {
            let _ = pill.hide();
        }
    }
}
