pub mod commands;
pub mod loops;
pub mod notify;
pub mod shortcut;
pub mod tray;
pub mod windows;

use std::sync::Arc;

use tauri::{App, Manager};
use tauri_plugin_autostart::ManagerExt;

use crate::clickup::client::DEFAULT_BASE_URL;
use crate::domain::{AUTOSTART_INIT_KEY, DEFAULT_SHORTCUT, SHORTCUT_KEY};
use crate::engine::Engine;
use crate::secrets::KeyringStore;
use crate::store::Store;

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    let store = Store::open(&dir.join("cache.sqlite3"))?;
    let engine = Arc::new(Engine::new(store, Box::new(KeyringStore), DEFAULT_BASE_URL));
    app.manage(engine.clone());
    let handle = app.handle().clone();
    engine.set_on_change(move || notify::notify(&handle));

    tray::create(app)?;

    let accelerator = engine
        .app_setting(SHORTCUT_KEY)?
        .unwrap_or_else(|| DEFAULT_SHORTCUT.into());
    if let Err(e) = shortcut::register(app.handle(), &accelerator) {
        eprintln!("atalho global: {e}");
    }

    // Ligado por padrão, uma única vez; em dev não registra o binário de debug.
    if !cfg!(debug_assertions) && engine.app_setting(AUTOSTART_INIT_KEY)?.is_none() {
        if let Err(e) = app.autolaunch().enable() {
            eprintln!("autostart: {e}");
        }
        engine.set_app_setting(AUTOSTART_INIT_KEY, "1")?;
    }

    if !std::env::args().any(|a| a == "--hidden") {
        windows::show_main(app.handle());
    }
    loops::spawn(app.handle().clone());
    Ok(())
}
