use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager};

use crate::engine::Engine;

/// Reenvia o estado completo para as janelas e atualiza a bandeja.
pub fn notify(app: &AppHandle) {
    let engine = app.state::<Arc<Engine>>();
    match engine.snapshot() {
        Ok(snapshot) => {
            let _ = app.emit("snapshot", &snapshot);
            super::tray::refresh(app, &snapshot);
            super::windows::sync_pill(app, &snapshot);
        }
        Err(e) => eprintln!("snapshot: {e}"),
    }
}
