// @ts-check
/**
 * Application entry point — instant-loading 2D Canvas pixel-art cityscape + terminal profile UI.
 *
 * Customize profile details, links, and labels in `./config.js`.
 * Regenerate pre-lit scene layers via `node scripts/export-layers.mjs --mood day`.
 *
 * URL params:
 *   ?mood=day       Select exported mood pack under assets/moods/<mood>/ (default from config.js)
 *   ?size=480x270   Force a fixed internal resolution (testing)
 *   ?nohud=1        Hide terminal profile overlay
 *   ?t=0            Freeze animation at exact time t seconds (deterministic screenshots)
 */
import { CONFIG } from './config.js';
import { loadMoodPack, createCityRuntime } from './src/runtime.js';
import { mountLoginScreen, mountProfileUi } from './src/ui.js';

const params = new URLSearchParams(location.search);
const moodId = params.get('mood') || CONFIG.site.defaultMood || 'day';
const explicitSize = params.get('size');
const frozenT = params.has('t') ? Number(params.get('t')) : null;
const hideHud = params.get('nohud') === '1' || params.get('nohud') === 'true';

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
if (CONFIG.site.canvasAriaLabel) {
  canvas.setAttribute('aria-label', CONFIG.site.canvasAriaLabel);
}

// Show the pixel-art OS login loading screen immediately while cityscape assets load
const login = mountLoginScreen({
  config: CONFIG,
  skip: hideHud || frozenT !== null,
});

const t0 = performance.now();
const loadingLabel = CONFIG.labels.loginStatusLoading || 'loading desktop';

// Load + decode all cityscape layers and wait (capped at 400ms) for webfont readiness
const fontsReady = document.fonts?.ready
  ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 400))])
  : Promise.resolve();

const [pack] = await Promise.all([
  loadMoodPack(moodId, ({ loaded, total }) => {
    const frac = total > 0 ? loaded / total : 1;
    login.setProgress(frac, `${loadingLabel} (${loaded}/${total})`);
  }),
  fontsReady,
]);

// Start rendering the live cityscape behind the login screen before dismissing it
const runtime = createCityRuntime({ canvas, pack, explicitSize });

if (frozenT !== null && Number.isFinite(frozenT)) {
  runtime.setTime(frozenT);
} else {
  runtime.start();
}

// Dismiss the login screen to reveal the live cityscape, then launch the terminal boot animation
await login.finish();
const ui = mountProfileUi({ config: CONFIG, instant: frozenT !== null });

const loadMs = Math.round((performance.now() - t0) * 10) / 10;

// Small debug & runtime API handle
/** @type {any} */ (window).__aozora = {
  ready: true,
  loadMs,
  runtime,
  ui,
  setMood: (/** @type {string} */ id) => runtime.setMood(id),
  layout: () => runtime.getLayout(),
};
