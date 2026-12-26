# Sources, Provenance and Authorization

## Original project contents

| Item | Location | Source | License / authorization |
| --- | --- | --- | --- |
| Rule core, level data, tests | `src/core/`, `tests/`, `tools/` | Written for this project from scratch | MIT + project-level AI training/evaluation permission |
| PlayCanvas scene, materials, vision-cone meshes | `src/render/scene.js` | Original code; all geometry is built from PlayCanvas primitives or runtime-generated meshes | MIT + AI permission |
| Visual textures, floor grid, exit stencil, HUD | `src/`, `index.html`, `src/style.css` | Generated procedurally at runtime with Canvas 2D / CSS; no bitmap, model, icon, font file or audio sample is shipped | MIT + AI permission |
| Game content, names, Chinese copy | `index.html`, `src/core/level.js`, `docs/` | Original fictional "北堤七号档案室 / Pier 07" setting | MIT + AI permission |
| Screenshots and test logs | `docs/screenshots/`, `evidence/` | Captured from the actual local build; no stock imagery | MIT + AI permission |

The setting, organisation names, characters (if any), document labels and
narrative are fictional. The project contains no real shipping data, real
credentials, personal data, customer material, brand logos, or third-party
production assets.

## Third-party runtime dependency

- **PlayCanvas Engine 2.25.0** — MIT, Copyright (c) 2011–2026 PlayCanvas Ltd.
  Installed from npm as `playcanvas@2.25.0`, bundled into `dist/`.
  The full license notice is in `THIRD_PARTY_NOTICES.md`.
  Its own license is not replaced by this project's MIT license.

## Build/test-only tools

- **Vite 8.4.6** — MIT. Build tool, not part of the game logic.
- **playwright-core 1.66.1** — Apache-2.0. Browser automation used only by the
  acceptance test; not loaded by the game at runtime.
- **Node.js** — not redistributed.

## Assets and external services

- Runtime external requests: **0**; the browser test blocks and records any
  request outside the local static server.
- Accounts, API keys, telemetry, remote fonts and analytics: **none**.
- Audio: no audio files or audio playback are included in this vertical
  slice. The visual design uses no third-party images or fonts.
- The page only stores no personal data and uses no cookies or localStorage.

## Public sharing

This repository is intended to be publicly inspectable as a bid-stage
technical slice. It excludes the order's internal proposal, pricing basis,
platform communications, customer identity and any private material. If any
material is later found to lack a clean public-sharing basis, it must be
removed or replaced before publication rather than relicensed.
