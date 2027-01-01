# Talcmap board format and core API

## 3. The board format (version 2)

A board is one JSON document, saved as a `.talc` file. **The file and the in-memory object are the
same shape**: there are no classes and no hidden state, so `JSON.stringify(board)` is a valid file.
The TypeScript types are in `doc/types.ts` and the zod schemas in `doc/schema.ts`; a compile-time
check in `schema.ts` stops the two drifting apart.

An annotated example (comments are for this document only; files are plain JSON):

<!-- prettier-ignore -->
```jsonc
{
  "v": 2, // format version, always 2
  "id": "b4k2n8x0qz1", // unique, stable for the board's life
  "title": "Exercise IRON KESTREL",
  "sub": "B Coy group attack · Training Area 4",
  "created": "2026-12-16T09:00:00.000Z", // ISO 8601
  "modified": "2026-12-16T10:30:00.000Z",

  // Which map the plan sits on. Discriminated on "kind"; unknown kinds are kept as they are.
  //   { "kind": "training-area" }           the built-in invented ground
  //   { "kind": "world", "style": "..." }   the real world ("style" optional)
  //   { "kind": "image", "src": "...", "corners": [TL, TR, BR, BL], "width": 2000, "height": 1500 }
  "basemap": { "kind": "training-area" },

  "view": { "centre": [0.045, 0.031], "zoom": 13.5, "bearing": 0 }, // optional saved view
  "marking": { "text": "EXERCISE", "colour": "#2f62d9" }, // optional banner
  "hHour": "2026-12-20T06:00:00.000Z", // optional

  // Talcs, bottom first. Later talcs draw on top. "locked" and "opacity" are optional.
  "talcs": [
    { "id": "t1", "name": "Own forces", "on": true },
    { "id": "t3", "name": "Control measures", "on": true, "locked": false, "opacity": 1 }
  ],
  "active": "t1", // the talc new marks go on

  // Phases in the order they play. Ids are stable; items refer to phases by id only.
  // "offsetMin" is optional: minutes relative to H-hour, negative before it.
  "phases": [
    {
      "id": "p0",
      "name": "Assembly",
      "note": "B Coy group forms up in Ashcombe.",
      "offsetMin": -60
    },
    {
      "id": "p1",
      "name": "Cross the SL",
      "note": "H-hour. Platoons cross the start line.",
      "offsetMin": 0
    }
  ],

  "items": [
    {
      "id": "s8",
      "kind": "unit",
      "talc": "t1",
      "sidc": "10031002151211020000", // 20-digit APP-6D / 2525D code preferred
      "designation": "B", // its own name, drawn beside the frame
      "higher": "1 KESTREL", // higher formation
      "note": "",
      "mods": { "quantity": "3" }, // optional: other text amplifiers (open record)
      "orbat": "node-7", // optional: link to an ORBAT node
      // Position by phase id. Only moves are stored; null means "leaves the board here".
      "pos": { "p0": [0.0112289, 0.0166188], "p1": [0.0269495, 0.0211104] }
    },
    {
      "id": "s4",
      "kind": "graphic",
      "talc": "t3",
      "type": "phase-line", // key into the open graphic type registry
      "name": "RED", // no prefix: the type supplies "PL"
      "pts": [
        [0.0372801, 0.0404242],
        [0.0386276, 0.0269495]
      ],
      "from": "p0", // optional: first phase it shows in
      "until": "p1", // optional: last phase it shows in (inclusive)
      "style": { "colour": "#101012", "width": 2, "dash": [4, 2], "fill": "#fff" }, // optional
      "props": {} // optional: anything else the type needs (open record)
    },
    {
      "id": "s7",
      "kind": "ink",
      "talc": "t3",
      "pts": [
        [0.0459937, 0.0335971],
        [0.0467124, 0.0343158]
      ],
      "pressure": [0.4, 0.9], // optional: 0 to 1 per point, same length as pts
      "colour": "#c8372d",
      "width": 3.2, // optional; width in screen pixels
      "from": "p0" // "from" / "until" as for graphics
    },
    {
      "id": "l1",
      "kind": "label",
      "talc": "t3",
      "text": "FUP",
      "at": [0.02, 0.03],
      "size": 12,
      "colour": "#101012",
      "rot": 0 // optional; "from" / "until" as for graphics
    }
  ],

  "orbat": null, // reserved for the ORBAT tree (any JSON, kept untouched)
  "sync": null, // reserved for the sync matrix (any JSON, kept untouched)
  "ext": { "route-cards": {} } // other features' data, keyed by feature name
}
```

