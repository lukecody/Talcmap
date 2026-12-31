//! The self-test: start the real app with no window showing, let the page check itself and the
//! bridge to this shell, print the result and exit. It is how a build is checked on a machine
//! with nobody watching (and in CI).
//!
//!   Talcmap --self-test             prints one line: TALCMAP-SELF-TEST {json}
//!   Talcmap --self-test=/tmp/r.json also writes the JSON to that file
//!   TALCMAP_SELF_TEST=/tmp/r.json   the same, from the environment
//!   --self-test-expect=plan.talc    also wait for a file of that name to be opened with the app
//!
//! Exit code 0 when every check passed, 1 when one failed, 2 when the page never reported.
//! The checks themselves are in apps/web/src/features/desktop/selftest.ts.

use std::{
  path::PathBuf,
  sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
  },
  time::Duration,
};

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};

use crate::{files::FileAccess, MAIN};

/// Runs in the page before anything else, in a self-test only. It keeps a note of whatever goes
/// wrong from the very start, for the report. It also stands in for animation frames: a page
/// with no window showing is given none, and the map waits for one before it loads, so
/// without this the test could never see the map draw. Nothing else about the page changes.
pub const PROBE: &str = r#"
window.requestAnimationFrame = function (run) {
  return setTimeout(function () { run(performance.now()); }, 16);
};
window.cancelAnimationFrame = function (id) { clearTimeout(id); };
window.__talcmapProblems = [];
window.__talcmapTrail = [];
addEventListener('error', function (e) {
  var where = e.target && (e.target.src || e.target.href);
  window.__talcmapProblems.push('error: ' + (e.message || where || 'unknown'));
}, true);
addEventListener('unhandledrejection', function (e) {
  window.__talcmapProblems.push('rejection: ' + ((e.reason && e.reason.message) || e.reason));
});
document.addEventListener('securitypolicyviolation', function (e) {
  window.__talcmapProblems.push('csp: ' + e.violatedDirective + ' blocked ' + (e.blockedURI || 'inline'));
});
"#;

/// Asked of a page that has not reported in time: say how far it got.
const DIAGNOSE: &str = r#"
(function () {
  var handle = window.__talcmap;
  var page = {
    origin: location.origin,
    readyState: document.readyState,
    title: document.title,
    visibility: document.visibilityState,
    started: !!handle,
    state: handle && handle.state ? handle.state() : null,
    text: (document.body ? document.body.innerText : '').slice(0, 160),
  };
  window.__TAURI_INTERNALS__.invoke('selftest_finish', {
    report: {
      ok: false,
      error: 'The page did not finish its checks in time.',
      page: page,
      problems: window.__talcmapProblems || [],
      trail: window.__talcmapTrail || [],
    },
  });
})();
"#;

/// A request to run the self-test.
#[derive(Clone)]
pub struct SelfTest {
  /// Where to write the report as well as printing it.
  out: Option<PathBuf>,
  /// Name of a file the test should see arrive (opened with the app at launch).
  expect: Option<String>,
}

impl SelfTest {
  /// Reads the request from the command line or the environment.
  pub fn from_env() -> Option<Self> {
    let expect =
      std::env::args().find_map(|arg| arg.strip_prefix("--self-test-expect=").map(String::from));
    let from = |value: &str| Self {
      out: (!value.is_empty() && value != "1").then(|| PathBuf::from(value)),
      expect: expect.clone(),
    };
    for arg in std::env::args().skip(1) {
      if arg == "--self-test" {
        return Some(from(""));
      }
      if let Some(path) = arg.strip_prefix("--self-test=") {
        return Some(from(path));
      }
    }
    std::env::var("TALCMAP_SELF_TEST").ok().filter(|v| !v.is_empty()).map(|v| from(&v))
  }
}

/// The self-test in progress, if there is one.
pub struct State {
  request: Option<SelfTest>,
  dir: Mutex<Option<PathBuf>>,
  done: AtomicBool,
}

impl State {
  pub fn new(request: Option<SelfTest>) -> Self {
    Self { request, dir: Mutex::new(None), done: AtomicBool::new(false) }
  }

