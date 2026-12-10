use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager};

use crate::engine::Engine;

/// Reenvia o estado completo para todas as janelas.
pub fn notify(app: &AppHandle) {
    let engine = app.state::<Arc<Engine>>();
    match engine.snapshot() {
        Ok(snapshot) => {
            let _ = app.emit("snapshot", &snapshot);
        }
        Err(e) => eprintln!("snapshot: {e}"),
    }
}
