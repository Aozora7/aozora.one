# AGENTS.md

Guide for coding agents working in `aozora.one`.

## Overview

`aozora.one` is a zero-dependency, no-build static personal profile site deployed directly to GitHub Pages. It renders a responsive pixel-art desktop bar, system tray time-of-day switcher, and terminal profile window over a 60 fps HTML5 2D Canvas animated Tokyo cityscape.

## Critical Architectural Boundary (Live vs. Offline)

The codebase has a strict split between the **live browser runtime** and the **offline WebGL2 art pipeline**:

- **Live browser runtime** (`index.html`, `styles.css`, `config.js`, `main.js`, `src/tz-coords.js`, `src/time.js`, `src/runtime.js`, `src/runtime/*`, `src/commands.js`, `src/ui.js`, `src/ui/*`):
  - Pure static ES modules with zero external runtime dependencies and no bundler.
  - **NEVER import `engine/pixelcore.js`, `src/moods.js`, `src/scene.js`, or `src/scene/*` from any live runtime file.** Importing the offline engine into the live bundle defeats instant startup and pulls WebGL2 baking code into the browser.
  - Composites pre-rendered, palette-snapped PNG layers from `assets/moods/<mood>/` onto a 2D canvas.
- **Offline asset exporter** (`scripts/export-layers.mjs`, `scripts/export.html`, `src/scene.js`, `src/scene/*`, `src/moods.js`, `engine/`):
  - Uses Node 22+ and headless Chrome/Edge over CDP to bake procedural scenes via the bundled [`pixelcore`](https://github.com/xikhar/pixelcore) WebGL2 deferred lighting engine into tightly-trimmed RGBA PNG layers + `manifest.json` under `assets/moods/<mood>/`.
  - Runs offline only whenever scene geometry, lighting, or mood palettes change.

## File Map

| Path | Role |
|---|---|
| `config.js` | User-editable profile strings, links, copy-to-clipboard items, `projects` list for `ls -l`, time-of-day schedule, UI labels, and behavior toggles. |
| `index.html` | Static entry document (`#canvas-wrap`, `#view`, `#profile-overlay`, `#login-screen`, `#err`). |
| `styles.css` | Pixel-art desktop bar, recessed system tray, tray popover menu, scrollable terminal window, `ls -l` rows, shell autocomplete menu, login screen, and responsive layout rules synced to `--ui-*` CSS variables. |
| `main.js` | Entry point: resolves initial time-of-day mood, applies immediate fallback theme tokens, mounts login screen, lazily loads only the active mood pack, starts the canvas runtime, syncs local clock boundaries in `auto` mode, and exposes `window.__aozora`. |
| `src/tz-coords.js` | Compact zero-dependency IANA time zone → `[lat, lon]` lookup table (418 `zone.tab` cities + CLDR/ICU and legacy aliases) for coarse, permission-free sunrise/sunset estimation. Non-geographic zones (`UTC`, `Etc/*`) resolve to `null`. |
| `src/time.js` | Shared zero-dependency solar astronomy resolver (`computeSolarPosition`, `computeSolarSchedule`, `resolveMoodForSolar`, `resolveTimeOfDay`, `getWallClockParts`, `wallClockToUtcMs`), static fallback schedule (`DEFAULT_SCHEDULE`, `resolveMoodForHour`, `resolveMoodForDate`), and UI theme tokens (`MOOD_IDS`, `MOOD_PRESETS`, `isValidMoodId`) shared between live runtime (`main.js`) and offline exporter (`src/moods.js`). |
| `src/runtime.js` | 2D Canvas runtime orchestrator (`createCityRuntime`), smooth crossfade offscreen buffer pool, race-safe `setMood()`, and re-exports from `src/runtime/packs.js`. |
| `src/runtime/packs.js` | Lazy mood pack loader (`loadMoodPack`) with in-memory cache (`packCache`) and in-flight promise/progress deduplication (`pendingLoads`), document theme sync (`applyMoodTheme`), and integer pixel viewport layout (`computeViewportLayout`). |
| `src/runtime/render.js` | Whole-pixel 2D Canvas pack renderer (`renderMoodPack`) and mood-aware live animations (stars, birds, clouds, beacons, glints, steam, distant shuttle, commuter train + headlight beam, swaying catenary wires, wind-swayed tree canopies). |
| `src/commands.js` | Extensible zero-dependency terminal command registry (`createCommandRegistry`: `whoami`, `ls -l` rendering `CONFIG.projects` with `href` on each project name, and `clear`) plus HTML escaping (`escHtml`). |
| `src/ui.js` | Desktop top bar, constant-size scrollable terminal runner with streaming output, delegated clipboard copy, single-line inline autocomplete suggestions after the prompt (`mountProfileUi`), and re-export of `mountLoginScreen`. |
| `src/ui/icons.js` | 16×16 integer-rect crispEdges SVG pixel icon library (`PIXEL_ICONS`, `iconSvg`). |
| `src/ui/login.js` | Pixel-art OS login screen (`mountLoginScreen`) and shared `<title>`/`<meta>` updater (`applyDocumentMetadata`). |
| `src/ui/tray.js` | Accessible system tray time-of-day popover markup/controller (`renderTrayMarkup`, `initTimeTray`) and shared circular roving keyboard navigation (`bindRovingFocus`). |
| `src/moods.js` | Offline WebGL2 lighting, haze, celestial flags, activity flags, material ramps, and ≤ 256-color palette builders for `dawn`, `day`, `dusk`, and `night`. |
| `src/scene.js` | Offline 8-layer panoramic Tokyo cityscape orchestrator (`createCityScene`, `LOOP_T = 16`, `EXPORT_LAYER_IDS`, `computeWorldMetrics`, layer export isolation & metadata). |
| `src/scene/sky.js` | Offline sky gradient, stars, dithered crescent moon (`paintPixelMoon`), and mood-specific cumulus/stratiform cloud painters (`createSkyStage`). |
| `src/scene/architecture.js` | Offline Tokyo skyscraper, mixed-use neighborhood building, rooftop billboard, vertical banner (`paintTower`), and Tokyo Tower spire (`paintTokyoSpire`) painters. |
| `src/scene/foliage.js` | Offline pocket-park tree & shrub painters (`paintClusterTree`, `paintParkShrub`), `TREE_SPECS` clearing layout, and `trees` layer stage (`createTreesStage`). |
| `src/scene/layers.js` | Offline cityscape depth-plane stages (`createBg4Stage`, `createBg3Stage`, `createBg2Stage`, `createBg1Stage`, `createViaductStage`, `createForeStage`). |
| `src/scene/movers.js` | Offline dynamic actors (5-car commuter train, catenary wires, ambient movers) and Z-depth layer slicer (`filterBakedLayerByZ`). |
| `scripts/export-layers.mjs` | Offline headless Chrome exporter (`--mood <id[,id...]>`, `--all`, `--w`, `--h`, `--seed`). Zero external npm dependencies (includes built-in PNG codec & CDP WebSocket client). |
| `scripts/export.html` | Offline WebGL2 harness loaded by `export-layers.mjs`. |
| `assets/moods/<id>/` | Exported `manifest.json` + 10 pre-lit transparent PNG layers (`sky`, `bg4`, `bg3`, `bg2`, `trees`, `bg1`, `viaduct_back`, `viaduct_front`, `train`, `fore`). |

## Time of Day & Lazy Loading Contracts

1. **Mood IDs:** `dawn`, `day`, `dusk`, `night` (solar elevation thresholds `-6°` civil twilight to `+4°` golden hour centered on sunrise/sunset; static fallback schedule: `dawn: 5`, `day: 8`, `dusk: 17`, `night: 20`).
2. **Default behavior:** `CONFIG.site.defaultMood` is `'auto'` and `CONFIG.timeOfDay.solar` is `true`, resolving coarsely from the viewer's IANA time zone via `resolveTimeOfDay()` with zero location prompts or network requests, and falling back cleanly to `CONFIG.timeOfDay.schedule` for non-geographic zones (`UTC`, `Etc/*`) or when `solar: false`.
3. **Strict lazy loading:** On initial load, ONLY the resolved active mood's `manifest.json` and PNGs may be fetched. Never preload inactive moods. Switching moods via the tray menu fetches a mood pack once, caches it in `packCache`, and serves subsequent switches with zero network requests.
4. **Race safety:** `runtime.setMood()` uses a monotonic sequence guard (`moodSeq`) so rapid switching never applies a stale earlier fetch over a newer selection.
5. **No theme flash:** `main.js` calls `applyMoodTheme(MOOD_PRESETS[activeMoodId].ui, MOOD_PRESETS[activeMoodId].skyZenith)` synchronously before fetching assets so the page background, `<meta name="theme-color">`, and OS login screen match the active time of day immediately.
6. **Keyboard hierarchy:** Pressing `Escape` closes the system tray popover first (keeping the terminal open); pressing `Escape` when the popover is closed minimizes the terminal.

## Common Workflows & Commands

### Local preview

Serve the repo root over HTTP (ES modules do not work over `file://`):

```bash
npx serve .
# or
uv run python -m http.server 3000
```

### URL query parameters (testing & deterministic captures)

- `?mood=auto|dawn|day|dusk|night` — start in `auto` or manual mood
- `?hour=0..23` — simulate local viewer hour without changing system clock
- `?tz=Europe/Riga` — simulate an IANA time zone (e.g., `Asia/Tokyo`, `Atlantic/Reykjavik`, `UTC`)
- `?date=YYYY-MM-DD` — simulate a calendar date (e.g., `2026-06-21`, `2026-12-21`)
- `?lat=57&lon=24.1` — simulate explicit coordinates
- `?solar=0|1` — toggle solar sunrise/sunset mode vs. static schedule fallback
- `?t=1.2` — freeze animation at exact loop time `t` seconds (also skips login screen & boot animation)
- `?nohud=1` — hide desktop bar and terminal overlay
- `?size=480x270` — force fixed internal resolution

### Debug runtime handle (`window.__aozora`)

- `window.__aozora.setMood('dawn' | 'day' | 'dusk' | 'night' | 'auto')`
- `window.__aozora.getTimeState()` — `{ mode, moodId, autoMoodId, loadingMoodId, loadedMoods, source, schedule, solar }`
- `window.__aozora.isMoodLoaded(id)` / `window.__aozora.getLoadedMoods()`
- `window.__aozora.ui` — `minimize()`, `restore()`, `openTimeMenu()`, `closeTimeMenu()`, `isTimeMenuOpen()`, `isMinimized()`, `runCommand(cmd, opts)`, `getCommands()`, `clear()`

### Re-exporting pre-lit mood layers

Requires Node 22+ and a local Chrome, Chromium, or Edge binary (override via `CHROME=/path/to/chrome`):

```bash
# Export a single mood or comma-separated subset
node scripts/export-layers.mjs --mood night
node scripts/export-layers.mjs --mood dawn,dusk,night

# Export all four moods
node scripts/export-layers.mjs --all
```

Always visually inspect rendered desktop, portrait, and mobile screenshots in headless Chrome after editing `src/scene.js`, `src/moods.js`, `src/runtime.js`, `src/ui.js`, or `styles.css`.

## Visual & Engineering Invariants

- **Whole-pixel crispness:** Canvas uses `imageSmoothingEnabled = false` and integer CSS scale `--px` (`2x` on compact mobile viewports, `3x` on desktop/1440p/ultrawide). Never apply fractional scaling, sub-pixel transforms, or anti-aliased strokes to pixel art.
- **Pixel SVG icons:** All icons in `src/ui/icons.js` (`PIXEL_ICONS`) use `viewBox="0 0 16 16" shape-rendering="crispEdges"` with integer `<rect>` primitives only.
- **Palette & animation budgets:** Each mood in `src/moods.js` must fit within 256 palette colors (`paletteBudget`). Offline scene loops close over `LOOP_T = 16` seconds; live runtime movers in `src/runtime/render.js` use viewport-invariant world-pixel velocities (`px/s`) with seamless periodic wrap strides so relative speeds stay physically coordinated (`zenith/high clouds < mid clouds < low clouds < distant bg2 shuttle < bird flock < foreground train`).
- **Theme sync:** UI colors in `styles.css` must reference `--ui-*` tokens (not hardcoded daylight hex colors) so switching moods harmonizes the top bar, system tray, popover, terminal chrome, login screen, and canvas backdrop.
- **Clean repository:** Ignored directories (`/.agents`, `/.local`, `/references`, `/shots`, `/out`, `/clips`) are local art/verification artifacts and must not be committed. Keep `.nojekyll` and `CNAME` intact for GitHub Pages.
