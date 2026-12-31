//! The window and the app around it: what the app is, its title and unsaved-changes marker,
//! closing and quitting, the clipboard and the two questions the app asks in native dialogs.

use std::{
  path::Path,
  sync::atomic::{AtomicBool, AtomicU64, Ordering},
  time::Duration,
};

use serde::Serialize;
use tauri::{AppHandle, CloseRequestApi, Emitter, Manager, State, Url, WebviewWindow};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::{
  DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};

use crate::{files::FileAccess, selftest, updates, MAIN};

/// Sent to the page when the user asks to close the window.
const EVENT_CLOSE: &str = "talcmap:close-requested";

/// How long the page has to answer a close request before the window closes anyway.
const CLOSE_GRACE: Duration = Duration::from_secs(2);

/// What the shell remembers about its window.
#[derive(Default)]
pub struct Shell {
  /// Set once closing has been agreed: the next close request goes straight through.
  closing: AtomicBool,
  close_requests: AtomicU64,
  close_acks: AtomicU64,
}

/// What the page is told about where it is running.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
  version: String,
  /// `macos`, `windows` or `linux`.
  os: &'static str,
  arch: &'static str,
  identifier: String,
  /// `owner/name` on GitHub.
  repository: &'static str,
  /// True when an update key is configured, so "Check for updates" can work.
  updater: bool,
  /// True when the app was started to test itself and exit.
  self_test: bool,
  reduce_transparency: bool,
}

#[tauri::command]
pub fn app_info(app: AppHandle, test: State<'_, selftest::State>) -> AppInfo {
  AppInfo {
    version: app.package_info().version.to_string(),
    os: std::env::consts::OS,
    arch: std::env::consts::ARCH,
    identifier: app.config().identifier.clone(),
    repository: updates::REPOSITORY,
    updater: updates::configured(&app),
    self_test: test.active(),
    #[cfg(target_os = "macos")]
    reduce_transparency: objc2_app_kit::NSWorkspace::sharedWorkspace()
      .accessibilityDisplayShouldReduceTransparency(),
    #[cfg(not(target_os = "macos"))]
    reduce_transparency: false,
  }
}

/// Only the app's own pages may load in the window.
pub fn allow_navigation(url: &Url) -> bool {
  let host = url.host_str().unwrap_or_default();
  match url.scheme() {
    // macOS and Linux serve the app from tauri://localhost.
    "tauri" => host == "localhost",
    // Windows serves it from http://tauri.localhost; `tauri dev` uses the Vite dev server.
    "http" => {
      host == "tauri.localhost" || (cfg!(dev) && (host == "localhost" || host == "127.0.0.1"))
    }
    _ => false,
  }
}

/// Brings the window to the front (a second launch, or a file opened from Finder).
pub fn focus_main(app: &AppHandle) {
  // A self-test never shows its window.
  if app.state::<selftest::State>().active() {
    return;
  }
  if let Some(window) = app.get_webview_window(MAIN) {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
  }
}

/// The user asked to close the window. The page is asked first, so it can save what is pending
/// and offer to save a board whose file is behind; it answers with `window_close`.
pub fn on_close_requested(app: &AppHandle, api: &CloseRequestApi) {
  let shell = app.state::<Shell>();
  if shell.closing.load(Ordering::SeqCst) || app.state::<selftest::State>().active() {
    return;
  }
  api.prevent_close();
  let request = shell.close_requests.fetch_add(1, Ordering::SeqCst) + 1;
  let _ = app.emit_to(MAIN, EVENT_CLOSE, ());
  // A page that does not answer (still loading, or stuck) must not trap the window open.
  let app = app.clone();
  std::thread::spawn(move || {
    std::thread::sleep(CLOSE_GRACE);
    let shell = app.state::<Shell>();
    if shell.close_acks.load(Ordering::SeqCst) < request {
      close_now(&app);
    }
  });
}

fn close_now(app: &AppHandle) {
  app.state::<Shell>().closing.store(true, Ordering::SeqCst);
  if let Some(window) = app.get_webview_window(MAIN) {
    let _ = window.destroy();
  }
}

/// The page heard the close request and is dealing with it.
#[tauri::command]
pub fn window_close_ack(shell: State<'_, Shell>) {
  shell.close_acks.store(shell.close_requests.load(Ordering::SeqCst), Ordering::SeqCst);
}

