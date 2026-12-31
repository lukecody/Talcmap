# Platforms and local storage

The browser, installed web app and Tauri desktop app share the same editor. Each keeps its own library. To move work between them, export a **Board file (.talc)**, open it on the other device and download the real map coverage there. A Talc Pack is a read-only briefing. Keep board files as backups before clearing browser data or reinstalling.

## Browser and installed web app

The library belongs to the origin, which includes the scheme, host and port. Use the same local preview address to find existing boards. A service worker caches the editor after the first online visit. On iPhone and iPad use Safari's **Add to Home Screen** on an HTTPS deployment. Open once and check the desired area offline before travelling.

IndexedDB stores boards, previews and settings. If access is blocked at startup, the editor warns that the library is temporary. Export before reloading or closing. If a later write fails, the editor reports the failed save. Export a copy before freeing space. Opened files are imported as separate boards in the browser.

## Desktop

Tauri embeds the built editor. Its application identifier is `com.talcmap.app`. The Mac webview uses `tauri://localhost` and the Windows webview uses `http://tauri.localhost`. Keep these origins stable across upgrades or previously saved boards will be inaccessible until migrated.

**Save** writes the linked file. **Save As** creates a separate file and updates the link. The app checks for external edits and asks before replacing a changed file. Imported overlays have no disk link. The desktop library is separate from files on disk, so back up both new and edited boards with **Save As** or **Save**.