What `parseBoard` insists on: `v`, `id`, `created`, `modified`, `basemap` (an object with a
`kind`), at least one talc and one phase (each with an `id`), and `items` whose known kinds match
their schema (a unit needs `id`, `talc`, `sidc`, `pos`; a graphic `id`, `talc`, `type`, `pts`; ink
`id`, `talc`, `pts`; a label `id`, `talc`, `text`, `at`). Positions must be `[lon, lat]` within
±180 and ±90. What it fills in: missing `title`, `sub`, names and notes get defaults, and `active`
is pointed at the first talc if it names one that does not exist.

`checkBoard(board)` reports things that are valid but probably mistakes (duplicate ids, an item on
a talc that does not exist, a reference to a phase that does not exist, a unit that is never on
the board, a graphic with fewer than two points). It is a lint, mainly for tools that write boards.

### Version 1 boards

Version 1 is the prototype's format: positions in metres on the Training Area (x east, y south),
phases referred to by index, units described by side/arm/size, graphics as `line`/`axis`/`area`.
`parseBoard` migrates it on the way in (`doc/migrate.ts`):

- metres become `[lon, lat]` through the Training Area anchor, rounded to 7 decimal places (about
  11 mm), and convert back to exactly the same metres and grid references;
- phases get the ids `p0`, `p1`...; unit `pos` keys and graphic `from` indexes become those ids;
- `a`/`fn`/`ech`/`hq`/`planned` become a 20-digit SIDC; `des` becomes `designation`;
- `line` with type `pl`/`sl`/`bdy` becomes graphic type `phase-line`/`start-line`/`boundary`,
  `axis` becomes `axis`, `area` becomes `objective`, `ink` becomes an ink item (`color` ->
  `colour`);
- the board gets an `id`, `created` and `modified` (pass `{ id, now }` to make that repeatable).

Both known version 1 documents, the prototype's demo board and `packages/core/test/fixtures/recce-patrol.v1.talc`, are
test fixtures.

## 4. Forward-compatibility rules

A newer app, or another tool, may have written things this version does not know.
They must survive load -> edit -> save untouched. Concretely:

1. **Unknown fields are kept** on the board and on every talc, phase, item, view, marking, style
   and basemap. (Every zod object is a `looseObject`.)
2. **Unknown item kinds are kept.** An item whose `kind` is not `unit`, `graphic`, `ink` or `label`
   only needs an `id` and a `kind`. It is typed `UnknownItem`, is never drawn, never exported and
   never edited, and is written back exactly as read. Deleting its talc does delete it.
3. **Unknown graphic types are kept.** `type` is an open string. A type that is not in the registry
   still loads; renderers should draw it as a plain line through `pts` and exporters write it as a
   LineString.
4. **Unknown basemap kinds are kept**, as are `orbat`, `sync` and everything under `ext`.
5. **Dangling references are tolerated.** A `from`/`until` naming a phase that does not exist means
   "open-ended"; a `pos` entry for a phase that does not exist is ignored (and kept).
6. **Edits never rebuild objects.** Every op copies with spread (`{ ...item, name }`), so rule 1
   holds through edits. Keep it that way: never construct a replacement object field by field.
7. **Version 2 only grows.** New optional fields, new item kinds, new graphic types and new `ext`
   sections do not change `v`. Only a change that would make an old reader misread a board bumps
   it; `parseBoard` refuses a board whose `v` is higher than it knows (`newer-version`) instead of
   guessing.

Because an unknown item's `kind` is an open string, `Item` is not a clean discriminated union:
narrow with `isUnit`, `isGraphic`, `isInk`, `isLabel`, `isSpanItem` or `isKnownItem`. After
`isKnownItem`, `switch (item.kind)` narrows properly.

## 5. Coordinates

- **Every position in a board is WGS84 `[lon, lat]` in decimal degrees**, longitude first, as in
  GeoJSON. The type is `LonLat`.
- **`Point` is `[x, y]` on a flat plane**; each function says what the plane is.
- **Distances are metres, bearings are degrees clockwise from true north**; mils are NATO mils
  (6400 in a circle).
