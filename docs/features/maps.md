# Real-world maps

A board can use the Training Area, an embedded picture or the real world
(`basemap.kind: 'world'`). This document covers the real world: where its tiles come from, how
an area is kept for use with no network, how heights are read, and what the feature promises
about requests.

Everything lives in `apps/web/src/features/maps/`, with the pure parts (tile maths, terrarium
decoding, the elevation service) in `packages/core/src/tiles/`. The feature registers itself
through the same registries as every other feature; `features/index.ts` has one line for it.

## Contents

1. [What the user gets](#1-what-the-user-gets)
2. [Layout](#2-layout)
3. [The tile resolver](#3-the-tile-resolver)
4. [The topographic style](#4-the-topographic-style)
5. [Packs](#5-packs)
6. [Downloading within a provider's limits](#6-downloading-within-a-providers-limits)
7. [Elevation](#7-elevation)
8. [Place search](#8-place-search)
9. [Exports and previews](#9-exports-and-previews)
10. [Settings](#10-settings)
11. [Requests and privacy](#11-requests-and-privacy)
12. [Known gaps](#13-known-gaps)

## 1. What the user gets

- **New board** offers the Training Area, Real map and a georeferenced picture. Choose
  Standard, Terrain study, Exercise planning, Logistics or Blank as the default talc set.
  Use the switches in **Talcs → Presets** to add and remove sets. A switch removes
  untouched talcs immediately. If removal affects edits, the confirmation names
  the edited talcs and gives the number of marks to delete. Cancel keeps the set.
  Talcs shared with another active preset stay. Each switch is one undo step.
- On a real map, **Find a place** accepts towns, cities, grid references and coordinates.
  **My location** requests a position only when pressed. macOS uses Core Location.
  Online tiles can reveal the viewed area to the map provider. The board remembers the view,
  so check the centre before sharing a board file.
- **Topo → Streets** hides terrain detail on the same vector map. **3D** lets you explore
  elevation on the board. Choose Gentle, Balanced or Steep beside the **2D** button.
  The device remembers 3D per board and the preferred tilt across boards. Selecting
  an offline area temporarily flattens the map. Click **2D** to return to a flat map.
- The bottom-left readout shows the coordinates under the cursor. When you leave the map, it keeps
  the last map position. Decimal coordinates show
  latitude first, then longitude. Uncalibrated pictures have no geographic readout.
  Click the reference to select
  MGRS, British grid or latitude and longitude, or to show or hide grid lines.
  References stay visible in 3D. Use 2D for grid lines and precise measurements.
- **Board details** names the board's map and has **Change…**, which swaps it in one undo step.
- The **status line** at the foot of the sidebar says where the map on screen is coming from:
  `Online map · OpenFreeMap`, `Offline pack: North region`, `Offline only · no pack here`,
  `No connection · no pack here`.
- **Settings → Map credits** lists the providers for the current map. The editor shows credits
  for five seconds when the source first appears. Talc Packs retain their credit line.
- **Offline maps** (board menu) lists installed packs with their size, and renames, shows,
  exports, deletes and imports them. It shows the space used and free.
- **Download this area** offers a resizable frame or the whole view. Drag a corner or use
  its arrow keys, and pan the map underneath. Check the dimensions, tile count and estimated
  size before downloading. Leave terrain enabled for offline heights and 3D.

## 2. Layout

```
packages/core/src/tiles/
  tiles.ts        slippy-map tile maths: ranges, counts, ids (Hilbert order, as PMTiles uses)
  terrarium.ts    terrarium height encoding and decoding
  elevation.ts    the ElevationService interface and its two makers; a small LRU cache

apps/web/src/features/maps/
  index.ts        registers dialogs, commands, menu entries and board widgets; public exports
  config.ts       setting keys, default addresses, the download limits, credit lines
  provider.ts     the `world` basemap provider; status line; elevation and search for the map
  actions.ts      new board on a map, change a board's map, go to a pack
  state.ts        small shared signals (online, framing, coverage)
  extent.ts       boxes on the ground: the board's content, a frame for a picture
  snapshot.ts     draws an area to a picture with an off-screen map, for exports and previews
  tiles/
    network.ts    the only code that fetches: TileJSON, one tile, retry with backoff, a gate
    resolver.ts   finds a tile: packs first, then the network if allowed
    protocol.ts   the `talc://` MapLibre protocol, and contour lines from elevation tiles
    dem.ts        decodes elevation tiles in the browser, with a cache
  style/
    topo.ts       the Talcmap topographic style (OpenMapTiles schema)
    palette.ts    its colours
    sprite.ts     its three icons, drawn at run time
    imported.ts   styles for imported files: Protomaps v4, raster, and a plain fallback
  pmtiles/
    format.ts     a PMTiles v3 writer (header, directories, leaf directories, de-duplication)
    reader.ts     reads a PMTiles file from a Blob
  packs/
    types.ts      what a pack is on disk; the manifest
    store.ts      where packs are kept (OPFS, or memory)
    opfs-worker.ts  writes files in the browser's private file system
    library.ts    the installed packs: list, open, rename, delete
    plan.ts       which tiles an area needs, size estimates, the per-download budget
    download.ts   the download job
    archive.ts    merges newly fetched tiles into a pack's archive
    places.ts     the place index: built from tiles, searched offline
    schema.ts     tells OpenMapTiles from Protomaps from raster
    transfer.ts   export a pack as one file; import a pack or a .pmtiles file
    zip.ts        a small stored-zip writer and reader
  ui/             the dialogs and the cards on the board
```

MapLibre and everything that needs it is loaded on demand from the provider's `open()`, so a
Training Area user never downloads the map code for the real world, and the features index can
still be imported in Node by the tests.

## 3. The tile resolver

MapLibre never talks to a server directly. Every source in every style the feature makes points
at one custom protocol:

| Address                        | What it is                                             |
| ------------------------------ | ------------------------------------------------------ |
| `talc://basemap/{z}/{x}/{y}`   | vector tiles in the OpenMapTiles schema                |
| `talc://dem/{z}/{x}/{y}`       | elevation tiles (terrarium)                            |
| `talc://pack/<id>/{z}/{x}/{y}` | the tiles of one imported file, whatever its schema    |
| `talc://sprite/topo`           | the style's icons                                      |
| `talc-contour-contour://…`     | contour lines, made in the browser from `talc://dem/…` |

Behind the first two is one function:

```ts
type TileLayer = 'basemap' | 'dem';

interface ResolvedTile {
  bytes: Uint8Array | null; // null: the tile is known to be empty
  from: 'pack' | 'network';
  pack?: string; // the pack's id, when from a pack
}

function resolveTile(
  layer: TileLayer,
  z: number,
  x: number,
  y: number,
  signal?: AbortSignal,
): Promise<ResolvedTile>;

class TileUnavailable extends Error {
  status: 404;
}
```

The order is fixed:

1. **Installed packs**, newest first. A pack answers when the tile is inside its zoom range and
   touches its box. A finished region pack that has no tile there says "empty" (the server had
   nothing for it, usually open sea); an unfinished one, or an imported file, passes the question
   on.
2. **The network**, only if the device is online and "Offline maps only" is off.
3. Otherwise `TileUnavailable`. MapLibre treats it as a quiet 404 and keeps showing the parent
   tile where it has one.

`tileStats` counts answers by source, and `networkAllowed()` says whether step 2 is open. While
a pack download is running, tiles for the map on screen take their turn in the download's four
request slots (`setNetworkLimiter`), so the app as a whole never has more than four requests out.

## 4. The topographic style

The map menu offers four styles using the same tile sources. **Topographic** is the default.
**Streets** hides hill shading and contours. **Greyscale** keeps your coloured marks easy to
spot. **Relief** emphasises hill shading and reduces labels. Changing style keeps the view,
drawings and available offline coverage.

`topoStyle(options)` builds a MapLibre style for the OpenMapTiles schema, in the muted colours of
the rest of the app so that units and control measures stand out over it. From the bottom up:
land, hill shading, contours, water, airfields, roads, borders, buildings, labels.

- **Hill shading** and **contours** come from the same elevation tiles. Contours are made in the
  browser by `maplibre-contour`. The interval follows the zoom, and every fifth line is an index
  contour: heavier, and labelled with its height in metres.

  | Zoom     | Interval | Index  |
  | -------- | -------- | ------ |
  | 8 to 9   | 200 m    | 1000 m |
  | 10       | 100 m    | 500 m  |
  | 11       | 50 m     | 250 m  |
  | 12 to 13 | 20 m     | 100 m  |
  | 14 on    | 10 m     | 50 m   |

- **Roads** are cased and coloured by class: motorways and trunk roads cream, the rest white,
  minor roads thinner. Tracks are dashed, paths dotted. Railways have sleepers. Bridges and
  tunnels are drawn as such.
- **Woods**, water, built-up areas, parks, and military areas (a pink wash with a dashed edge).
  Buildings appear from zoom 13.
- **Names**: countries to hamlets, water, roads and road numbers; peaks with a triangle and their
  height; stations and airfields.
- Text uses the app's own font, drawn by the browser. The style has no `glyphs` address and its
  icons are drawn at run time, so nothing but tiles is ever fetched.

The camera is flat and north-up; the plan above it is drawn through the same projection as on
the Training Area.

## 5. Packs

A pack is a folder:

```
<pack id>/manifest.json     what is in it (PackManifest, below)
<pack id>/basemap.pmtiles   base map tiles: vector, or raster for an imported picture map
<pack id>/dem.pmtiles       elevation tiles, when it has them
<pack id>/places.json       the place index, when it has one
```

The two archives are ordinary [PMTiles v3](https://github.com/protomaps/PMTiles) files and open
in any PMTiles reader. Tiles with the same bytes are stored once.

```ts
interface PackManifest {
  v: 1;
  id: string;
  name: string;
  kind: 'region' | 'file'; // downloaded here, or a file brought in whole
  bounds: [west: number, south: number, east: number, north: number];
  created: string; // ISO 8601
  complete: boolean; // false while a download has parts left
  basemap?: PackLayer & { schema: 'openmaptiles' | 'protomaps' | 'raster' | 'unknown' };
  dem?: PackLayer & { encoding: 'terrarium'; tileSize: number };
  places?: { file: string; count: number; bytes: number };
  plan?: {
    basemapMaxZoom: number;
    demMaxZoom: number;
    empty?: { basemap: number[]; dem: number[] };
  };
}

interface PackLayer {
  file: string;
  format: 'mvt' | 'png' | 'jpg' | 'webp';
  minZoom: number;
  maxZoom: number;
  tiles: number;
  bytes: number;
  source: string; // the address or file the tiles came from
  version?: string; // the tile set's version, when it has one
  attribution: string; // the credit the data requires
}
```

### Storage

Packs are kept through `FileStore`, declared in `apps/web/src/platform/platform.ts`:

```ts
interface FileStore {
  readonly id: string; // 'opfs', 'memory', later 'folder'
  readonly persistent: boolean;
  folders(): Promise<string[]>;
  read(folder: string, name: string): Promise<Blob | null>;
  write(folder: string, name: string, data: Blob): Promise<void>;
  remove(folder: string, name?: string): Promise<void>;
}
```

On the web that is the browser's private file system (OPFS), under `maps/`. Reads are lazy
`Blob`s, so opening a 300 MB archive reads only its header and the tiles asked for. Writes go
through a worker with a synchronous access handle, the one way of writing that works in every
browser with OPFS. Where a browser has no OPFS the store is memory, and the Offline maps dialog
says packs will not be kept. A desktop shell can put a real folder behind `platform().mapFiles` and
nothing else changes.

On the first download the app asks the browser to keep its storage
(`navigator.storage.persist()`), and the dialog shows space used and free from
`navigator.storage.estimate()`.

`packs/library.ts` is the way in for code:

```ts
const packs: Signal<PackManifest[]>;
function loadPacks(force?: boolean): Promise<PackManifest[]>;
function renamePack(id: string, name: string): Promise<void>;
function deletePack(id: string): Promise<void>;
```

### One file out, one file in

**Export** writes `<name>.talcmap`: a zip, stored without compression (the tiles inside are
already compressed), holding the pack's files as they are on disk. It is put together from
slices of the stored files, so a large pack is never held in memory.

**Import** takes:

- a `.talcmap` file: installed as it was. A pack with the same id is replaced.
- a `.pmtiles` file: installed whole as a `file` pack. Its schema is read from its metadata.
  - **OpenMapTiles**: it joins the resolver, so the topographic style draws from it.
  - **Protomaps v4**: drawn with the Protomaps light style. Chosen per board from Offline maps.
  - **Raster** (PNG, JPEG or WebP tiles): used as a picture base map. Chosen per board.
  - **Terrarium elevation**: joins the resolver as elevation.
  - **Anything else**: drawn plainly, each layer in one colour, so it is at least usable.

A board on an imported map stores `basemap: { kind: 'world', style: 'pack:<id>' }`.

```ts
function exportPack(id: string): Promise<string | null>; // through the platform's save dialog
function packToBlob(id: string): Promise<Blob>;
function importMapFile(file: OpenedFile): Promise<PackManifest>;
function importMapBlob(blob: Blob, fileName: string): Promise<PackManifest>;
```

## 6. Downloading within a provider's limits

The default base map tiles are OpenFreeMap's. Its terms for offline use, as read on
24 November 2026, allow a download of at most 3,000 tiles and at most 50 MB, with at most four
requests at once, and say a larger area is to be taken "as several separate downloads, each
started by the user and each within these limits". The elevation host publishes no limits of its
own, so the same ones are applied to it. They are in `config.ts` as `DOWNLOAD_LIMITS`.

What the app does about each:

- **3,000 tiles, 50 MB.** One press of the button is one download. It stops starting requests
  at 3,000 (counting retries and tiles that turn out empty) or when the bytes received, plus a
  reserve for requests still in flight, reach 50 MB. A bigger area ends each part in a card that
  says how many parts are left and has a **Download next part** button. Nothing continues on its
  own, not after a reload either.
- **Four at once.** Four workers share a gate with four slots; the map on screen uses the same
  gate while a download runs.
- **Politeness.** A 429 or 5xx pauses every worker, doubling each time, for as long as
  `Retry-After` asks, at most 30 seconds. A tile is tried three times.
- **Resumable and cancellable.** Tiles are merged into the pack after each part. The manifest
  keeps what was asked for, so **Continue** fetches only what is missing. **Stop** keeps what has
  arrived.
- **Order.** The overview (zoom 0 to 10) goes first, then detail block by block, so a part-done
  pack is whole where it has been filled in.
- **Size.** An area may be at most 60,000 tiles in all (20 parts). The card says so before
  anything starts.

A pack holds the base map to zoom 14 (or 13 with **Lighter**, about a third of the size) and
elevation to zoom 12, both from zoom 0 so the map does not go blank when zooming out.

```ts
interface PackRequest {
  bounds: Bounds;
  basemapMaxZoom: number; // 14, or 13 for the lighter option
  demMaxZoom: number; // 12; -1 for none
}

function planTiles(request: PackRequest): PlannedTile[];
function estimatePack(request: PackRequest): {
  basemap: { tiles: number; bytes: number };
  dem: { tiles: number; bytes: number };
  tiles: number;
  bytes: number;
  downloads: number;
};

const download: Signal<DownloadState | null>; // phase, counts, bytes, parts left
function startDownload(name: string, request: PackRequest): Promise<void>;
function continueDownload(packId: string): Promise<void>;
function stopDownload(): void;
```

**Identifying the app.** The terms ask for a User-Agent that names the app. A web page cannot
set that header, and adding any other header would turn each tile request into a preflighted
one, which the tile host refuses. From a browser the app is therefore identified by the `Origin`
header of the site it is served from. `platform().fetchTile` exists so a desktop shell can make
the request natively with its own User-Agent.

## 7. Elevation

One interface, whichever map the board is on. It is on the open basemap instance as
`basemap.value?.elevation`, and `worldElevation()` gives the real-world one directly.

```ts
interface ElevationService {
  /** Where the heights come from: 'Mapterhorn', 'Training Area'. */
  readonly name: string;
  /** The finest ground spacing of the data at a latitude, in metres. */
  resolutionAt(lat: number): number;
  /** Height in metres at a position, or null where there is no data. */
  heightAt(p: LonLat): Promise<number | null>;
  /** Heights at several positions. `spacing` (metres) lets coarser data do when it is enough. */
  heightsAt(points: readonly LonLat[], spacing?: number): Promise<(number | null)[]>;
  /** Heights along a line: every vertex, and samples between. */
  profile(
    line: readonly LonLat[],
    options?: { step?: number; samples?: number },
  ): Promise<{ at: LonLat; distance: number; height: number | null }[]>;
  /** A grid of heights over a box, row by row from the north-west. */
  grid(
    bounds: Bounds,
    size: { cols: number; rows: number } | { resolution: number },
  ): Promise<{ bounds: Bounds; cols: number; rows: number; heights: Float32Array }>;
}

function demElevation(options: {
  name: string;
  getTile: (z: number, x: number, y: number) => Promise<HeightTile | null>;
  maxZoom: number;
  minZoom?: number;
  fallbackLevels?: number;
  tileSize?: number;
}): ElevationService;

function trainingAreaElevation(): ElevationService;
```

- On the real world, heights are read from the same elevation tiles as the contours, through the
  resolver, so they work from a pack with no network. Decoded tiles are kept in a cache of 32.
  A position is sampled between the four nearest pixels, across tile edges. Where the deepest
  tile is missing the next coarser ones are tried, then deeper ones if only those are held.
- On the Training Area, heights come from its generated terrain, and are null outside it.
- Missing data is `null` (and `NaN` in a grid), never zero.
- A profile or one side of a grid holds at most 4,096 samples.

Heights are in metres above the data's own datum; nothing is converted.

## 8. Place search

Queries stay on the device. Without a pack, search uses the [GeoNames cities5000
dataset](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The bundled index keeps names, ASCII aliases, countries and coordinates within map coverage,
ordered by population. Rebuild it with `python3 scripts/build-places.py path/to/cities5000.zip`.
Try `London, United Kingdom` to narrow results to one country.

When a pack is downloaded or imported, the names in its tiles
(towns, villages, hamlets, peaks, stations, airfields, water) are gathered into `places.json`.
The search box looks through the indexes of installed packs: prefix matches first, then matches
inside a name, with bigger places ahead of smaller ones, and accents ignored. A typed
`51.2007, -2.1533` goes there.

```ts
function searchInstalledPlaces(query: string, limit?: number): PlaceEntry[];
```

## 9. Exports and previews

The basemap contract already asks every provider for `snapshot()`. The real world answers by
drawing the area with an off-screen map, through the same resolver, into a JPEG.

- **PNG**: the view on screen at twice its size, the plan over it, the credit line burned in at
  the bottom right.
- **Talc Pack**: the ground round the plan as one picture inside the file, at most 4,096 pixels
  on its longer side, with its bounds and the credit line. The pack makes no requests when
  opened. A board with two units over a town came to 843 KB in the tests; expect one to three
  megabytes over dense ground.
- **Library previews** are small snapshots of the same kind.

All three work from packs with the network off. If tiles cannot be had, the picture shows what
could be drawn rather than failing.

`SnapshotRequest` is `{ bounds?, width?, height?, scale? }`; with no bounds the provider frames
the board's content.

## 10. Settings

| Key                   | Default                                         | Meaning                                                            |
| --------------------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| `maps.offlineOnly`    | `false`                                         | Draw from packs only; fetch nothing                                |
| `maps.vectorTileJson` | `https://tiles.openfreemap.org/planet`          | TileJSON address, or a `{z}/{x}/{y}` template; OpenMapTiles schema |
| `maps.demUrl`         | `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp` | Elevation tile template; terrarium encoding                        |

They are registered with the settings registry and appear in the Settings dialog. Contours and
heights are in metres.

Changing an address takes effect at once: the open map asks for its tiles again. Packs already
downloaded keep working, since they record where their own tiles came from.

## 11. Requests and privacy

- A Training Area board makes **no** request to any other host. Opening Offline maps, the New
  board chooser or Settings does not change that.
- The first request to a map host happens when a real-map board is opened with the network
  allowed. From then on requests go only to the hosts of the two addresses in Settings
  (`mapHosts()`).
- With **Offline maps only** on, no request is made at all.
- Tile requests carry no cookies and no referrer (`credentials: 'omit'`,
  `referrerPolicy: 'no-referrer'`). The host still sees the address the request came from and
  which tiles were asked for, as any tile host does.
- There is no analytics, no geocoding service, no font or icon host.

The e2e tests fail on any request outside the two map hosts, and on any request at all in the
Training Area and offline-only tests.
