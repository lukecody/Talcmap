//! The Talcmap desktop shell: one window around the web editor (apps/web), and the few things a
//! web page cannot do for itself: real files, a native menu bar, the window's title, updates.
//!
//! The page never gets general access to the machine. It can only call the commands listed in
//! `capabilities/main.json`, and those only touch files the user chose (see `files.rs`).
//! docs/features/platforms.md describes the whole arrangement.

mod files;
mod location;
mod menu;
mod selftest;
mod shell;
mod updates;

use tauri::{DragDropEvent, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

/// Label of the one window.
pub const MAIN: &str = "main";

/// Starts the app and runs until it quits.
pub fn run() {
  let test = selftest::SelfTest::from_env();
  let mut builder = tauri::Builder::default();

  if test.is_none() {
    // Must be the first plugin. A second launch (double-clicking another .talc on Windows)
    // hands its arguments to the running app and exits.
    builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
      files::open_paths(app, files::paths_from_args(&args, Some(std::path::Path::new(&cwd))));
      shell::focus_main(app);
    }));
    // Remembers the window's size and position. The app shows the window itself (below).
    builder = builder.plugin(
      tauri_plugin_window_state::Builder::default()
        .with_state_flags(
          tauri_plugin_window_state::StateFlags::all()
            & !tauri_plugin_window_state::StateFlags::VISIBLE,
        )
        .build(),
    );
  }

  let app = builder
    // These plugins are used from Rust only: the window has no permission to call them.
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_clipboard_manager::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .manage(shell::Shell::default())
    // Before anything else can hand the app a file: macOS may do so before set-up runs.
    .manage(files::FileAccess::default())
    .manage(menu::MenuState::default())
    .manage(updates::Pending::default())
    .manage(selftest::State::new(test.clone()))
    .invoke_handler(tauri::generate_handler![
      shell::app_info,
      shell::app_quit,
      location::current_location,
      shell::copy_text,
      shell::dialog_ask_save,
      shell::dialog_confirm,
      shell::window_close,
      shell::window_close_ack,
      shell::window_set,
      files::files_clear_recent,
      files::files_note_recent,
      files::files_pick_open,
      files::files_pick_save,
      files::files_read,
      files::files_recent,
      files::files_reveal,
      files::files_take_pending,
      files::files_write,
      menu::menu_set,
      menu::menu_update,
      selftest::selftest_begin,
      selftest::selftest_emit,
      selftest::selftest_finish,
      updates::update_check,
      updates::update_install,
    ])
    .on_menu_event(menu::on_event)
    .setup(move |app| {
      let handle = app.handle().clone();
      let testing = test.is_some();

      // A self-test must not show in the Dock, take focus or touch the user's own data.
      #[cfg(target_os = "macos")]
      if testing {
        app.set_activation_policy(tauri::ActivationPolicy::Accessory);
      }
      let store = if testing { None } else { app.path().app_config_dir().ok() };
      app.state::<files::FileAccess>().attach(store.map(|dir| dir.join("files.json")));
      if testing {
        selftest::stay_awake();
      }

      // Files named on the command line: how Windows opens a double-clicked .talc.
      // (macOS sends an "opened" event instead; see the run loop below.)
      let args: Vec<String> = std::env::args().collect();
      files::open_paths(&handle, files::paths_from_args(&args, None));

      let mut window = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()));
      if testing {
        window = window.initialization_script(selftest::PROBE);
      }
      let window = window
        .title("Talcmap")
        .inner_size(1280.0, 820.0)
        .min_inner_size(640.0, 480.0)
        .visible(false)
        // Windows: serve the app from http://tauri.localhost (Tauri's default), not https.
        // Boards are stored per origin, so this choice is permanent: changing it would hide
        // every board already on a user's machine. See docs/features/platforms.md.
        .use_https_scheme(false)
        // The self-test uses a throwaway storage area.
        .incognito(testing)
        // The window only ever shows the app itself: never a page from the network.
        .on_navigation(shell::allow_navigation)
        .build()?;

      let events = handle.clone();
      window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => shell::on_close_requested(&events, api),
        // Files dropped on the window arrive here with their real paths.
        WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
          files::open_paths(&events, paths.clone())
        }
        _ => {}
      });

      if testing {
        selftest::watchdog(handle, std::time::Duration::from_secs(60));
      } else {
        window.show()?;
      }
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("Talcmap could not start");

  app.run(|_app, _event| {
    // macOS: a .talc double-clicked in Finder, dropped on the Dock icon or passed to `open`.
    #[cfg(target_os = "macos")]
    if let tauri::RunEvent::Opened { urls } = &_event {
      let paths = urls.iter().filter_map(|url| url.to_file_path().ok()).collect();
      files::open_paths(_app, paths);
      shell::focus_main(_app);
    }
  });
}
