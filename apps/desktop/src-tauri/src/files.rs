//! Real files. The rule that keeps this safe: the page can never name a path of its own. It
//! can only read and write paths the user chose, which this module remembers ("granted"):
//!
//!   - picked in an open or save dialog,
//!   - opened with the app (double-click, the Dock, the command line, a drop on the window).
//!
//! Granted paths and the recent list are kept in `files.json` in the app's config folder, so a
//! board linked to a file can still be saved to it after a restart.

use std::{
  fs, io,
  io::{Read, Write},
  path::{Path, PathBuf},
  sync::Mutex,
};

use serde::{Deserialize, Serialize};
use tauri::{
  http::HeaderMap,
  ipc::{InvokeBody, Request, Response},
  AppHandle, Emitter, Manager, State, WebviewWindow,
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::MAIN;

/// Sent to the page with files to open, once it has said it is ready.
const EVENT_OPEN: &str = "talcmap:open-files";
const MAX_GRANTED: usize = 400;
const MAX_RECENT: usize = 12;

/// A file as the page sees it.
#[derive(Clone, Serialize)]
pub struct FileInfo {
  path: String,
  name: String,
}

impl FileInfo {
  fn of(path: &Path) -> Self {
    Self {
      path: path.to_string_lossy().into_owned(),
      name: path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
    }
  }
}

/// A file type for a dialog: a name and extensions without their dots.
#[derive(Deserialize)]
pub struct Filter {
  name: String,
  extensions: Vec<String>,
}

#[derive(Default, Serialize, Deserialize)]
struct Saved {
  /// Paths the user chose, most recent first.
  #[serde(default)]
  granted: Vec<PathBuf>,
  /// Boards opened or saved lately, most recent first.
  #[serde(default)]
  recent: Vec<PathBuf>,
}

#[derive(Default)]
struct Inner {
  saved: Saved,
  /// Files waiting for the page to be ready.
  pending: Vec<PathBuf>,
  ready: bool,
}

/// Which files the page may touch, the recent list, and files waiting to be opened.
#[derive(Default)]
pub struct FileAccess {
  /// Where the lists are kept. None until the app has set up, and in a self-test (where
  /// nothing is written).
  store: Mutex<Option<PathBuf>>,
  inner: Mutex<Inner>,
}

fn to_front(list: &mut Vec<PathBuf>, path: &Path, max: usize) {
  list.retain(|p| p != path);
  list.insert(0, path.to_path_buf());
  list.truncate(max);
}

impl FileAccess {
  /// Reads the lists kept in `store`, and keeps them there from now on. Files granted before
  /// this (macOS can hand over a double-clicked file before the app has set up) stay granted.
  pub fn attach(&self, store: Option<PathBuf>) {
    let saved = store
      .as_ref()
      .and_then(|path| fs::read(path).ok())
      .and_then(|bytes| serde_json::from_slice::<Saved>(&bytes).ok())
      .unwrap_or_default();
    *self.store.lock().unwrap() = store;
    let mut inner = self.inner.lock().unwrap();
    let early = std::mem::replace(&mut inner.saved, saved);
    for path in early.granted.iter().rev() {
      to_front(&mut inner.saved.granted, path, MAX_GRANTED);
    }
    if !early.granted.is_empty() {
      self.persist(&inner.saved);
    }
  }

  fn persist(&self, saved: &Saved) {
    let Some(store) = self.store.lock().unwrap().clone() else { return };
    if let Some(dir) = store.parent() {
      let _ = fs::create_dir_all(dir);
    }
    if let Ok(json) = serde_json::to_vec_pretty(saved) {
      let _ = write_atomic(&store, &json);
    }
  }

  /// Remembers that the user chose this path.
  pub fn grant(&self, path: &Path) {
    let mut inner = self.inner.lock().unwrap();
    to_front(&mut inner.saved.granted, path, MAX_GRANTED);
    self.persist(&inner.saved);
  }

  /// True when the user chose this path at some point.
  pub fn is_granted(&self, path: &Path) -> bool {
    self.inner.lock().unwrap().saved.granted.iter().any(|p| p == path)
  }

  fn checked(&self, path: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(path);
    if self.is_granted(&path) {
      Ok(path)
    } else {
      Err("Talcmap can only use files you have opened or saved.".into())
    }
  }
}

/// A fingerprint of a file's contents: its length and a 32-bit FNV-1a hash, both in hex. The
/// page computes the same thing (apps/web/src/platform/stamp.ts); the two must agree.
pub fn stamp(bytes: &[u8]) -> String {
  format!("{:x}-{:08x}", bytes.len(), hash_chunk(0x811c_9dc5, bytes))
}

fn hash_chunk(mut hash: u32, bytes: &[u8]) -> u32 {
  for byte in bytes {
    hash ^= u32::from(*byte);
    hash = hash.wrapping_mul(0x0100_0193);
  }
  hash
}

// A board may contain large embedded maps. Avoid loading a second complete copy
// during Save, and reject obvious length changes before reading the contents.
fn matches_stamp(path: &Path, expected: &str) -> io::Result<bool> {
  let mut file = fs::File::open(path)?;
  let len = file.metadata()?.len();
  if expected.split_once('-').map(|(size, _)| size) != Some(format!("{len:x}").as_str()) {
    return Ok(false);
  }
  let mut hash = 0x811c_9dc5;
  let mut count = 0u64;
  let mut chunk = [0u8; 65536];
  loop {
    let n = match file.read(&mut chunk) {
      Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
      result => result?,
    };
    if n == 0 {
      return Ok(expected == format!("{count:x}-{hash:08x}"));
    }
    hash = hash_chunk(hash, &chunk[..n]);
    count += n as u64;
  }
}

/// Writes through a temporary file beside the target, so a crash cannot leave half a file.
/// Never truncate the original when space runs out or replacement is refused.
fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
  let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
  let temp = path.with_file_name(format!(".{name}.{}.tmp", std::process::id()));
  let mut file = fs::File::create_new(&temp)?;
  let result = (|| {
    if let Ok(meta) = fs::metadata(path) {
      // Windows refuses to replace a read-only target. Copying its attribute would
      // also prevent cleanup of our temporary file after the failed rename.
      #[cfg(windows)]
      if meta.permissions().readonly() {
        return Err(io::Error::new(io::ErrorKind::PermissionDenied, "The file is read-only."));
      }
      file.set_permissions(meta.permissions())?;
    }
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::rename(&temp, path)
  })();
  if result.is_err() {
    let _ = fs::remove_file(&temp);
  }
  result
}

