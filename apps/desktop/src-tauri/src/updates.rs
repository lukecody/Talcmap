//! Signed desktop updates. Checks are manual unless enabled by the user.

use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, State, Url};
use tauri_plugin_updater::{Update, UpdaterExt};

/// `owner/name` on GitHub, or empty for an unconfigured build.
pub const REPOSITORY: &str = env!("TALCMAP_REPOSITORY");

const MANIFEST: &str = "https://talcmap.com/updates/latest.json";

/// An update that was found and can be installed.
#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

/// True when this build can check for updates: a public key is configured.
pub fn configured(app: &AppHandle) -> bool {
  app
    .config()
    .plugins
    .0
    .get("updater")
    .and_then(|updater| updater.get("pubkey"))
    .and_then(|key| key.as_str())
    .is_some_and(|key| !key.trim().is_empty())
}

/// What a check found.
#[derive(Serialize)]
#[serde(tag = "status", rename_all = "kebab-case")]
pub enum UpdateStatus {
  /// This build has no update key: it cannot check.
  Disabled,
  /// Nothing newer.
  Current { version: String },
  /// A newer version, ready to install with `update_install`.
  Available { version: String, current: String, notes: Option<String> },
}

/// Asks talcmap.com whether there is a newer version.
#[tauri::command]
pub async fn update_check(
  app: AppHandle,
  pending: State<'_, Pending>,
) -> Result<UpdateStatus, String> {
  if !configured(&app) {
    return Ok(UpdateStatus::Disabled);
  }
  *pending.0.lock().unwrap() = None;
  let endpoint = Url::parse(MANIFEST).map_err(|e| e.to_string())?;
  let updater = app
    .updater_builder()
    .endpoints(vec![endpoint])
    .map_err(|e| e.to_string())?
    .build()
    .map_err(|e| e.to_string())?;
  match updater.check().await.map_err(|e| e.to_string())? {
    Some(update) => {
      let status = UpdateStatus::Available {
        version: update.version.clone(),
        current: update.current_version.clone(),
        notes: update.body.clone(),
      };
      *pending.0.lock().unwrap() = Some(update);
      Ok(status)
    }
    None => Ok(UpdateStatus::Current { version: app.package_info().version.to_string() }),
  }
}

/// Downloads and installs the update found by `update_check`, then restarts the app. The
/// download is checked against the public key before anything is installed.
#[tauri::command]
pub async fn update_install(app: AppHandle, pending: State<'_, Pending>) -> Result<(), String> {
  let update = pending.0.lock().unwrap().take().ok_or("Check for updates first.")?;
  update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
  app.restart();
}
