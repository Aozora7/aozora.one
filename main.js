// @ts-check
/**
 * Entry point for aozora.one — instant-loading 2D Canvas pixel-art cityscape + terminal profile UI.
 *
 * Pre-lit panoramic depth layers are authored with pixelcore (`src/scene.js`, `src/moods.js`)
 * and exported via `node scripts/export-layers.mjs --mood day`.
 *
 * URL params:
 *   ?mood=day       Select exported mood pack under assets/moods/<mood>/ (default: 'day')
 *   ?size=480x270   Force a fixed internal resolution (testing)
 *   ?nohud=1        Hide terminal profile overlay
 *   ?t=0            Freeze animation at exact time t seconds (deterministic screenshots)
 */
import { loadMoodPack, createCityRuntime } from './src/runtime.js';
import { mountProfileUi } from './src/ui.js';

const params = new URLSearchParams(location.search);
const moodId = params.get('mood') || 'day';
const explicitSize = params.get('size');
const frozenT = params.has('t') ? Number(params.get('t')) : null;

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));

// Mount the terminal profile window immediately on frame 0
const ui = mountProfileUi({ instant: frozenT !== null });

const t0 = performance.now();
const pack = await loadMoodPack(moodId);
const runtime = createCityRuntime({ canvas, pack, explicitSize });

if (frozenT !== null && Number.isFinite(frozenT)) {
  runtime.setTime(frozenT);
} else {
  runtime.start();
}

const loadMs = Math.round((performance.now() - t0) * 10) / 10;

// Expose tiny debug handle for mood switching, UI control, and telemetry
/** @type {any} */ (window).__aozora = {
  ready: true,
  loadMs,
  runtime,
  ui,
  setMood: (/** @type {string} */ id) => runtime.setMood(id),
  layout: () => runtime.getLayout(),
};
