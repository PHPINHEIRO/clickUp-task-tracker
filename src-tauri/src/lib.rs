mod app;
pub mod clickup;
pub mod domain;
pub mod engine;
pub mod error;
pub mod i18n;
pub mod secrets;
pub mod store;

use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_window_state::StateFlags;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Precisa ser o primeiro plugin: uma segunda instância só traz a janela da primeira.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            app::windows::show_main(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["main"])
                .with_state_flags(StateFlags::POSITION)
                .build(),
        )
        .setup(|app| app::setup(app))
        .on_window_event(app::windows::on_window_event)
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
            app::commands::set_shortcut,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o aplicativo");
}