- **One sphere for everything**: radius 6 378 137 m (`EARTH_RADIUS`), the WGS84 semi-major axis and
  the sphere Web Mercator uses. Against the real ellipsoid, distances are within about 0.7 %
  anywhere and within 0.3 % at UK latitudes (tested against the ellipsoid's radii of curvature).
  Good for planning; not for survey or gunnery.
- **Web Mercator** helpers work in metres (`mercatorProject`) or in world pixels at a zoom level
  (`lonLatToWorldPixel`, y down). Zoom levels are MapLibre's (512-pixel tiles) unless you pass a
  tile size.
- **Screen-space sizes** in a board (`width`, `size`, `dash`) are CSS pixels, so marks keep their
  weight at any zoom.

### The Training Area

An invented 10 x 7 km piece of ground, generated in code from a fixed seed. It is pinned to the
Earth with its **south-west corner at latitude 0, longitude 0** (open ocean, so nothing real is
there; on the equator, so Web Mercator draws it with less than one part in a million of
distortion). Its grid is fictional: eastings 40 to 50, northings 30 to 37, in kilometres.

It has two coordinate systems:

- **Area metres** `[x, y]`: x east from the west edge, y **south** from the north edge, as in SVG
  and in version 1 boards. The terrain is generated in these.
- **WGS84**, through `trainingAreaToLonLat` / `lonLatToTrainingArea` (a tangent plane at the
  anchor). One grid square measures 1000.000 m with `distance()`.

The terrain is the same as the prototype's: a test compares the SVG drawn from it with a hash of
the prototype's output.

## 6. Phases

`board.phases` is an ordered list; the order is the order of play. Each phase has a stable `id`.
**Items refer to phases by id, never by position**, so phases can be reordered and deleted safely.

- **Units** store `pos: { [phaseId]: [lon, lat] | null }`. Only moves are stored. In a phase with
  no entry, a unit stands where its latest earlier entry put it. `null` means it leaves the board
  from that phase until it has another entry. Before its first entry it is off the board.
  `positionAt(board, unit, phaseId)` resolves this.
- **Graphics, ink and labels** have optional `from` and `until` (both inclusive). Absent means
  open-ended.
- **Adding a phase** changes nothing else.
- **Reordering** a phase takes its moves with it: entries stay tied to their phase, so units
  re-sequence their moves and never jump back and forth. If a span's `from` ends up after its
  `until`, the two are swapped.
- **Deleting** a phase leaves every other phase looking exactly as it did: a unit's move in the
  deleted phase is carried into the next phase (unless it already moves there); a span that
  started there starts in the next phase, one that ended there ends in the one before; anything
  that only ever showed in the deleted phase is deleted with it. (The prototype instead pulled the
  move back into the previous phase, which changed that phase's picture.)
- **Playback**: `interpolatedPosition(board, unit, from, to, t)` slides a unit between two phases
  (straight on a Mercator map), fading it in if it arrives and out if it leaves.
- **Times**: `hHour` on the board plus `offsetMin` on a phase. Stored only; nothing computes with
  them yet.

## 7. `@talcmap/core` by module

Everything is exported flat from `@talcmap/core`. Types are listed where they matter; see the
source for the rest.

### `doc/` — the board

**Types** (`types.ts`): `Board`, `Basemap` (`TrainingAreaBasemap | WorldBasemap | ImageBasemap |
UnknownBasemap`), `BoardView`, `Marking`, `Talc`, `Phase`, `Item` (`KnownItem | UnknownItem`),
`KnownItem` (`UnitItem | GraphicItem | InkItem | LabelItem`), `SpanItem`, `GraphicStyle`,
`BOARD_VERSION`.
Guards: `isUnit`, `isGraphic`, `isInk`, `isLabel`, `isSpanItem`, `isKnownItem`, `isKnownKind`,
`isImageBasemap`.

**Schemas** (`schema.ts`): `BoardSchema`, `ItemSchema`, `UnitItemSchema`, `GraphicItemSchema`,
`InkItemSchema`, `LabelItemSchema`, `UnknownItemSchema`, `TalcSchema`, `PhaseSchema`,
`BasemapSchema`, `BoardViewSchema`, `MarkingSchema`, `GraphicStyleSchema`, `LonLatSchema`.

**Reading and writing** (`parse.ts`):

- `parseBoard(input, options?) -> Board` — JSON text or a parsed value in, valid v2 board out.
  Migrates v1. Throws `BoardParseError` (`code`: `not-json`, `not-a-board`, `newer-version`,
  `invalid`; `issues` with paths such as `items[3].sidc`). Never throws on unknown extras.
- `safeParseBoard(input, options?) -> { ok, board } | { ok, error }`
- `serialiseBoard(board, space?) -> string`
- `checkBoard(board) -> BoardWarning[]`
- `BOARD_FILE_EXTENSION` (`.talc`)

**Migration** (`migrate.ts`): `isV1Board`, `migrateV1(v1, options?)` (returns unvalidated data;
`parseBoard` does both steps), `v1PhaseId(index)`, `v1PointToLonLat([x, y])`.

**Making boards** (`create.ts`, `seed.ts`, `ids.ts`): `createBoard(options?)`, `DEFAULT_TALCS`,
`seedBoard(options?)` (the demo board, Exercise IRON KESTREL), `seedV1()`, `newId(prefix?)`,
`isoTime(now?)`.

**Graphic types** (`graphics.ts`): `registerGraphicType(def)`, `graphicType(type)`,
`graphicTypes()`, `graphicLabel(graphic)` (`PL RED`, `OBJ FALCON`), `BUILT_IN_GRAPHIC_TYPES`
(`phase-line`, `start-line`, `boundary`, `axis`, `objective`), `CHINAGRAPH` (name, description,
pen colours, default width). A `GraphicTypeDef` is `{ type, name, description, geometry: 'line' |
'area', minPoints, smooth?, label(name), names?, style? }`.

**Edits** (`ops.ts`). All pure: `(board, ...) -> Board`. An edit with nothing to do returns the
same board, and untouched parts are shared, so `===` shows what changed. Ops never touch
`modified`: call `touch(board)` when saving.

| Area      | Functions                                                                                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Lookups   | `findItem`, `findTalc`, `findPhase`, `phaseIndex`                                                                             |
| Phases    | `positionAt`, `interpolatedPosition`, `easeInOut`, `unitMove`, `isItemVisible`, `visibleItems`                                |
| Board     | `updateBoard`, `touch`, `setExt`                                                                                              |
| Talcs     | `addTalc`, `updateTalc`, `renameTalc`, `toggleTalc`, `soloTalc`, `showAllTalcs`, `reorderTalc`, `setActiveTalc`, `deleteTalc` |
| Talc pick | `talcForAffiliation`, `talcForMark` (the prototype's "enemy symbols go on the Enemy talc" rules)                              |
| Phases    | `addPhase`, `updatePhase`, `renamePhase`, `reorderPhase`, `deletePhase`                                                       |
| Add       | `addUnit`, `addGraphic`, `addInk`, `addLabel`, `addItem` (any kind), `nextGraphicName`                                        |
| Change    | `updateUnit`, `updateGraphic`, `updateInk`, `updateLabel`, `updateItem` (any kind, untyped)                                   |
| Move      | `moveUnit`, `unitLeaves`, `unitReturns`, `clearUnitMove`, `setItemPoints`, `moveVertex`, `translateItem`, `duplicateItem`     |
| Delete    | `deleteItem`, `deleteItems`                                                                                                   |

Adding an item, or moving one to another talc, turns that talc on. New ids are random unless you
pass `id`; pass one when you need to select what you just added.

**Undo and redo** (`history.ts`): `createHistory(present, limit = 120)`, `commit(history, next,
{ key?, at? })`, `undo`, `redo`, `canUndo`, `canRedo`, `COALESCE_MS`. Commits with the same `key`
within 1.5 s merge into one undo step (typing a name). Generic over the state type; boards are
shared, not copied.

### `geo/` — geodesy

- Sphere (`sphere.ts`): `EARTH_RADIUS`, `distance(a, b)`, `initialBearing(a, b)`,
  `destination(from, bearingDeg, metres)`, `midpoint(a, b)`, `polylineLength(pts)`,
  `roundLonLat(p, places = 7)`, `wrapLon(lon)`.
- Local tangent plane (`local.ts`): `toLocal(origin, p) -> [east, north]`,
  `fromLocal(origin, [east, north])`, `offsetLonLat(p, east, north)`. Exact at the origin; see the
  file for how the error grows.
- Web Mercator (`mercator.ts`): `mercatorProject`, `mercatorUnproject` (metres),
  `lonLatToWorldPixel`, `worldPixelToLonLat`, `worldSize`, `metresPerPixel(lat, zoom)`,
  `zoomForMetresPerPixel(lat, metres)`, `MERCATOR_MAX_LAT`, `DEFAULT_TILE_SIZE`.
- Angles and text (`angles.ts`): `degToMils`, `milsToDeg`, `MILS_PER_CIRCLE`, `normaliseBearing`,
  `formatDistance` (`850 m`, `1.25 km`), `formatBearing` (`045° · 0800 mils`).
- Curves (`curves.ts`): `spline(pts, closed?, per?)` (Catmull-Rom, the prototype's), and
  `svgPath(pts, close?, places?)`. Both work on any flat `Point[]`: project first, then smooth.

### `basemaps/training-area.ts` — the Training Area

- `TRAINING_AREA` — name, size, grid origin, anchor, seed.
- `trainingAreaToLonLat(xy)`, `lonLatToTrainingArea(lonLat)`, `trainingAreaBounds()`,
  `inTrainingArea(lonLat)`.
- Grid references: `trainingAreaGridRef(lonLat, figures = 8)`, `trainingAreaFromGridRef(ref)`
  (centre of the square, or null), and the same in area metres: `trainingAreaGridRefXY(x, y,
figures)`, `trainingAreaXYFromGridRef(ref)`.
- Terrain: `trainingAreaTerrain()` (built once, shared) or `buildTrainingArea()` (fresh). A
  `TrainingAreaTerrain` holds `woods`, `contours` (`{ level, index, segments }`), `pond`, `river`,
  `roads` (`{ class, line }`), `buildings`, `labels`, `places`, `grid` and a height function
  (`terrain.height(x, y)`), all in area metres.
- Renderings of it: `trainingAreaGeoJSON()` (WGS84, every feature tagged with a `layer`
  property, ready to be a MapLibre source) and `trainingAreaSvg()` (one SVG fragment in area
  metres, identical to the prototype's drawing).
- `trainingAreaHeight(lonLat)`.

### `symbols/` — unit symbols

- **Simple units** (`descriptor.ts`). A `UnitDescriptor` is `{ a, fn, ech?, hq?, planned? }` with
  `a`: `F | H | N | U`; `fn`: `inf | mech | armour | recce | arty | eng | at | med | log`; `ech`:
  `sec | pl | coy | bn | regt | bde` (the prototype's codes). `descriptorToSidc(d)` gives the
  20-digit code, `sidcToDescriptor(sidc)` reads it back (or returns null for anything the simple
  set cannot express; it also reads the prototype's 15-character 2525C codes), `letterSidc(d)`
  gives the 2525C code. Tables with the user-facing wording: `AFFILIATIONS`, `ARMS`, `ECHELONS`.
  Also `echName(fn, ech)` (British names: troop, squadron, battery...), `allSimpleUnits()` (all
  864), `isAffiliation`, `isArm`, `isEchelon`.
- **Any code** (`sidc.ts`): `readSidc(sidc) -> SidcInfo | null` reads the structure of number- or
  letter-based codes: identity, frame affiliation, context, symbol set, status, HQ / task force /
  dummy flags, echelon, entity.
- **Words** (`explain.ts`, `parse.ts`): `unitTitle(descriptorOrSidc)`, `explainUnit({ sidc,
designation? })`, `explainDescriptor(d, designation?)`, `parseUnitDescription('enemy tank
platoon')`. An explanation is `{ title, parts: { key, value, meaning }[], sidc, letterSidc,
simple }`. Codes outside the simple set get a structural explanation (whose, symbol set, size,
  status) rather than a named one.
- **Drawing** (`render.ts`): `renderSymbol(sidc, options?) -> { svg, width, height, anchor, valid }`
  and `renderUnitSymbol(unit, options?)`, thin wrappers over milsymbol that only make SVG text, so
  they work in Node. `isValidSidc(sidc)`. `TEXT_AMPLIFIERS` lists the `mods` keys that are drawn.
  This is the only file that imports milsymbol.

### `export/` — exporters

- `boardToGeoJSON(board, { phase?, visibleOnly?, places? }) -> BoardFeatureCollection`. With
  `phase`, a snapshot of that phase; without, every unit once per phase it is on the board in.
  Units carry `sidc`, `sidcLetter` (simple units), `title` and phase properties; graphics carry
  `type`, `label`, `from`, `until`. The collection also carries `board` details and the `phases`
  list.
- `geoJsonRing(coords)` closes a ring and winds it anticlockwise. Types: `GeoJsonFeature`,
  `GeoJsonFeatureCollection`, `GeoJsonGeometry`.

Example of exporting a single phase from the fictional demo board (matching
`packages/core/test/geojson.test.ts`):

```ts
import { boardToGeoJSON, seedBoard } from '@talcmap/core';

const board = seedBoard(() => 'b-test');
const fc = boardToGeoJSON(board, { phase: 'p2' });
```

`fc` is a `FeatureCollection` named `'Exercise IRON KESTREL · Seize OBJ FALCON'` containing the
`board` summary (`id`, `title`, `sub`), a one-element `phases` array (`{ id: 'p2', index: 2, name: 'Seize OBJ FALCON', note }`),
and one feature per item present in phase `p2` (units carry `phase`, `phaseName`, and `phaseIndex`
in `properties` and use their last known position if they did not move in `p2`; units that already
left are omitted). Unlike a `.talc` board backup, which stores the full multi-phase plan and edit
history, a single-phase GeoJSON export is a read-only spatial snapshot of that phase for GIS tools.
- Catalogued graphics also carry `side`, `status`, `symbolSet`, `entity2525D`, `entity2525E` and
  `sidc`. With `geometry: 'drawn'` a graphic's geometry is its generated shape, with
  `controlPoints` and `labels` in its properties.

### `tactical/` — the tactical graphics library

The catalogue of graphic types, their generators and the editing helpers that go with them.

- Catalogue (`catalogue.ts`): `TACTICAL_GRAPHICS`, `TACTICAL_GROUPS`, `DRAW_RULES`,
  `tacticalGraphic(type)`, `tacticalLabel(row, name)`, `tacticalTypeDef(row)`,
  `graphicSide(props)`, `graphicPlanned(props)`, `graphicSidc(type, props?)`, `OBSTACLE_GREEN`,
  `HOSTILE_RED`. Every type is registered with `registerGraphicType` when the package loads.
- Draw rules (`rules.ts`): `enoughClicks(row, clicked)`, `derivePoints(row, clicked)`,
  `settlePoints(row, prev, next, index)`.
- Generators (`shapes.ts`, `generate.ts`): `SHAPES`, `axisHead(pts)`,
  `tacticalShape(graphic, pts, k?)` on a flat plane, `localPlane(origin)`,
  `generateGraphic(graphic, { metresPerPixel? })` in longitude and latitude, `sectorEdge(graphic)`,
  `graphicSymbol(graphic)` for the types drawn as point symbols.
- Range rings and arcs (`range.ts`), worked out on the sphere: `RING_KEYS`, `ringRadii(props)`,
  `rangeCircle(centre, radius, steps?)`, `sectorOf(pts, props?)`, `sectorSweep(sector)`,
  `sectorArc(centre, sector, range, stepDeg?)`, `sectorOutline(centre, sector, stepDeg?)`,
  `limitText(bearing)`.
- Snapping (`snap.ts`): `snapPoint(p, targets, reach)`.
- Groups (`group.ts`): `isLocked(item)`, `setLocked(board, ids, locked)`,
  `translateItems(board, ids, dLon, dLat, phaseId?)`, `shiftedItem(item, east, north)`,
  `pasteItems(board, items, options?)`, `duplicateItems(board, ids, options?)`,
  `reorderItems(board, ids, to)`, `replaceItem(board, id, replacements)`.
- Ink (`ink.ts`): `eraseStroke(pts, pressure, centre, radius)`.

### Symbols and real-world maps

- Reading symbol codes — `amplifierValue`, `contextValue`, `frameShape`, `hqValue`, `identityValue`, `isEditionE`, `isLetterSidc`, `isNumberSidc`, `joinSidc`, `splitSidc`, `statusValue`, `symbolSetValue`, `versionValue`.
- Symbol tables and conversion — `createSymbolTable`, `entityFullName`, `inStandard`, `isDrawn`, `loadSymbolTable`, `rowName`, `symbolTable`, `letterToNumberSidc`, `normaliseLetterSidc`, `numberToLetterSidc`.
- Explaining and editing symbols — `explainSidc`, `sidcIssues`, `sidcTitle`, `sizeName`, `validateSidc`, `makeSidc`, `setSidcAffiliation`, `setSidcFlags`, `setSidcPart`, `setSidcSymbol`, `sidcAffiliation`, `sidcFlags`, `sidcOptions`, `toNumberSidc`.
- Symbol search — `commonSymbols`, `hitSidc`, `normaliseSearchText`, `searchSymbols`, `resolveUnitDescription`.
- Map tiles — `countTiles`, `lonLatToTilePoint`, `parentTile`, `tileAt`, `tileBounds`, `tileFromId`, `tileId`, `tilePointToLonLat`, `tileRange`, `tileRangeCount`, `tileTouches`, `tilesInBounds`.
- Elevation and caching — `decodeTerrarium`, `terrariumEncode`, `terrariumHeight`, `createLru`, `demElevation`, `elevationFromSampler`, `linePositions`, `trainingAreaElevation`.

## 8. The editor

The browser and desktop apps share a Preact editor. The fictional training area works locally. Real maps can contact tile providers. See [maps](features/maps.md) and [platforms](features/platforms.md).

## 9. Extending

### In core

**A new graphic type.** Register it once, at module load, from your feature module:

```ts
import { registerGraphicType } from '@talcmap/core';

registerGraphicType({
  type: 'assembly-area', // lower case with hyphens; this string is what boards store
  name: 'Assembly area',
  description: 'Where a unit gathers and prepares before an operation.',
  geometry: 'area',
  minPoints: 3,
  smooth: true,
  label: (name) => `AA ${name}`,
  names: ['OAK', 'ELM', 'ASH'],
});
```

Boards then hold `{ "kind": "graphic", "type": "assembly-area", ... }`; `addGraphic`,
`nextGraphicName`, `graphicLabel` and the GeoJSON exporter pick the type up with no further
change. Put per-graphic settings in `props` and drawing overrides in `style`. The registry
describes a type; drawing it is the renderer's job, and in the editor `registerGraphic` does both
at once (below). Never rename a published `type` string.

**A new item kind.** Choose a `kind` string and put items of it in `board.items` with `addItem`.
Older versions keep them as `UnknownItem`s. To make core understand the kind (so it is typed,
validated and visible), add an interface to `types.ts`, a schema to `schema.ts`, the kind to
`KNOWN_KINDS` and `KNOWN_ITEM_SCHEMAS`, and handle it where ops switch on kind (`translateItem`,
`duplicateItem`, `isItemVisible`, the exporters). Give it optional `from`/`until` if it should
follow phases.

**An exporter (the pure half).** Add `packages/core/src/export/<format>.ts` exporting a pure function
`boardTo<Format>(board, options?)` that returns a string or plain data, and export it from
`src/index.ts`. Follow `geojson.ts`: resolve unit positions with `positionAt`, visibility with
`isItemVisible`, names with `graphicLabel` and `unitTitle`, and skip unknown kinds. Exporters that
need a browser (PNG, PDF via canvas) belong in the app, not in core. To offer it in the editor's
Export dialog, register it there (below).

**Your own data.** Features that keep data outside `items` store it under `board.ext` with
`setExt(board, 'your-feature', data)` and read `board.ext?.['your-feature']`. Validate it yourself
when you read it: core keeps it but does not inspect it. `orbat` and `sync` are reserved top-level
sections for those two features, kept the same way.

**A new field on something existing.** Add it as optional to the interface and the schema. Old
boards still load, and old versions keep the field without understanding it.

### In the editor

Each of these is a file in a feature folder, switched on by one line in
`apps/web/src/features/index.ts`. Imports below are written from `apps/web/src/api.js`, which
re-exports every registry; inside the app use the relative path.

**Adding a graphic type end to end.** An assembly area: an area graphic with a label, drawn with
its own tool.

```ts
// apps/web/src/features/assembly-area/render.ts  — pure: how it is drawn and picked
import { spline, svgPath } from '@talcmap/core';
import { registerGraphic } from '../../api.js';

registerGraphic({
  // What core needs: the board format, names, GeoJSON.
  type: 'assembly-area',
  name: 'Assembly area',
  description: 'Where a unit gathers and prepares before an operation.',
  geometry: 'area',
  minPoints: 3,
  smooth: true,
  label: (name) => `AA ${name}`,
  names: ['OAK', 'ELM', 'ASH'],
  style: { colour: '#101012', width: 2 },
  // What the overlay needs. `pts` are the control points in pixels; return SVG markup.
  icon: 'area',
  render(_graphic, pts, ctx) {
    const line = spline(pts, true, 10);
    const cx = pts.reduce((sum, p) => sum + p[0], 0) / pts.length;
    const cy = pts.reduce((sum, p) => sum + p[1], 0) / pts.length;
    return (
      `<path d="${svgPath(line, true, 1)}" fill="none" stroke="${ctx.style.colour}" stroke-width="${ctx.style.width}"/>` +
      `<text x="${cx}" y="${cy}" text-anchor="middle" font-size="12" font-weight="600">${ctx.label}</text>`
    );
  },
  // The line used for the selection outline and for picking.
  outline: (_graphic, pts) => spline(pts, true, 10),
  // Fields in the inspector, as data. Talc and phase span are added for you.
  fields: [{ kind: 'text', key: 'name', label: 'Name', maxLength: 24, upper: true }],
});
```

```ts
// apps/web/src/features/assembly-area/index.ts  — the editing side
import { pointsTool, registerTool } from '../../api.js';
import './render.js';

registerTool(
  pointsTool({
    id: 'assembly-area',
    label: 'Assembly area',
    icon: 'area',
    shortcut: 'G',
    order: 55,
    type: 'assembly-area',
    hint: 'Click around the area. Double-click or Enter to close it.',
  }),
);
```

```ts
// apps/web/src/features/index.ts
import './assembly-area/index.js';
```

That is all: the toolbar shows the tool, `G` and the palette start it, new ones are named OAK,
ELM, ASH, the select tool moves and reshapes it, the inspector edits it, the Key lists it, undo
works, and the `.talc`, GeoJSON, PNG and link exports carry it. For it to draw in **Talc Packs**
as well, add `import '../features/assembly-area/render.js';` to `apps/web/src/viewer/main.tsx`
(the viewer has its own, shorter list so that editing code stays out of packs). Without that line
a pack still opens and draws the graphic as a plain line through its points.

Escape text you put into markup with `esc` from `overlay/scene.ts` (the label above comes from
core already built; a name typed by a user must be escaped, as the built-in types do through
`endLabels` and `textAt`).

**Adding an exporter.**

```ts
// apps/web/src/features/export-kml/index.ts
import { isUnit, positionAt, unitTitle } from '@talcmap/core';
import { registerExporter, slug } from '../../api.js';

registerExporter({
  id: 'kml',
  label: 'KML',
  description: 'Units for this phase, for Google Earth.',
  icon: 'globe',
  order: 35,
  run(ctx) {
    const marks = ctx.board.items.filter(isUnit).flatMap((unit) => {
      const at = positionAt(ctx.board, unit, ctx.phaseId);
      return at
        ? [
            `<Placemark><name>${unitTitle(unit.sidc)}</name><Point><coordinates>${at[0]},${at[1]}</coordinates></Point></Placemark>`,
          ]
        : [];
    });
    return {
      name: `${slug(ctx.board.title)}.kml`,
      type: {
        description: 'KML',
        mime: 'application/vnd.google-earth.kml+xml',
        extensions: ['.kml'],
      },
      data: `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${marks.join('')}</Document></kml>`,
      message: 'KML saved',
    };
  },
});
```

It appears in the Export dialog between GeoJSON and the board file, and as the command
`export.kml` in the palette. `ctx` also carries `projection` (the view on screen), `basemap`
(use `await ctx.basemap.snapshot()` for a picture of the map), `symbols` and the values of any
`options` the exporter declares. Keep the conversion itself in core as a pure
`boardTo<Format>(board, options)` when it needs no browser. An **importer** is the mirror image:
`registerImporter({ id, label, types, run(file) })` returning a `Board`; "Open a file" then
accepts its extensions.

**Adding a basemap provider.** A provider serves one `basemap.kind`. Given the board's basemap
entry it returns a `BasemapInstance`: a MapLibre style for the editor and a static picture for
everything else.

```ts
// apps/web/src/features/basemap-image/index.ts
import type { Bounds } from '@talcmap/core';
import { registerBasemapProvider } from '../../api.js';

registerBasemapProvider({
  kind: 'image', // boards say { "basemap": { "kind": "image", "src": "...", "bounds": [...] } }
  name: 'Picture of a map',
  open(basemap) {
    const { src, bounds, width, height } = basemap as unknown as {
      src: string;
      bounds: Bounds;
      width: number;
      height: number;
    };
    const [west, south, east, north] = bounds;
    return {
      name: 'Picture',
      style: {
        version: 8,
        sources: {
          sheet: {
            type: 'image',
            url: src,
            coordinates: [
              [west, north],
              [east, north],
              [east, south],
              [west, south],
            ],
          },
        },
        layers: [
          { id: 'paper', type: 'background', paint: { 'background-color': '#eceef1' } },
          { id: 'sheet', type: 'raster', source: 'sheet' },
        ],
      },
      bounds,
      maxZoom: 18,
      attribution: '',
      formatter: 'latlon', // or the id of a formatter you registered
      snapshot: () => ({ kind: 'image', src, width, height, bounds }),
    };
  },
});
```

The editor fits `bounds`, the readout uses the named formatter, and PNG, previews and Talc Packs
draw `snapshot()`. Optional extras: `grid` (numbers along the board's edge), `search(query)` (place
names in the search box) and `dispose()`. A board whose kind has no provider opens on a blank
sheet with its basemap entry untouched. `features/training-area/index.ts` is the full example,
with `formatter.ts` registering its grid references through `registerCoordinateFormatter`.

**Adding a command.**

```ts
// apps/web/src/features/tidy/index.ts
import { showAllTalcs } from '@talcmap/core';
import { canEdit, edit, registerCommand, registerMenuEntry } from '../../api.js';

registerCommand({
  id: 'talc.show-everything',
  title: 'Show every talc',
  group: 'Talcs',
  icon: 'eye',
  shortcut: 'Shift+Mod+H', // Mod is Command on a Mac, Control elsewhere
  when: canEdit, // offered, and runs, only while this is true
  run: () => void edit((board) => showAllTalcs(board)),
});

// Optional: also put it in the menu under the Talcmap name, or in the header.
registerMenuEntry({ menu: 'board', command: 'talc.show-everything', order: 45 });
```

The shortcut works at once, the command palette (Cmd/Ctrl+K) lists it with its shortcut, and any
button made from it shows the same title. Single letters (`V`), `Mod+Z`, `Shift+Mod+Z`,
`ArrowRight`, `Space`, `/`, `Plus` and `Minus` are understood; a list of shortcuts binds several.
Shortcuts are ignored while the user types in a field unless the command sets `inFields`.

**Other places to plug in**, all the same shape: `registerTool` (a tool with pointer handlers; see
`features/measure/index.ts` for a small one), `registerItemKind` with `registerInspector` (a new
kind of thing on the map; see `features/labels/`), `registerDialog`, `registerSidebarSection`,
`registerHeaderAction`, `registerBoardWidget` (something floating over the map),
`registerSearchSource` and `registerSetting`.
