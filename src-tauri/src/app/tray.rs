use std::sync::Arc;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, Manager, Wry};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

use super::notify::notify;
use super::windows::show_main;
use crate::domain::{format_hm, truncate_chars, Snapshot};
use crate::engine::{now_ms, Engine};
use crate::i18n as t;

pub struct TrayItems {
    current: MenuItem<Wry>,
    toggle: MenuItem<Wry>,
}

pub fn create(app: &App) -> tauri::Result<()> {
    let current = MenuItem::with_id(app, "current", t::TRAY_NO_TIMER, false, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", t::TRAY_RESUME, false, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", t::TRAY_OPEN, true, None::<&str>)?;
    let sync = MenuItem::with_id(app, "sync", t::TRAY_SYNC, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", t::TRAY_QUIT, true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&current, &toggle, &separator, &open, &sync, &quit])?;

    let icon = app
        .default_window_icon()
        .cloned()
        .expect("ícone padrão do app");
    TrayIconBuilder::with_id("main")
        .icon(icon)
        .tooltip(t::TRAY_TOOLTIP)
        .menu(&menu)
        // No Linux (libappindicator) o clique sempre abre o menu; nos outros, clique esquerdo abre a janela.
        .show_menu_on_left_click(cfg!(target_os = "linux"))
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "sync" => spawn_action(app, Action::Sync),
            "toggle" => spawn_action(app, Action::Toggle),
            "quit" => {
                let _ = app.save_window_state(StateFlags::POSITION);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;

    app.manage(TrayItems { current, toggle });
    Ok(())
}

enum Action {
    Sync,
    Toggle,
}

fn spawn_action(app: &AppHandle, action: Action) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let engine = app.state::<Arc<Engine>>().inner().clone();
        let result = match action {
            Action::Sync => engine.refresh(true).await,
            Action::Toggle => {
                let running = engine
                    .snapshot()
                    .map(|s| s.visible_timer().is_some())
                    .unwrap_or(false);
                if running {
                    engine.stop_timer().await
                } else {
                    engine.resume().await
                }
            }
        };
        if let Err(e) = result {
            eprintln!("bandeja: {e}");
        }
        notify(&app);
    });
}

pub fn refresh(app: &AppHandle, snapshot: &Snapshot) {
    let Some(items) = app.try_state::<TrayItems>() else {
        return;
    };
    match snapshot.visible_timer() {
        Some(timer) => {
            let name = timer.task_name.clone().unwrap_or_default();
            let elapsed = (now_ms() - timer.start) / 1000;
            let _ = items.current.set_text(format!(
                "{} — {}",
                truncate_chars(&name, 36),
                format_hm(elapsed)
            ));
            let _ = items.toggle.set_text(t::TRAY_PAUSE);
            let _ = items.toggle.set_enabled(snapshot.online);
        }
        None => {
            let _ = items.current.set_text(t::TRAY_NO_TIMER);
            let _ = items.toggle.set_text(t::TRAY_RESUME);
            let _ = items
                .toggle
                .set_enabled(snapshot.online && snapshot.last_task_id.is_some());
        }
    }
}
