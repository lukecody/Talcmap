// Pass the release repository to the updater and grant individual commands to the shell.

use std::env;

/// Every command in src/. Keep in step with `generate_handler!` in src/lib.rs.
const COMMANDS: &[&str] = &[
  "app_info",
  "app_quit",
  "current_location",
  "copy_text",
  "dialog_ask_save",
  "dialog_confirm",
  "files_clear_recent",
  "files_note_recent",
  "files_pick_open",
  "files_pick_save",
  "files_read",
  "files_recent",
  "files_reveal",
  "files_take_pending",
  "files_write",
  "menu_set",
  "menu_update",
  "selftest_begin",
  "selftest_emit",
  "selftest_finish",
  "update_check",
  "update_install",
  "window_close",
  "window_close_ack",
  "window_set",
];

fn main() {
  // Local builds have no default repository. GitHub supplies owner/name to Actions.
  println!("cargo:rerun-if-env-changed=GITHUB_REPOSITORY");
  let repository = env::var("GITHUB_REPOSITORY").unwrap_or_default();
  if !repository.is_empty() {
    let valid = |s: &str| {
      !s.is_empty()
        && s != "."
        && s != ".."
        && s.bytes().all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
    };
    assert!(
      repository.split_once('/').is_some_and(|(owner, name)| valid(owner) && valid(name)),
      "GITHUB_REPOSITORY must be owner/name"
    );
  }
  println!("cargo:rustc-env=TALCMAP_REPOSITORY={repository}");

  tauri_build::try_build(
    tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
  )
  .expect("failed to run tauri-build");
}
