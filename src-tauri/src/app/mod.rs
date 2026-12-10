pub mod commands;
pub mod loops;
pub mod notify;
pub mod windows;

use std::sync::Arc;

use tauri::{App, Manager};

use crate::clickup::client::DEFAULT_BASE_URL;
use crate::engine::Engine;
use crate::secrets::KeyringStore;
use crate::store::Store;

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    let store = Store::open(&dir.join("cache.sqlite3"))?;
    let engine = Arc::new(Engine::new(store, Box::new(KeyringStore), DEFAULT_BASE_URL));
    app.manage(engine);

    if !std::env::args().any(|a| a == "--hidden") {
        windows::show_main(app.handle());
    }
    loops::spawn(app.handle().clone());
    Ok(())
}
