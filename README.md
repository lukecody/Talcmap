<div align="center">
  <img src="apps/web/public/icons/icon-192.png" width="92" height="92" alt="">
  <h1>Talcmap</h1>
  <p><strong>Open-source military map editor for training and wargaming</strong></p>
  <p>Draw tactical overlays with APP-6 and MIL-STD-2525 symbols. Share a briefing that opens offline.</p>
  <p><a href="https://talcmap.com/app/"><strong>Open the editor ↗</strong></a> · <a href="https://talcmap.com/landing/recce-patrol">View a sample briefing</a> · <a href="https://talcmap.com/download">Download for Mac or Windows ↓</a></p>
  <p><sub>Web · macOS · Windows · MIT licence · No account required</sub></p>
</div>

<a href="https://talcmap.com/app/">
  <picture>
    <source media="(max-width: 600px)" srcset="docs/images/phone.webp">
    <img src="docs/images/editor.webp" width="100%" alt="Exercise Iron Kestrel in Talcmap. Blue and red unit symbols sit on a contour map, with four layers and a phase selector.">
  </picture>
</a>

## Try a four-phase exercise

[Open the editor](https://talcmap.com/app/) and choose **Exercise IRON KESTREL** from **Talcmap → All boards → Example boards**. The terrain and units are fictional.

1. **Toggle a layer.** Each transparent overlay is called a *talc*. Hide **Control measures** to see the ground beneath the arrows. The units stay in place.
2. **Follow one unit.** Switch the layer back on. Start at **Assembly** and step through the phases with <kbd>→</kbd> and <kbd>←</kbd>. Watch how the unit moves while the map stays still.
3. **Play the briefing.** Press <kbd>B</kbd> to play the plan with captions. Press <kbd>Space</kbd> to pause and <kbd>Esc</kbd> to return to the editor.

<details>
  <summary><strong>Watch a fictional patrol move through three phases</strong></summary>

[![A blue counter moves between three positions as the phase caption and route change on a fictional map.](docs/images/briefing.gif)](https://talcmap.com/landing/recce-patrol)

[Play the interactive example](https://talcmap.com/landing/recce-patrol) · [Download the 30-second walkthrough](https://raw.githubusercontent.com/lukecody/Talcmap/main/docs/images/walkthrough.mp4)

</details>

## Read the map

Choose **Military** for full unit and terrain detail, **Balanced** to show formations where space allows, or **Briefing** to focus on unit IDs and key places. Switching display modes leaves the board intact.

<p align="center">
  <a href="docs/images/symbol-builder.png"><img src="docs/images/symbol-builder.png" width="49%" alt="The symbol builder breaks a friendly mechanised infantry platoon symbol into its component parts."></a>
  <a href="docs/images/terrain-profile.png"><img src="docs/images/terrain-profile.png" width="49%" alt="An elevation profile shows the ground rising and falling over 2.23 km on the fictional training map."></a>
</p>

**Symbol builder** · Paste an APP-6 or MIL-STD-2525 code, or build a symbol one part at a time. Change the unit size and watch the mark above the frame change.

**Terrain profile** · Measure between two points and move along the graph to read the elevation at any point. For [real-world maps](docs/features/maps.md), download the area with terrain before going offline.

## Share a briefing or keep editing

Open **Export** to choose what to send.

| Goal | Export | What they get |
| --- | --- | --- |
| Present offline | **Talc Pack** | One read-only HTML file with the map, layers and phases |
| Keep editing | **Board file** | An editable `.talc` file, also useful as a backup |
| Make a slide | **Picture** | A PNG of the current view with the board name and phase |
| Work in a GIS | **GeoJSON** | Units and control measures for the current phase |

Boards stay in the [local library](docs/features/platforms.md) of the browser or app you used. To switch devices, export a board file and open it on the other device. Download any real-world map coverage there too.

## Get involved

If Talcmap helped you run an exercise, **star this repository** to find it again. For a first contribution, try the fictional example on your own device and tell us where you got stuck.

[Roadmap](ROADMAP.md) · [Contribution guide](CONTRIBUTING.md) · [Good first issues](https://github.com/lukecody/Talcmap/contribute)

## Run locally

Install Node.js 24 and npm, then start the web editor from a terminal.

```sh
git clone https://github.com/lukecody/Talcmap.git
cd Talcmap
npm ci
npm run dev
```

Open the address Vite prints in the terminal. To try importing a board, choose **Open a file** in **All boards** and select the [recce patrol example](packages/core/test/fixtures/recce-patrol.v1.talc) from the clone.

### Development

- [Web editor](apps/web) includes the browser app and the portable Talc Pack viewer.
- [Desktop app](apps/desktop) wraps the editor in Tauri for macOS and Windows. Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and run `npm run desktop:dev -w @talcmap/desktop`.
- [Core library](packages/core) handles the [board format and API](docs/ARCHITECTURE.md), geometry, symbols and file conversion.

Run `npm run check` before contributing. [Report bugs](https://github.com/lukecody/Talcmap/issues/new) with a fictional example. Keep private boards, locations, screenshots and share links out of public reports. Follow the [security reporting guide](SECURITY.md) for sensitive issues.

## Data and licensing

Talcmap is an independent project released under the [MIT licence](LICENSE). The bundled place index contains names and coordinates selected and compressed from [GeoNames cities5000](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Geist uses the [SIL Open Font License](style-guide/fonts/Geist-OFL.txt). Map services and third-party dependencies retain their own licences and attribution requirements.

<p align="center">
  <a href="https://talcmap.com/">Talcmap</a> · <a href="https://talcmap.com/app/">Open the editor</a> · <a href="https://talcmap.com/download">Desktop downloads</a>
</p>
