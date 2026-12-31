//! The native menu bar. The page describes it (it is built from the app's command registry,
//! in apps/web/src/features/desktop/menu.ts) and this module makes it real. Choosing an item
//! sends its id back to the page, which runs the command. Standard items (Cut, Copy, Paste,
//! Hide, Minimise...) are the system's own and need no code.

use std::{collections::HashMap, sync::Mutex};

use serde::Deserialize;
use tauri::{
  menu::{
    AboutMetadataBuilder, Menu, MenuEvent, MenuItem, MenuItemBuilder, PredefinedMenuItem, Submenu,
  },
  AppHandle, Emitter, State, Wry,
};

use crate::MAIN;

/// Sent to the page with the id of the item chosen.
const EVENT_MENU: &str = "talcmap:menu";

/// One entry of a menu, as the page describes it.
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Node {
  /// A command of the app. `accelerator` is in Tauri's form, for example `CmdOrCtrl+S`.
  Item {
    id: String,
    label: String,
    #[serde(default)]
    accelerator: Option<String>,
    #[serde(default)]
    enabled: bool,
  },
  Separator,
  /// One of the system's own items: `about`, `hide`, `quit`, `copy`...
  Native {
    role: String,
    #[serde(default)]
    label: Option<String>,
  },
  /// A menu inside a menu. `role` marks the Window and Help menus for macOS.
  Submenu {
    label: String,
    #[serde(default)]
    role: Option<String>,
    items: Vec<Node>,
  },
}

/// The items of the current menu that can be switched on and off, by id.
#[derive(Default)]
pub struct MenuState {
  items: Mutex<HashMap<String, MenuItem<Wry>>>,
}

fn native(
  app: &AppHandle,
  role: &str,
  label: Option<&str>,
) -> tauri::Result<PredefinedMenuItem<Wry>> {
  match role {
    "about" => {
      let about = AboutMetadataBuilder::new()
        .name(Some(app.package_info().name.clone()))
        .version(Some(app.package_info().version.to_string()))
        .copyright(app.config().bundle.copyright.clone())
        .build();
      PredefinedMenuItem::about(app, label, Some(about))
    }
    "services" => PredefinedMenuItem::services(app, label),
    "hide" => PredefinedMenuItem::hide(app, label),
    "hide-others" => PredefinedMenuItem::hide_others(app, label),
    "show-all" => PredefinedMenuItem::show_all(app, label),
    "quit" => PredefinedMenuItem::quit(app, label),
    "cut" => PredefinedMenuItem::cut(app, label),
    "copy" => PredefinedMenuItem::copy(app, label),
    "paste" => PredefinedMenuItem::paste(app, label),
    "select-all" => PredefinedMenuItem::select_all(app, label),
    "minimize" => PredefinedMenuItem::minimize(app, label),
    "maximize" => PredefinedMenuItem::maximize(app, label),
    "fullscreen" => PredefinedMenuItem::fullscreen(app, label),
    "close-window" => PredefinedMenuItem::close_window(app, label),
    "bring-all-to-front" => PredefinedMenuItem::bring_all_to_front(app, label),
    _ => PredefinedMenuItem::separator(app),
  }
}

fn submenu(
  app: &AppHandle,
  label: &str,
  role: Option<&str>,
  nodes: &[Node],
  items: &mut HashMap<String, MenuItem<Wry>>,
) -> tauri::Result<Submenu<Wry>> {
  let menu = Submenu::new(app, label, true)?;
  for node in nodes {
    match node {
      Node::Item { id, label, accelerator, enabled } => {
        let plain = || MenuItemBuilder::with_id(id.clone(), label).enabled(*enabled);
        // A shortcut this system cannot bind is left off rather than losing the item.
        let item = match accelerator {
          Some(keys) => plain().accelerator(keys).build(app).or_else(|_| plain().build(app))?,
          None => plain().build(app)?,
        };
        menu.append(&item)?;
        items.insert(id.clone(), item);
      }
      Node::Separator => menu.append(&PredefinedMenuItem::separator(app)?)?,
      Node::Native { role, label } => {
        // Not every system has every item; the ones it lacks are skipped.
        if let Ok(item) = native(app, role, label.as_deref()) {
          menu.append(&item)?;
        }
      }
      Node::Submenu { label, role, items: children } => {
        menu.append(&submenu(app, label, role.as_deref(), children, items)?)?;
      }
    }
  }
  #[cfg(target_os = "macos")]
  match role {
    Some("window") => menu.set_as_windows_menu_for_nsapp()?,
    Some("help") => menu.set_as_help_menu_for_nsapp()?,
    _ => {}
  }
  #[cfg(not(target_os = "macos"))]
  let _ = role;
  Ok(menu)
}

/// Replaces the menu bar. `menus` are the top-level menus, left to right; on macOS the first
/// is the app's own menu. Resolves to the number of command items in it.
#[tauri::command]
pub fn menu_set(
  app: AppHandle,
  state: State<'_, MenuState>,
  menus: Vec<Node>,
) -> Result<usize, String> {
  let mut items = HashMap::new();
  let mut build = || -> tauri::Result<Menu<Wry>> {
    let bar = Menu::new(&app)?;
    for node in &menus {
      if let Node::Submenu { label, role, items: children } = node {
        bar.append(&submenu(&app, label, role.as_deref(), children, &mut items)?)?;
      }
    }
    Ok(bar)
  };
  let bar = build().map_err(|e| e.to_string())?;
  app.set_menu(bar).map_err(|e| e.to_string())?;
  let count = items.len();
  *state.items.lock().unwrap() = items;
  Ok(count)
}

/// Switches items on and off. Ids that are not in the menu are ignored.
#[tauri::command]
pub fn menu_update(
  state: State<'_, MenuState>,
  enabled: HashMap<String, bool>,
) -> Result<(), String> {
  let items = state.items.lock().unwrap();
  for (id, on) in enabled {
    if let Some(item) = items.get(&id) {
      item.set_enabled(on).map_err(|e| e.to_string())?;
    }
  }
  Ok(())
}

/// An item was chosen: tell the page which.
pub fn on_event(app: &AppHandle, event: MenuEvent) {
  let _ = app.emit_to(MAIN, EVENT_MENU, event.id().0.clone());
}