  /// True when the app was started to test itself.
  pub fn active(&self) -> bool {
    self.request.is_some()
  }
}

/// Where the page may write its test file.
#[derive(Serialize)]
pub struct Begin {
  /// A path in a fresh temporary folder, already granted.
  file: String,
  /// Name of a file that should arrive from outside, when the test was started with one.
  expect: Option<String>,
}

/// Makes a temporary folder and grants one file in it, for the page to write and read back.
#[tauri::command]
pub fn selftest_begin(
  state: tauri::State<'_, State>,
  access: tauri::State<'_, FileAccess>,
) -> Result<Begin, String> {
  if !state.active() {
    return Err("Not in a self-test.".into());
  }
  let dir = std::env::temp_dir().join(format!("talcmap-selftest-{}", std::process::id()));
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  let file = dir.join("self-test ✓.talc");
  access.grant(&file);
  *state.dir.lock().unwrap() = Some(dir);
  let expect = state.request.as_ref().and_then(|request| request.expect.clone());
  Ok(Begin { file: file.to_string_lossy().into_owned(), expect })
}

/// Sends the page an event as the shell would (a menu item chosen, say), so the test can check
/// that the page acts on it.
#[tauri::command]
pub fn selftest_emit(
  app: AppHandle,
  state: tauri::State<'_, State>,
  event: String,
  payload: Value,
) -> Result<(), String> {
  if !state.active() {
    return Err("Not in a self-test.".into());
  }
  app.emit_to(MAIN, &event, payload).map_err(|e| e.to_string())
}

/// The page's report. Prints it and exits.
#[tauri::command]
pub fn selftest_finish(
  app: AppHandle,
  state: tauri::State<'_, State>,
  report: Value,
) -> Result<(), String> {
  if !state.active() {
    return Err("Not in a self-test.".into());
  }
  let code = if report["ok"] == json!(true) { 0 } else { 1 };
  finish(&app, report, code);
  Ok(())
}

fn finish(app: &AppHandle, mut report: Value, code: i32) {
  let state = app.state::<State>();
  if state.done.swap(true, Ordering::SeqCst) {
    return;
  }
  if let Some(object) = report.as_object_mut() {
    object.insert(
      "shell".into(),
      json!({
        "version": app.package_info().version.to_string(),
        "identifier": app.config().identifier,
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
      }),
    );
  }
  println!("TALCMAP-SELF-TEST {report}");
  if let Some(out) = state.request.as_ref().and_then(|r| r.out.as_ref()) {
    let _ = std::fs::write(out, serde_json::to_vec_pretty(&report).unwrap_or_default());
  }
  if let Some(dir) = state.dir.lock().unwrap().take() {
    let _ = std::fs::remove_dir_all(dir);
  }
  app.exit(code);
}

/// macOS slows an app that has no window showing ("App Nap"), which can stall the test for
/// minutes. This tells the system the app is busy for as long as it runs.
#[cfg(target_os = "macos")]
pub fn stay_awake() {
  use objc2_foundation::{NSActivityOptions, NSProcessInfo, NSString};
  let activity = NSProcessInfo::processInfo().beginActivityWithOptions_reason(
    NSActivityOptions::UserInitiatedAllowingIdleSystemSleep,
    &NSString::from_str("Talcmap self-test"),
  );
  // Kept until the process exits.
  std::mem::forget(activity);
}

/// Only macOS naps apps.
#[cfg(not(target_os = "macos"))]
pub fn stay_awake() {}

/// Gives up if the page has not reported in time: asks it how far it got, then exits.
pub fn watchdog(app: AppHandle, limit: Duration) {
  std::thread::spawn(move || {
    std::thread::sleep(limit);
    if app.state::<State>().done.load(Ordering::SeqCst) {
      return;
    }
    if let Some(window) = app.get_webview_window(MAIN) {
      let _ = window.eval(DIAGNOSE);
    }
    std::thread::sleep(Duration::from_secs(4));
    let report = json!({
      "ok": false,
      "error": format!("The page did not answer within {} seconds.", limit.as_secs() + 4),
    });
    finish(&app, report, 2);
  });
}