/// The file paths among command-line arguments (the first is the program itself).
pub fn paths_from_args(args: &[String], cwd: Option<&Path>) -> Vec<PathBuf> {
  args
    .iter()
    .skip(1)
    .filter(|arg| !arg.starts_with('-'))
    .map(|arg| {
      let path = PathBuf::from(arg);
      match cwd {
        Some(cwd) if path.is_relative() => cwd.join(path),
        _ => path,
      }
    })
    // A link can outlive this process and its working directory. Avoid canonicalize,
    // which would resolve symlinks and introduce verbatim paths on Windows.
    .filter_map(|path| std::path::absolute(path).ok())
    .filter(|path| path.is_file())
    .collect()
}

/// Opens files in the app: now if the page is ready, otherwise as soon as it asks.
pub fn open_paths(app: &AppHandle, paths: Vec<PathBuf>) {
  let paths: Vec<PathBuf> = paths.into_iter().filter(|p| p.is_file()).collect();
  if paths.is_empty() {
    return;
  }
  let Some(access) = app.try_state::<FileAccess>() else { return };
  for path in &paths {
    access.grant(path);
  }
  let ready = {
    let mut inner = access.inner.lock().unwrap();
    if !inner.ready {
      inner.pending.extend(paths.iter().cloned());
    }
    inner.ready
  };
  if ready {
    let files: Vec<FileInfo> = paths.iter().map(|p| FileInfo::of(p)).collect();
    let _ = app.emit_to(MAIN, EVENT_OPEN, files);
  }
}

