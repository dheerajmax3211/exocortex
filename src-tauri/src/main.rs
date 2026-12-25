#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut};

#[derive(serde::Serialize)]
struct DesktopCapabilities {
    platform: String,
    os_ai_backend: String,
    vault_path: String,
    supports_global_hotkey: bool,
    supports_local_notifications: bool,
}

fn resolve_vault_path(app: &tauri::AppHandle) -> PathBuf {
    let base = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from(".exocortex"));
    let _ = std::fs::create_dir_all(&base);
    base.join("exocortex-brain.sqlite")
}

#[tauri::command]
fn get_desktop_capabilities(app: tauri::AppHandle) -> DesktopCapabilities {
    let vault = resolve_vault_path(&app);
    DesktopCapabilities {
        platform: "macos_tauri".to_string(),
        os_ai_backend: "apple_foundation_models".to_string(),
        vault_path: vault.to_string_lossy().to_string(),
        supports_global_hotkey: true,
        supports_local_notifications: true,
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![get_desktop_capabilities])
        .setup(|app| {
            // Register global Option+Space (Alt+Space) instant memory capture shortcut
            let capture_shortcut = Shortcut::new(Some(Modifiers::ALT), Code::Space);
            let handle = app.handle().clone();
            let _ = app.global_shortcut().on_shortcut(capture_shortcut, move |_app, _sc, _ev| {
                if let Some(window) = handle.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                    let _ = window.emit("exocortex://quick-capture", ());
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Exocortex desktop shell");
}
