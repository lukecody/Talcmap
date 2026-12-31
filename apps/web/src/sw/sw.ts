// The service worker: keeps the app shell (every file of the build) on the device so Talcmap
// starts with no network at all, and swaps in a new version only when the page asks.
//
// build/pwa-plugin.ts turns this file into dist/sw.js, putting the list of files in front of it.
// It must stay self-contained: no imports.
//
// What it answers, and what it leaves alone:
//   - a file of the shell (same origin, listed in PRECACHE)          -> from the cache
//   - opening the app (a navigation to the scope or its index.html)   -> the cached index.html
//   - a build file of an earlier version (under ASSETS) that an older
//     tab still wants                                                 -> from that version's cache
//   - everything else: other origins (map tiles), other paths, POSTs  -> not touched at all
// "Not touched" means the worker does not call respondWith, so the request goes to the network
// exactly as if there were no worker. Map tiles are stored by the map code, never here.

/// <reference lib="webworker" />

// `self` is typed as a plain worker; this is what it really is.
const sw = self as unknown as ServiceWorkerGlobalScope;

/** Every file of the shell: path relative to the scope, and a hash of its contents. */
declare const PRECACHE: readonly (readonly [path: string, revision: string])[];
/** A hash of the whole list: names this version's cache. */
declare const VERSION: string;
/** The folder of content-hashed build files, relative to the scope, for example `assets/`. */
declare const ASSETS: string;

const PREFIX = 'talcmap-shell-';
const CACHE = PREFIX + VERSION;
const scope = sw.registration.scope;
const INDEX = new URL('index.html', scope).href;
const assetsBase = new URL(ASSETS, scope).href;

/** Address of each shell file -> the key it is cached under (the address plus its revision). */
const shell = new Map<string, string>(
  PRECACHE.map(([path, revision]) => {
    const url = new URL(path, scope).href;
    return [url, `${url}?rev=${revision}`];
  }),
);

async function shellCaches(): Promise<string[]> {
  return (await caches.keys()).filter((name) => name.startsWith(PREFIX));
}

/** Fills this version's cache, copying unchanged files from earlier versions instead of fetching. */
async function precache(): Promise<void> {
  const cache = await caches.open(CACHE);
  const older = (await shellCaches()).filter((name) => name !== CACHE);
  await Promise.all(
    [...shell].map(async ([url, key]) => {
      if (await cache.match(key)) return;
      for (const name of older) {
        const kept = await (await caches.open(name)).match(key);
        if (kept) return cache.put(key, kept);
      }
      // Cloudflare redirects index.html to the directory. A redirected response cannot
      // be replayed for an offline navigation, so cache the canonical URL directly.
      // Vite changes each asset URL when its contents change. Reuse the browser's copy
      // from startup instead of downloading the editor and map engine a second time.
      // Files with stable names (including the index) still need a fresh network read.
      const response = await fetch(url === INDEX ? scope : url, {
        cache: url.startsWith(assetsBase) ? 'force-cache' : 'reload',
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error(`${response.status} for ${url}`);
      return cache.put(key, response);
    }),
  );
}

/** Drops earlier versions' caches, unless another open window may still be running one. */
async function prune(): Promise<void> {
  const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (windows.length > 1) return;
  for (const name of await shellCaches()) if (name !== CACHE) await caches.delete(name);
}

async function fromShell(key: string, request: Request): Promise<Response> {
  const hit = await (await caches.open(CACHE)).match(key);
  return hit ?? fetch(request);
}

async function fromEarlier(request: Request): Promise<Response> {
  for (const name of await shellCaches()) {
    const hit = await (await caches.open(name)).match(request.url, { ignoreSearch: true });
    if (hit) return hit;
  }
  return fetch(request);
}

sw.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

sw.addEventListener('activate', (event) => {
  // Claiming makes the very first visit offline-ready without a reload.
  event.waitUntil(sw.clients.claim().then(prune));
});

sw.addEventListener('message', (event) => {
  const data = event.data as { type?: string } | null;
  if (data?.type === 'skip-waiting') void sw.skipWaiting();
});

sw.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== sw.location.origin) return;
  const address = url.origin + url.pathname;
  if (request.mode === 'navigate') {
    if (address === scope || address === INDEX) {
      const key = shell.get(INDEX);
      if (key) event.respondWith(fromShell(key, request));
    }
    return;
  }
  const key = url.search ? undefined : shell.get(address);
  if (key) event.respondWith(fromShell(key, request));
  else if (address.startsWith(assetsBase)) event.respondWith(fromEarlier(request));
});
