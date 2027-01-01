# Contributing to Talcmap

Start with a [good first issue](https://github.com/lukecody/Talcmap/contribute) or the [roadmap](ROADMAP.md). A small documentation correction or a reproducible browser issue is useful even without a code change.

## Show the problem safely

Use Exercise IRON KESTREL or the [fictional patrol board](packages/core/test/fixtures/recce-patrol.v1.talc). Include the browser or app version, operating system, steps, expected result and what happened. For layout problems, include the viewport size and display mode.

Never attach a private board, real location, share URL or unreviewed log. A share URL can contain the entire board. Follow [SECURITY.md](SECURITY.md) for vulnerabilities.

## Make a change

1. Fork the public repository, clone your fork and create a branch from its current main branch.
2. With Node.js 24 and npm installed, run `npm ci` and `npm run dev`. Open the address printed by Vite.
3. Keep the change focused. Add a regression test for a bug, or describe how to reproduce a visual fix with fictional data.
4. Run `npm run check` for code changes. For documentation, verify links and examples. Exclude generated files, installers and local data.
5. Open a pull request against `lukecody/Talcmap`. Link the issue, explain the change and list what you checked. For a visual change, include a before and after using the example board.

## Find the right code

- [Browser editor and viewer](apps/web) for controls and display modes.
- [Board model and tests](packages/core) for geometry, conversion and symbols.
- [Desktop shell](apps/desktop) for Tauri and native file handling.
- [Architecture](docs/ARCHITECTURE.md) for the board format and extension points.

Contributions are covered by the [MIT licence](LICENSE). Preserve third-party licences and attribution when adding assets or dependencies.