/// The page is ready: hands over any files that arrived before it was.
#[tauri::command]
pub fn files_take_pending(access: State<'_, FileAccess>) -> Vec<FileInfo> {
  let mut inner = access.inner.lock().unwrap();
  inner.ready = true;
  inner.pending.drain(..).map(|p| FileInfo::of(&p)).collect()
}

fn with_filters(
  mut dialog: tauri_plugin_dialog::FileDialogBuilder<tauri::Wry>,
  filters: &[Filter],
) -> tauri_plugin_dialog::FileDialogBuilder<tauri::Wry> {
  for filter in filters {
    let extensions: Vec<&str> = filter.extensions.iter().map(String::as_str).collect();
    dialog = dialog.add_filter(&filter.name, &extensions);
  }
  dialog
}

/// Shows the open dialog. Resolves to the chosen file, now granted, or nothing.
#[tauri::command]
pub async fn files_pick_open(
  window: WebviewWindow,
  access: State<'_, FileAccess>,
  filters: Vec<Filter>,
) -> Result<Option<FileInfo>, String> {
  let dialog = with_filters(window.dialog().file().set_parent(&window), &filters);
  let Some(picked) = dialog.blocking_pick_file() else { return Ok(None) };
  let path = picked.into_path().map_err(|e| e.to_string())?;
  access.grant(&path);
  Ok(Some(FileInfo::of(&path)))
}

/// Shows the save dialog. Resolves to the chosen path, now granted, or nothing. The dialog
/// itself asks before replacing a file that exists.
#[tauri::command]
pub async fn files_pick_save(
  window: WebviewWindow,
  access: State<'_, FileAccess>,
  name: String,
  filters: Vec<Filter>,
) -> Result<Option<FileInfo>, String> {
  let dialog =
    with_filters(window.dialog().file().set_parent(&window).set_file_name(name), &filters);
  let Some(picked) = dialog.blocking_save_file() else { return Ok(None) };
  let path = picked.into_path().map_err(|e| e.to_string())?;
  access.grant(&path);
  Ok(Some(FileInfo::of(&path)))
}

/// Reads a granted file. The page gets the bytes as they are.
#[tauri::command(async)]
pub fn files_read(access: State<'_, FileAccess>, path: String) -> Result<Response, String> {
  let path = access.checked(&path)?;
  fs::read(&path).map(Response::new).map_err(|e| format!("Could not read the file: {e}"))
}

/// What became of a write.
#[derive(Serialize)]
#[serde(tag = "result", rename_all = "kebab-case")]
pub enum WriteOutcome {
  /// Written. `stamp` is the fingerprint of what is on disk now.
  Written { stamp: String },
  /// Not written: the file is no longer what the page last saw.
  Changed,
}

fn header(headers: &HeaderMap, name: &str) -> Option<String> {
  let raw = headers.get(name)?.to_str().ok()?;
  // Percent-decoding: header values are ASCII, paths are not.
  let bytes = raw.as_bytes();
  let mut out = Vec::with_capacity(bytes.len());
  let mut i = 0;
  while i < bytes.len() {
    let hex = (bytes[i] == b'%').then(|| raw.get(i + 1..i + 3)).flatten();
    match hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
      Some(byte) => {
        out.push(byte);
        i += 3;
      }
      None => {
        out.push(bytes[i]);
        i += 1;
      }
    }
  }
  String::from_utf8(out).ok()
}

