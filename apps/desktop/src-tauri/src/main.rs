// Talcmap desktop app. Everything is in lib.rs; this only starts it.
// On Windows, a release build has no console window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
  talcmap_lib::run();
}
