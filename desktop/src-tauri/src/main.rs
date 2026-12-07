//! Menu-bar shell for Path. The window loads the live site, so a web deploy
//! does not need a new desktop build. localStorage lives in a stable WebKit
//! profile and persists across launches.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
#[cfg(target_os = "macos")]
use tauri::ActivationPolicy;
use tauri::{
    AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const WINDOW: &str = "main";
const SITE: &str = "https://path-sage.vercel.app";
/// Keep this token in step with PATH_DESKTOP_UA_TOKEN in src/desktop-app.ts.
const USER_AGENT: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15 PathDesktop/1.0";
/// Stable WKWebsiteDataStore id (UUID 7c2e9a41-6b0d-4f58-8e3a-1d94c0b7a6e2). Do not change it.
const PROFILE: [u8; 16] = [
    0x7c, 0x2e, 0x9a, 0x41, 0x6b, 0x0d, 0x4f, 0x58, 0x8e, 0x3a, 0x1d, 0x94, 0xc0, 0xb7, 0xa6, 0xe2,
];
const PANEL_WIDTH: f64 = 420.0;
const PANEL_HEIGHT: f64 = 680.0;

fn init_script(token: Option<&str>) -> String {
    let sync_line = match token {
        Some(token) => {
            let mut literal = serde_json::to_string(&serde_json::json!({
                "token": token,
                "apiUrl": SITE,
            }))
            .unwrap_or_else(|_| "{}".to_string());
            literal = literal
                .replace('\u{2028}', "\\u2028")
                .replace('\u{2029}', "\\u2029");
            format!("window.__PATH_SYNC__ = {literal};")
        }
        None => String::new(),
    };
    format!(
        r#"
(() => {{
  if (window.location.hostname !== "path-sage.vercel.app") return;
  window.__PATH_DESKTOP__ = true;
  {sync_line}
  document.addEventListener("keydown", (event) => {{
    if (event.key !== "Escape" || event.repeat || event.defaultPrevented) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const busy = document.querySelector(
      "[data-testid='goal-form'], [role='menu'][data-state='open'], [role='alertdialog'][data-state='open'], [role='dialog'][data-state='open']"
    );
    if (busy) return;
    const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
    if (!invoke) return;
    event.preventDefault();
    invoke("hide_window");
  }});
}})();
"#
    )
}

struct MenuUi {
    show_hide: MenuItem<tauri::Wry>,
    keep_on_top: CheckMenuItem<tauri::Wry>,
    launch_at_login: CheckMenuItem<tauri::Wry>,
}

struct Anchor {
    y: f64,
    center_x: f64,
}

#[derive(Serialize, Deserialize)]
struct Prefs {
    #[serde(default)]
    always_on_top: bool,
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let app = app.clone();
            let _ = app.clone().run_on_main_thread(move || show(&app, None));
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .invoke_handler(tauri::generate_handler![hide_window, desktop_config])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(ActivationPolicy::Accessory);

            let always_on_top = load_prefs(app.handle()).always_on_top;
            let window = open_window(app, always_on_top)?;
            let menu_ui = install_tray(app, always_on_top)?;
            app.manage(menu_ui);

            let app_handle = app.handle().clone();
            window.on_window_event(move |event| {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    hide(&app_handle);
                }
            });

            register_shortcut(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Path failed to start");
}

#[tauri::command]
fn hide_window(app: AppHandle) {
    hide(&app);
}

#[derive(Serialize)]
struct DesktopConfig {
    token: String,
    #[serde(rename = "apiUrl")]
    api_url: String,
}

#[tauri::command]
fn desktop_config() -> Option<DesktopConfig> {
    let token = read_token()?;
    Some(DesktopConfig {
        token,
        api_url: SITE.to_string(),
    })
}

fn open_window(app: &tauri::App, always_on_top: bool) -> tauri::Result<WebviewWindow> {
    let url = SITE.parse().expect("site url");
    let token = read_token();
    let window = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::External(url))
        .title("Path")
        .inner_size(PANEL_WIDTH, PANEL_HEIGHT)
        .min_inner_size(320.0, 480.0)
        .resizable(true)
        .decorations(true)
        .visible(false)
        .focused(false)
        .skip_taskbar(true)
        .always_on_top(always_on_top)
        .theme(Some(tauri::Theme::Dark))
        .background_color(tauri::window::Color(0, 0, 0, 255))
        .user_agent(USER_AGENT)
        .initialization_script(init_script(token.as_deref()))
        .profile_identifier(PROFILE)
        .build()?;
    Ok(window)
}