/// Writes a granted file. The body is the bytes; the path comes in the `x-talcmap-path`
/// header (percent-encoded). With `x-talcmap-expect`, nothing is written unless the file on
/// disk still has that stamp (or is not there), so a change made elsewhere is never
/// overwritten without the user being asked.
#[tauri::command(async)]
pub fn files_write(
  request: Request<'_>,
  access: State<'_, FileAccess>,
) -> Result<WriteOutcome, String> {
  let path = header(request.headers(), "x-talcmap-path").ok_or("No file was named.")?;
  let path = access.checked(&path)?;
  let InvokeBody::Raw(bytes) = request.body() else {
    return Err("The file's contents were not sent as bytes.".into());
  };
  if let Some(expect) = header(request.headers(), "x-talcmap-expect") {
    match matches_stamp(&path, &expect) {
      Ok(false) => return Ok(WriteOutcome::Changed),
      Err(error) if error.kind() != io::ErrorKind::NotFound => {
        return Err(format!("Could not check the previous file: {error}"));
      }
      _ => {}
    }
  }
  write_atomic(&path, bytes).map_err(|e| format!("Could not write the file: {e}"))?;
  Ok(WriteOutcome::Written { stamp: stamp(bytes) })
}

/// Boards opened or saved lately that are still there, most recent first.
#[tauri::command(async)]
pub fn files_recent(access: State<'_, FileAccess>) -> Vec<FileInfo> {
  // A disconnected share can take seconds to answer. Never hold the grants lock
  // or block the window thread while checking whether recent files exist.
  let recent = access.inner.lock().unwrap().saved.recent.clone();
  recent.iter().filter(|p| p.is_file()).map(|p| FileInfo::of(p)).collect()
}

/// Puts a granted file at the top of the recent list.
#[tauri::command(async)]
pub fn files_note_recent(access: State<'_, FileAccess>, path: String) -> Result<(), String> {
  let path = access.checked(&path)?;
  let mut inner = access.inner.lock().unwrap();
  if inner.saved.recent.first() == Some(&path) {
    return Ok(());
  }
  to_front(&mut inner.saved.recent, &path, MAX_RECENT);
  access.persist(&inner.saved);
  Ok(())
}

/// Empties the recent list. Files stay granted, so linked boards can still be saved.
#[tauri::command]
pub fn files_clear_recent(access: State<'_, FileAccess>) {
  let mut inner = access.inner.lock().unwrap();
  inner.saved.recent.clear();
  access.persist(&inner.saved);
}

