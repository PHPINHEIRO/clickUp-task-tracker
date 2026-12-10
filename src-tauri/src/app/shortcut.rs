use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use super::windows::show_main;
use crate::error::AppError;
use crate::i18n as t;

/// Troca o atalho global para `accelerator` (ex.: "Ctrl+Alt+T").
pub fn register(app: &AppHandle, accelerator: &str) -> Result<(), AppError> {
    let shortcuts = app.global_shortcut();
    shortcuts
        .unregister_all()
        .map_err(|e| AppError::Invalid(format!("{}: {e}", t::ERR_SHORTCUT)))?;
    shortcuts
        .on_shortcut(accelerator, |app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                show_main(app);
            }
        })
        .map_err(|e| AppError::Invalid(format!("{}: {e}", t::ERR_SHORTCUT)))
}
