# aozora.one

A static, zero-dependency personal profile page styled as a pixel-art terminal floating over a live, animated daytime pixel-art cityscape.

Designed to work cleanly on GitHub Pages with no build step: the live site composites pre-lit, palette-snapped PNG depth layers (~120 KB total) on an HTML5 2D canvas for instant startup and smooth animation across ultrawide, desktop, desktop portrait, and mobile viewports.

## Features

- **Single-file configuration** — edit [`config.js`](config.js) to change every visible string, link, tooltip, ARIA label, and UI toggle.
- **Pixel-art terminal UI** — streams a quick boot command (`whoami --links`) with ANSI-styled profile info, 16×16 pixel link icons, a minimize button (`—` or `Escape`), and a top desktop bar chip to restore the window.
- **Layered animated cityscape** — drifting clouds, animated commuter train across an elevated viaduct, swaying utility wires, and subtle environmental motion on a 16-second seamless loop.
- **Responsive framing** — consistent integer pixel scaling from ultrawide (`3440×1440`) and desktop (`2560×1440`) to desktop portrait (`1440×2560`) and mobile phones.
- **Zero runtime dependencies** — plain ES modules, static assets, and `.nojekyll` included for GitHub Pages.

## Quick Customization

Open [`config.js`](config.js) and edit the `CONFIG` object:

- `site` — browser `<title>`, `<meta name="description">`, default mood pack (`'day'`), and canvas ARIA label.
- `profile` — `name`, `host`, optional `handle` and `bio` (set either to `''` to hide), and the terminal `command`.
- `links` — array of `{ id, label, meta, icon, href }` or `{ id, label, meta, icon, copy }` items. Set `href` to open a URL/`mailto:` link, or set `copy` (a string, or `true` to copy `meta`) to render a click-to-copy button with `[copy]` / `[copied!]` terminal feedback. Built-in 16×16 pixel icon keys:
  `github`, `twitter`, `x`, `mail`, `globe`, `discord`, `bluesky`, `blog`, `rss`.
- `labels` — all visible field keys (`user`, `handle`, `bio`, `links`), tooltips, and accessibility labels.
- `behavior` — toggles for `showClock`, `loginScreen`, `bootAnimation`, and `startMinimized`.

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

## Deploying to GitHub Pages

1. Fork or push this repository to GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Select your branch (`master` or `main`) and folder **`/ (root)`**, then click **Save**.
5. *(Optional)* Add a custom domain under **Custom domain** or commit a `CNAME` file at the repository root.

`.nojekyll` is already included so GitHub Pages serves static files directly without Jekyll processing.

## Customizing the Pixel Art & Moods

The live browser runtime (`main.js` + `src/runtime.js`) only loads pre-rendered PNG layer packs from `assets/moods/<id>/` so visitors never pay WebGL shader compilation costs.

To modify the cityscape geometry, palette, or add new moods (e.g., dusk or night):

1. Edit [`src/scene.js`](src/scene.js) or add a mood preset in [`src/moods.js`](src/moods.js).
2. Re-export the pre-lit layer pack offline using Node 22+ and a local Chrome, Chromium, or Edge installation:

```bash
node scripts/export-layers.mjs --mood day
```

Or export all moods defined in `src/moods.js`:

```bash
node scripts/export-layers.mjs --all
```

Additional mood packs can be selected via `CONFIG.site.defaultMood`, the `?mood=<id>` URL query parameter, or `window.__aozora.setMood('<id>')`.

## Project Structure

```text
.
├── config.js                  # All editable profile strings, links, labels, and toggles
├── index.html                 # Entry HTML page
├── styles.css                 # Pixel-art terminal & desktop bar styles
├── main.js                    # Live page bootstrap
├── assets/moods/day/          # Pre-lit transparent PNG layers + manifest.json (~120 KB)
├── src/
│   ├── runtime.js             # Lightweight 2D canvas cityscape compositor
│   ├── ui.js                  # Terminal window, pixel icons, and desktop bar
│   ├── scene.js               # Procedural pixel-art cityscape definition (offline export)
│   └── moods.js               # Mood lighting & palette presets (offline export)
├── scripts/
│   ├── export-layers.mjs      # Offline headless Chrome layer exporter
│   └── export.html            # WebGL2 export harness
├── engine/                    # Bundled pixelcore WebGL2 engine (used only offline)
├── .nojekyll                  # Disables Jekyll on GitHub Pages
└── LICENSE                    # MIT License
```

## Credits

The procedural pixel-art cityscape and offline lighting pipeline were created with the [`pixelcore`](https://github.com/xikhar/pixelcore) skill and its bundled MIT-licensed WebGL2 engine.

## License

MIT — see [`LICENSE`](LICENSE) for details.