fn install_tray(app: &tauri::App, always_on_top: bool) -> tauri::Result<MenuUi> {
    let show_hide = MenuItem::with_id(app, "show-hide", "Show", true, None::<&str>)?;
    let keep_on_top = CheckMenuItem::with_id(
        app,
        "keep-on-top",
        "Keep on top",
        true,
        always_on_top,
        None::<&str>,
    )?;
    let launch_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let launch_at_login = CheckMenuItem::with_id(
        app,
        "launch-at-login",
        "Launch at login",
        true,
        launch_enabled,
        None::<&str>,
    )?;
    let reload = MenuItem::with_id(app, "reload", "Reload", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &show_hide,
            &keep_on_top,
            &launch_at_login,
            &PredefinedMenuItem::separator(app)?,
            &reload,
            &quit,
        ],
    )?;

    // 44px artwork. The tray draws it at most 22pt, so a retina menu bar stays sharp.
    let icon = Image::from_bytes(include_bytes!("../icons/tray-template@2x.png"))?;
    let _tray = TrayIconBuilder::with_id("path")
        .icon_templated(icon)
        .tooltip("Path")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                rect,
                ..
            } = event
            {
                let origin = rect.position.to_physical::<f64>(1.0);
                let size = rect.size.to_physical::<f64>(1.0);
                let anchor = Anchor {
                    y: origin.y,
                    center_x: origin.x + size.width / 2.0,
                };
                toggle_visible(tray.app_handle(), Some(anchor));
            }
        })
        .build(app)?;

    app.on_menu_event(move |app, event| match event.id.as_ref() {
        "show-hide" => toggle_visible(app, None),
        "keep-on-top" => toggle_on_top(app),
        "launch-at-login" => toggle_login(app),
        "reload" => {
            if let Some(window) = app.get_webview_window(WINDOW) {
                let _ = window.eval("location.reload()");
            }
        }
        "quit" => app.exit(0),
        _ => {}
    });

    Ok(MenuUi {
        show_hide,
        keep_on_top,
        launch_at_login,
    })
}

fn register_shortcut(app: &AppHandle) {
    // Option-Command-3. SUPER is Command on macOS, ALT is Option. Shift is not included.
    let shortcut = Shortcut::new(Some(Modifiers::ALT | Modifiers::SUPER), Code::Digit3);
    let registered = app
        .global_shortcut()
        .on_shortcut(shortcut, |app, _, event| {
            if event.state != ShortcutState::Pressed {
                return;
            }
            let app = app.clone();
            let _ = app.clone().run_on_main_thread(move || toggle_hotkey(&app));
        });
    if let Err(error) = registered {
        eprintln!("Path: could not register ⌥⌘3 ({error}). The menu bar icon still works.");
    }
}

fn toggle_visible(app: &AppHandle, anchor: Option<Anchor>) {
    if is_visible(app) {
        hide(app);
    } else {
        show(app, anchor);
    }
}

fn toggle_hotkey(app: &AppHandle) {
    if is_visible(app) && is_focused(app) {
        hide(app);
    } else {
        show(app, None);
    }
}

fn show(app: &AppHandle, anchor: Option<Anchor>) {
    let Some(window) = app.get_webview_window(WINDOW) else {
        return;
    };
    move_to_active_space(&window);
    place_near_menu_bar(&window, anchor.as_ref());
    let _ = window.unminimize();
    let _ = window.set_always_on_top(load_prefs(app).always_on_top);
    let _ = window.show();
    let _ = window.set_focus();
    activate_window(&window);
    sync_show_label(app);
}

fn hide(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.hide();
    }
    sync_show_label(app);
}

fn is_visible(app: &AppHandle) -> bool {
    app.get_webview_window(WINDOW)
        .and_then(|window| window.is_visible().ok())
        .unwrap_or(false)
}

fn is_focused(app: &AppHandle) -> bool {
    app.get_webview_window(WINDOW)
        .and_then(|window| window.is_focused().ok())
        .unwrap_or(false)
}

fn sync_show_label(app: &AppHandle) {
    let Some(ui) = app.try_state::<MenuUi>() else {
        return;
    };
    let _ = ui
        .show_hide
        .set_text(if is_visible(app) { "Hide" } else { "Show" });
}

fn toggle_on_top(app: &AppHandle) {
    let next = !load_prefs(app).always_on_top;
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.set_always_on_top(next);
    }
    if let Some(ui) = app.try_state::<MenuUi>() {
        let _ = ui.keep_on_top.set_checked(next);
    }
    store_prefs(
        app,
        Prefs {
            always_on_top: next,
        },
    );
}

fn toggle_login(app: &AppHandle) {
    let autostart = app.autolaunch();
    let result = if autostart.is_enabled().unwrap_or(false) {
        autostart.disable()
    } else {
        autostart.enable()
    };
    if let Err(error) = result {
        eprintln!("Path: could not change launch at login ({error}).");
    }
    let enabled = autostart.is_enabled().unwrap_or(false);
    if let Some(ui) = app.try_state::<MenuUi>() {
        let _ = ui.launch_at_login.set_checked(enabled);
    }
}

