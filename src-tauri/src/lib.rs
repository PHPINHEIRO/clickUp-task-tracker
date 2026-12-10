mod app;
pub mod clickup;
pub mod domain;
pub mod engine;
pub mod error;
pub mod i18n;
pub mod secrets;
pub mod store;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| app::setup(app))
        .invoke_handler(tauri::generate_handler![
            app::commands::get_snapshot,
            app::commands::login_with_token,
            app::commands::select_team,
            app::commands::switch_account,
            app::commands::remove_account,
            app::commands::sync_now,
            app::commands::start_timer,
            app::commands::stop_timer,
            app::commands::resume_timer,
            app::commands::set_task_status,
            app::commands::update_settings,
            app::commands::show_main_window,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o aplicativo");
}
