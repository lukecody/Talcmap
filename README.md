# Talcmap

Plan a training exercise on a map, step through it phase by phase and share a briefing that opens in a browser. Talcmap is an independent project for training and wargaming.

[Open the editor](https://talcmap.com/app/) · [Download for Mac or Windows](https://talcmap.com/download) · [Board format and API](docs/ARCHITECTURE.md)

## Run locally

Use Node.js 24 and npm. From the repository root run

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Choose **Open a file** and select the [fictional sample board](packages/core/test/fixtures/recce-patrol.v1.talc) to try it.

## Develop

- `apps/web` contains the browser editor and portable Talc Pack viewer.
- `apps/desktop` contains the Tauri shell for macOS and Windows. Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform and run `npm run desktop:dev -w @talcmap/desktop`.
- `packages/core` contains the board model, geometry, symbols, file conversion and tests.

Run `npm run check` before contributing. Please use fictional examples in reports and tests. Never post private boards, locations, screenshots or share links. See [security reporting](SECURITY.md) for sensitive issues.

## Data and licensing

The source is available under the [MIT licence](LICENSE). The bundled place index is derived from [GeoNames cities5000](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The build script selects names and coordinates and compresses the index. Geist is distributed under the [SIL Open Font License](style-guide/fonts/Geist-OFL.txt). Map services and third-party dependencies retain their own licences and attribution requirements.