/// Closes the window. The page calls this once nothing is left to save.
#[tauri::command]
pub fn window_close(app: AppHandle) {
  close_now(&app);
}

/// Quits the app. The page calls this once nothing is left to save.
#[tauri::command]
pub fn app_quit(app: AppHandle) {
  app.state::<Shell>().closing.store(true, Ordering::SeqCst);
  app.exit(0);
}

/// Sets the window's title, and marks it as having changes its file does not have yet.
/// `path` is the board's file, shown as the title bar's icon on macOS.
#[tauri::command]
pub fn window_set(
  window: WebviewWindow,
  access: State<'_, FileAccess>,
  title: String,
  edited: bool,
  path: Option<String>,
) -> Result<(), String> {
  window.set_title(&title).map_err(|e| e.to_string())?;
  let path = path.filter(|p| access.is_granted(Path::new(p)));
  set_document_state(&window, edited, path.as_deref());
  Ok(())
}

/// macOS: the dot in the close button, and the file's icon in the title bar.
#[cfg(target_os = "macos")]
fn set_document_state(window: &WebviewWindow, edited: bool, path: Option<&str>) {
  use objc2::{msg_send, runtime::AnyObject};
  use objc2_foundation::NSString;

  let Ok(pointer) = window.ns_window() else { return };
  let pointer = pointer as usize;
  let file = path.unwrap_or_default().to_string();
  // AppKit must be called on the main thread.
  let _ = window.run_on_main_thread(move || {
    let ns_window = pointer as *mut AnyObject;
    if ns_window.is_null() {
      return;
    }
    let file = NSString::from_str(&file);
    // SAFETY: `ns_window` is this window's NSWindow, alive while the window is; both
    // selectors are plain NSWindow setters taking a BOOL and an NSString.
    unsafe {
      let _: () = msg_send![ns_window, setDocumentEdited: edited];
      let _: () = msg_send![ns_window, setRepresentedFilename: &*file];
    }
  });
}

/// Other systems have no such marker: the page puts one in the title instead.
#[cfg(not(target_os = "macos"))]
fn set_document_state(_window: &WebviewWindow, _edited: bool, _path: Option<&str>) {}

/// Puts text on the clipboard.
#[tauri::command]
pub fn copy_text(app: AppHandle, text: String) -> Result<(), String> {
  app.clipboard().write_text(text).map_err(|e| e.to_string())
}

/// Asks whether to save a board to its file before closing: `save`, `discard` or `cancel`.
#[tauri::command]
pub async fn dialog_ask_save(
  window: WebviewWindow,
  test: State<'_, selftest::State>,
  name: String,
) -> Result<&'static str, String> {
  // A self-test has nobody to answer, and must never put a dialog on the screen.
  if test.active() {
    return Ok("cancel");
  }
  let answer = window
    .dialog()
    .message("Your changes are kept in Talcmap either way. The file is only written when you save.")
    .title(format!("Save changes to “{name}”?"))
    .kind(MessageDialogKind::Warning)
    .parent(&window)
    .buttons(MessageDialogButtons::YesNoCancelCustom(
      "Save".into(),
      "Don’t Save".into(),
      "Cancel".into(),
    ))
    .blocking_show_with_result();
  Ok(match answer {
    MessageDialogResult::Yes | MessageDialogResult::Ok => "save",
    MessageDialogResult::No => "discard",
    MessageDialogResult::Custom(label) if label == "Save" => "save",
    MessageDialogResult::Custom(label) if label == "Don’t Save" => "discard",
    _ => "cancel",
  })
}

/// Asks a yes-or-no question. Resolves to true when the user chose `ok`.
#[tauri::command]
pub async fn dialog_confirm(
  window: WebviewWindow,
  title: String,
  message: String,
  ok: String,
  test: State<'_, selftest::State>,
) -> Result<bool, String> {
  if test.active() {
    return Ok(false);
  }
  let answer = window
    .dialog()
    .message(message)
    .title(title)
    .kind(MessageDialogKind::Warning)
    .parent(&window)
    .buttons(MessageDialogButtons::OkCancelCustom(ok.clone(), "Cancel".into()))
    .blocking_show_with_result();
  Ok(match answer {
    MessageDialogResult::Ok | MessageDialogResult::Yes => true,
    MessageDialogResult::Custom(label) => label == ok,
    _ => false,
  })
}