fn place_near_menu_bar(window: &WebviewWindow, anchor: Option<&Anchor>) {
    let monitors = window.available_monitors().unwrap_or_default();
    let point = anchor.map(|item| (item.center_x, item.y)).or_else(|| {
        window
            .cursor_position()
            .ok()
            .map(|cursor| (cursor.x, cursor.y))
    });
    let chosen = point
        .and_then(|(x, y)| {
            monitors
                .iter()
                .find(|monitor| contains(monitor, x, y))
                .cloned()
        })
        .or_else(|| window.current_monitor().ok().flatten())
        .or_else(|| window.primary_monitor().ok().flatten())
        .or_else(|| monitors.first().cloned());
    let Some(monitor) = chosen else {
        return;
    };

    let scale = monitor.scale_factor().max(1.0);
    let outer = window.outer_size().unwrap_or(tauri::PhysicalSize {
        width: (PANEL_WIDTH * scale) as u32,
        height: ((PANEL_HEIGHT + 28.0) * scale) as u32,
    });
    let work = monitor.work_area();
    let margin = 8.0 * scale;
    let panel_w = outer.width as f64;
    let min_x = work.position.x as f64 + margin;
    let max_x = work.position.x as f64 + work.size.width as f64 - panel_w - margin;
    let desired = match anchor {
        Some(item) if item.center_x.is_finite() => item.center_x - panel_w / 2.0,
        _ => work.position.x as f64 + (work.size.width as f64 - panel_w) / 2.0,
    };
    let x = if max_x >= min_x {
        desired.clamp(min_x, max_x)
    } else {
        work.position.x as f64
    };
    let y = work.position.y as f64 + margin;
    let _ = window.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
}

fn contains(monitor: &tauri::Monitor, x: f64, y: f64) -> bool {
    let pos = monitor.position();
    let size = monitor.size();
    x >= pos.x as f64
        && y >= pos.y as f64
        && x < pos.x as f64 + size.width as f64
        && y < pos.y as f64 + size.height as f64
}

fn read_token() -> Option<String> {
    let home = std::env::var_os("HOME")?;
    let path = PathBuf::from(home).join(".config").join("path").join("token");
    let text = std::fs::read_to_string(path).ok()?;
    let token = text.trim();
    if token.is_empty() {
        None
    } else {
        Some(token.to_string())
    }
}

fn prefs_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("window.json"))
}

fn load_prefs(app: &AppHandle) -> Prefs {
    let Some(path) = prefs_path(app) else {
        return Prefs {
            always_on_top: false,
        };
    };
    let Ok(text) = std::fs::read_to_string(path) else {
        return Prefs {
            always_on_top: false,
        };
    };
    serde_json::from_str(&text).unwrap_or(Prefs {
        always_on_top: false,
    })
}

fn store_prefs(app: &AppHandle, prefs: Prefs) {
    let Some(path) = prefs_path(app) else {
        return;
    };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(bytes) = serde_json::to_vec_pretty(&prefs) {
        let _ = std::fs::write(path, bytes);
    }
}

fn move_to_active_space(window: &WebviewWindow) {
    #[cfg(target_os = "macos")]
    {
        use objc2::msg_send;
        use objc2::runtime::AnyObject;

        let Ok(ptr) = window.ns_window() else {
            return;
        };
        if ptr.is_null() {
            return;
        }
        // NSWindowCollectionBehaviorMoveToActiveSpace = 1 << 1
        // NSWindowCollectionBehaviorFullScreenAuxiliary = 1 << 8
        const MOVE_TO_ACTIVE_SPACE: usize = 1 << 1;
        const FULL_SCREEN_AUXILIARY: usize = 1 << 8;
        let ns_window = ptr.cast::<AnyObject>();
        unsafe {
            let behavior: usize = msg_send![ns_window, collectionBehavior];
            let next = behavior | MOVE_TO_ACTIVE_SPACE | FULL_SCREEN_AUXILIARY;
            let _: () = msg_send![ns_window, setCollectionBehavior: next];
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window;
    }
}

fn activate_window(window: &WebviewWindow) {
    #[cfg(target_os = "macos")]
    {
        use objc2::msg_send;
        use objc2::runtime::{AnyClass, AnyObject, Bool, Sel};

        let Ok(ptr) = window.ns_window() else {
            return;
        };
        if ptr.is_null() {
            return;
        }
        let ns_window = ptr.cast::<AnyObject>();
        let Some(class) = AnyClass::get(c"NSApplication") else {
            return;
        };
        unsafe {
            let app: *mut AnyObject = msg_send![class, sharedApplication];
            if app.is_null() {
                return;
            }
            let activate = Sel::register(c"activate");
            let responds: Bool = msg_send![app, respondsToSelector: activate];
            if responds.as_bool() {
                let _: () = msg_send![app, activate];
            } else {
                let _: () = msg_send![app, activateIgnoringOtherApps: Bool::YES];
            }
            let _: () = msg_send![ns_window, makeKeyAndOrderFront: std::ptr::null::<AnyObject>()];
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window;
    }
}
