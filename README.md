# aozora.one

A static, zero-dependency personal profile page styled as a pixel-art terminal floating over a live, animated pixel-art cityscape that adapts dynamically to the viewer's local time of day.

Designed to work cleanly on GitHub Pages with no build step: the live site composites pre-lit, palette-snapped PNG depth layers (~120–210 KB per mood) on an HTML5 2D canvas for instant startup and smooth animation across ultrawide, desktop, desktop portrait, and mobile viewports.

## Features

- **Dynamic solar time of day (`dawn`, `day`, `dusk`, `night`)** — defaults to `auto`, coarsely estimating local sunrise, sunset, and twilight times from the viewer's IANA time zone (no location permission, no network requests) with seamless fallback to fixed clock hours for `UTC`/generic zones, syncing both the cityscape and desktop UI theme tokens.
- **Desktop system tray switcher** — a pixel-art time-of-day icon sits beside the clock in the top desktop bar, opening a compact tray menu to switch between `auto` and any manual mood (`dawn`, `day`, `dusk`, `night`).
- **Lazy asset loading & caching** — only the active mood's PNG layer pack is downloaded on initial page load; other moods are fetched on demand when selected and cached in memory for instant reuse.
- **Single-file configuration** — edit [`config.js`](config.js) to change every visible string, link, time-of-day schedule boundary, tooltip, ARIA label, and UI toggle.
- **Interactive pixel-art terminal UI** — streams boot and interactive commands (`whoami`, `ls -l` for projects, `clear`) inside a constant-size scrollable terminal with inline single-line autocomplete suggestions after the prompt, ANSI-styled profile info, 16×16 pixel link icons, a minimize button (`—` or `Escape`), and a top desktop bar chip to restore the window.
- **Layered animated cityscape** — drifting clouds, moon & twinkling stars at night, animated commuter train with headlight glow across an elevated viaduct, swaying utility wires, and subtle environmental motion on a 16-second seamless loop.
- **Responsive framing** — consistent integer pixel scaling from ultrawide (`3440×1440`) and desktop (`2560×1440`) to desktop portrait (`1440×2560`) and mobile phones.
- **Zero runtime dependencies** — plain ES modules, static assets, and `.nojekyll` included for GitHub Pages.

## Quick Customization

Open [`config.js`](config.js) and edit the `CONFIG` object:

- `site` — browser `<title>`, `<meta name="description">`, `defaultMood` (`'auto'` for viewer's local time, or pin `'dawn' | 'day' | 'dusk' | 'night'`), and canvas ARIA label.
- `timeOfDay` — `solar` toggle (`true` by default, using coarse IANA time-zone coordinates for real seasonal sunrise/sunset transitions) and fallback `schedule` start hours (`dawn: 5`, `day: 8`, `dusk: 17`, `night: 20`) on the viewer's 24-hour local clock.
- `profile` — `name`, `host`, optional `handle` and `bio` (set either to `''` to hide), and the terminal `command`.
- `links` — array of `{ id, label, meta, icon, href }` or `{ id, label, meta, icon, copy }` items. Set `href` to open a URL/`mailto:` link, or set `copy` (a string, or `true` to copy `meta`) to render a click-to-copy button with `[copy]` / `[copied!]` terminal feedback. Built-in 16×16 pixel icon keys:
  `github`, `twitter`, `x`, `mail`, `globe`, `discord`, `bluesky`, `blog`, `rss`.
- `projects` — array of `{ name, href }` entries listed by the `ls -l` terminal command (`drwxr-xr-x <user> <name>` with `href` linked directly on the project name).
- `labels` — all visible field keys (`user`, `handle`, `bio`, `links`), tray switcher labels, tooltips, and accessibility labels.
- `behavior` — toggles for `showClock`, `showTimeSwitch`, `loginScreen`, `bootAnimation`, and `startMinimized`.

No build step is needed after editing `config.js`.

## Local Preview

Serve the repository root with any static HTTP server (ES modules require HTTP rather than `file://`):

```bash
npx serve .
```

Or with Python:

```bash
python -m http.server 3000
```

Then open `http://localhost:3000`.

Useful query parameters for previewing and testing:

- `?mood=auto|dawn|day|dusk|night` — start in auto mode or pin a specific mood manually
- `?hour=0..23` — simulate the viewer's local hour for testing auto resolution
- `?tz=Europe/Riga` — simulate an IANA time zone (e.g., `Asia/Tokyo`, `UTC`)
- `?date=YYYY-MM-DD` — simulate a calendar date (e.g., `2026-06-21`, `2026-12-21`)
- `?lat=57&lon=24.1` — simulate explicit coordinates
- `?solar=0|1` — toggle solar sunrise/sunset mode on or off
- `?t=0` — freeze animation at exact loop time `t` seconds (skips login screen & boot animation)
- `?nohud=1` — hide the desktop bar and terminal overlay
- `?size=480x270` — force an explicit internal canvas resolution

## Deploying to GitHub Pages

1. Fork or push this repository to GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Select your branch (`master` or `main`) and folder **`/ (root)`**, then click **Save**.
5. *(Optional)* Add a custom domain under **Custom domain** or commit a `CNAME` file at the repository root.

`.nojekyll` is already included so GitHub Pages serves static files directly without Jekyll processing.

## Customizing the Pixel Art & Moods

The live browser runtime (`main.js` + `src/runtime.js`) only loads pre-rendered PNG layer packs from `assets/moods/<id>/` so visitors never pay WebGL shader compilation costs.

To modify the cityscape geometry, palette, or mood presets:

1. Edit [`src/scene.js`](src/scene.js), [`src/moods.js`](src/moods.js), or fallback UI theme tokens in [`src/time.js`](src/time.js).
2. Re-export one or all pre-lit layer packs offline using Node 22+ and a local Chrome, Chromium, or Edge installation:

```bash
node scripts/export-layers.mjs --mood night
```

Or export all moods (`dawn`, `day`, `dusk`, `night`):

```bash
node scripts/export-layers.mjs --all
```

Additional moods can be switched dynamically via the desktop tray icon, `?mood=<id>`, or `window.__aozora.setMood('<id>')` (pass `'auto'` to resume following local time).

## Project Structure

```text
.
├── config.js                  # All editable profile strings, links, schedule, labels, and toggles
├── index.html                 # Entry HTML page
├── styles.css                 # Pixel-art terminal, desktop bar, tray switcher & mood theme styles
├── main.js                    # Live page bootstrap, auto clock sync, and lazy mood controller
├── assets/moods/
│   ├── dawn/                  # Pre-lit transparent PNG layers + manifest.json (loaded lazily)
│   ├── day/
│   ├── dusk/
│   └── night/
├── src/
│   ├── tz-coords.js           # Compact IANA time zone -> [lat, lon] lookup for permission-free solar math
│   ├── time.js                # Zero-dependency solar schedule resolver, fallback hours & UI theme presets
│   ├── runtime.js             # Lightweight 2D canvas runtime orchestrator & crossfade loop
│   ├── runtime/               # Lazy mood pack cache (packs.js) & live 2D canvas renderer (render.js)
│   ├── commands.js            # Extensible terminal command registry (whoami, ls -l, clear)
│   ├── ui.js                  # Terminal window, desktop bar & autocomplete runner
│   ├── ui/                    # Pixel SVG icons (icons.js), login screen (login.js) & time tray (tray.js)
│   ├── scene.js               # Procedural pixel-art cityscape orchestrator (offline export only)
│   ├── scene/                 # Sky, architecture, foliage, depth layers & dynamic actors (offline export only)
│   └── moods.js               # Full pixelcore lighting & palette presets (offline export only)
├── scripts/
│   ├── export-layers.mjs      # Offline headless Chrome layer exporter (--mood / --all)
│   └── export.html            # WebGL2 export harness
├── engine/                    # Bundled pixelcore WebGL2 engine (used only offline)
├── AGENTS.md                  # Architecture & working guide for coding agents
├── .nojekyll                  # Disables Jekyll on GitHub Pages
└── LICENSE                    # MIT License
```

## Credits

The procedural pixel-art cityscape and offline lighting pipeline were created with the [`pixelcore`](https://github.com/xikhar/pixelcore) skill and its bundled MIT-licensed WebGL2 engine.

## License

MIT — see [`LICENSE`](LICENSE) for details.