/// Shows a granted file in Finder or Explorer.
#[tauri::command]
pub fn files_reveal(
  app: AppHandle,
  access: State<'_, FileAccess>,
  path: String,
) -> Result<(), String> {
  let path = access.checked(&path)?;
  app.opener().reveal_item_in_dir(path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn stamps_match_the_page() {
    // The same values are asserted in apps/web/test/desktop.test.ts.
    assert_eq!(stamp(b""), "0-811c9dc5");
    assert_eq!(stamp(b"a"), "1-e40c292c");
    assert_eq!(stamp(b"talcmap"), "7-8ba96e47");
    assert_eq!(stamp("Ünïcödé ✓".as_bytes()), "f-4dec1269");
  }

  #[test]
  fn streamed_checks_match_browser_stamps_across_buffer_boundaries() {
    let path = std::env::temp_dir().join(format!("talcmap-stamp-{}.talc", std::process::id()));
    for len in [0, 1, 65535, 65536, 65537, 200001] {
      let mut data = vec![33; len];
      fs::write(&path, &data).unwrap();
      assert!(matches_stamp(&path, &stamp(&data)).unwrap());
      if len > 0 {
        data[len - 1] ^= 1;
        assert!(!matches_stamp(&path, &stamp(&data)).unwrap());
      }
      data.push(1);
      assert!(!matches_stamp(&path, &stamp(&data)).unwrap());
    }
    fs::remove_file(&path).unwrap();
    assert_eq!(matches_stamp(&path, "").unwrap_err().kind(), io::ErrorKind::NotFound);
  }

  #[test]
  fn only_granted_paths_pass() {
    let access = FileAccess::default();
    let path = PathBuf::from("/tmp/plan.talc");
    assert!(access.checked("/tmp/plan.talc").is_err());
    access.grant(&path);
    assert_eq!(access.checked("/tmp/plan.talc").unwrap(), path);
    assert!(access.checked("/tmp/other.talc").is_err());
    assert!(access.checked("/tmp/../tmp/plan.talc").is_err());
  }

  #[test]
  fn grants_survive_a_restart_and_are_capped() {
    let dir = std::env::temp_dir().join(format!("talcmap-test-{}", std::process::id()));
    let store = dir.join("files.json");
    let access = FileAccess::default();
    access.attach(Some(store.clone()));
    for i in 0..(MAX_GRANTED + 5) {
      access.grant(&PathBuf::from(format!("/tmp/{i}.talc")));
    }
    let again = FileAccess::default();
    // A file handed over before the app has set up stays granted once it has.
    again.grant(Path::new("/tmp/early.talc"));
    again.attach(Some(store));
    assert!(again.is_granted(Path::new("/tmp/early.talc")));
    assert!(again.is_granted(Path::new("/tmp/404.talc")));
    assert!(!again.is_granted(Path::new("/tmp/0.talc")));
    let _ = fs::remove_dir_all(dir);
  }

  #[test]
  fn headers_are_percent_decoded() {
    let mut headers = HeaderMap::new();
    headers.insert("x-talcmap-path", "/boards/Op%20GREY%20HERON%20%E2%9C%93.talc".parse().unwrap());
    assert_eq!(header(&headers, "x-talcmap-path").unwrap(), "/boards/Op GREY HERON ✓.talc");
    assert!(header(&headers, "x-talcmap-expect").is_none());
  }

  #[test]
  fn arguments_that_are_files_are_opened() {
    let dir = std::env::temp_dir().join(format!("talcmap-args-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("plan.talc"), "{}").unwrap();
    let args: Vec<String> =
      ["talcmap", "--flag", "plan.talc", "missing.talc"].map(String::from).to_vec();
    assert_eq!(paths_from_args(&args, Some(&dir)), vec![dir.join("plan.talc")]);
    let _ = fs::remove_dir_all(dir);
  }

  #[test]
  fn first_launch_keeps_an_absolute_path_for_reopening() {
    let args = ["talcmap".to_string(), "Cargo.toml".to_string()];
    assert_eq!(
      paths_from_args(&args, None),
      vec![std::env::current_dir().unwrap().join("Cargo.toml")]
    );
  }

  #[cfg(windows)]
  #[test]
  fn read_only_board_stays_intact_without_a_stranded_temp_file() {
    let dir = std::env::temp_dir().join(format!("talcmap-readonly-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    let path = dir.join("Board ✓.talc");
    fs::write(&path, b"original").unwrap();
    let original = fs::metadata(&path).unwrap().permissions();
    let mut locked = original.clone();
    locked.set_readonly(true);
    fs::set_permissions(&path, locked).unwrap();
    let result = write_atomic(&path, b"replacement");
    fs::set_permissions(&path, original).unwrap();
    assert_eq!(result.unwrap_err().kind(), io::ErrorKind::PermissionDenied);
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
    fs::remove_dir_all(dir).unwrap();
  }

  #[test]
  fn writing_replaces_the_whole_file() {
    let dir = std::env::temp_dir().join(format!("talcmap-write-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    let path = dir.join("plan.talc");
    write_atomic(&path, b"one").unwrap();
    write_atomic(&path, b"two, longer").unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"two, longer");
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
    let collision = dir.join(format!(".plan.talc.{}.tmp", std::process::id()));
    fs::write(&collision, b"busy").unwrap();
    assert!(write_atomic(&path, b"three").is_err());
    assert_eq!(fs::read(&path).unwrap(), b"two, longer");
    assert_eq!(fs::read(&collision).unwrap(), b"busy");
    let _ = fs::remove_dir_all(dir);
  }
}
