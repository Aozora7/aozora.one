// @ts-check
/**
 * Application entry point — instant-loading 2D Canvas pixel-art cityscape + terminal profile UI.
 *
 * Defaults to dynamic time of day based on the viewer's local clock (`dawn` / `day` / `dusk` / `night`)
 * and lazily loads mood asset packs only when selected or when the local clock crosses a boundary.
 *
 * Customize profile details, links, schedule, and labels in `./config.js`.
 * Regenerate pre-lit scene layers via `node scripts/export-layers.mjs --all`.
 *
 * URL params:
 *   ?mood=auto|dawn|day|dusk|night  Override initial mood (default: CONFIG.site.defaultMood -> 'auto')
 *   ?hour=0..23                     Simulate viewer local hour (useful for testing auto time of day)
 *   ?size=480x270                   Force a fixed internal resolution (testing)
 *   ?nohud=1                        Hide terminal profile overlay
 *   ?t=0                            Freeze animation at exact time t seconds (deterministic screenshots)
 */
import { CONFIG } from './config.js';
import {
  MOOD_PRESETS,
  isValidMoodId,
  resolveMoodForDate,
  resolveMoodForHour,
} from './src/time.js';
import {
  loadMoodPack,
  applyMoodTheme,
  createCityRuntime,
  isMoodLoaded,
  getLoadedMoods,
} from './src/runtime.js';
import { mountLoginScreen, mountProfileUi } from './src/ui.js';

const params = new URLSearchParams(location.search);
const schedule = CONFIG.timeOfDay?.schedule;
const simulatedHour = params.has('hour') && Number.isFinite(Number(params.get('hour')))
  ? Number(params.get('hour'))
  : null;

/** Resolve the automatic mood for the viewer's current local time (or simulated ?hour). */
function getClockMood() {
  return simulatedHour !== null
    ? resolveMoodForHour(simulatedHour, schedule)
    : resolveMoodForDate(new Date(), schedule);
}

const rawMoodParam = params.get('mood');
const configuredDefault = CONFIG.site.defaultMood || 'auto';
const requestedMode = rawMoodParam || configuredDefault;

/** @type {'auto' | 'manual'} */
let timeMode = requestedMode === 'auto' || !isValidMoodId(requestedMode) ? 'auto' : 'manual';
/** @type {import('./src/time.js').MoodId} */
let activeMoodId = timeMode === 'manual' && isValidMoodId(requestedMode)
  ? requestedMode
  : getClockMood();
/** @type {import('./src/time.js').MoodId | null} */
let loadingMoodId = null;

const explicitSize = params.get('size');
const frozenT = params.has('t') ? Number(params.get('t')) : null;
const hideHud = params.get('nohud') === '1' || params.get('nohud') === 'true';

// Apply the resolved mood's lightweight theme immediately so login screen & page bg never flash wrong colors
const initialPreset = MOOD_PRESETS[activeMoodId] || MOOD_PRESETS.day;
applyMoodTheme(initialPreset.ui, initialPreset.skyZenith);

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
if (CONFIG.site.canvasAriaLabel) {
  canvas.setAttribute('aria-label', CONFIG.site.canvasAriaLabel);
}

// Show the pixel-art OS login loading screen immediately while ONLY the active mood pack downloads
const login = mountLoginScreen({
  config: CONFIG,
  skip: hideHud || frozenT !== null,
});

const t0 = performance.now();
const loadingLabel = CONFIG.labels.loginStatusLoading || 'loading desktop';

// Lazily load ONLY the active mood pack + wait (capped at 400ms) for webfont readiness
const fontsReady = document.fonts?.ready
  ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 400))])
  : Promise.resolve();

const [pack] = await Promise.all([
  loadMoodPack(activeMoodId, ({ loaded, total }) => {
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

/** @type {Set<() => void>} */
const timeListeners = new Set();

function getTimeState() {
  return {
    mode: timeMode,
    moodId: activeMoodId,
    autoMoodId: getClockMood(),
    loadingMoodId,
    loadedMoods: getLoadedMoods(),
  };
}

function notifyTimeState() {
  for (const fn of timeListeners) fn();
}

/**
 * Switch to `'auto'` (viewer's local clock) or a specific manual mood id,
 * lazily fetching the mood's asset pack only if it is not already cached.
 * @param {'auto' | import('./src/time.js').MoodId} target
 */
async function selectTimeTarget(target) {
  const nextMode = target === 'auto' ? 'auto' : 'manual';
  const nextMood = target === 'auto'
    ? getClockMood()
    : (isValidMoodId(target) ? target : activeMoodId);

  timeMode = nextMode;
  if (nextMood === activeMoodId && runtime.getMoodId() === nextMood && !loadingMoodId) {
    notifyTimeState();
    return { moodId: activeMoodId, mode: timeMode, fromCache: true };
  }

  const fromCache = isMoodLoaded(nextMood);
  loadingMoodId = fromCache ? null : nextMood;
  notifyTimeState();

  try {
    const res = await runtime.setMood(nextMood);
    if (res.applied) {
      activeMoodId = /** @type {import('./src/time.js').MoodId} */ (res.moodId);
    }
    if (loadingMoodId === nextMood) {
      loadingMoodId = null;
    }
    notifyTimeState();
    return { moodId: activeMoodId, mode: timeMode, fromCache: res.fromCache };
  } catch (err) {
    if (loadingMoodId === nextMood) {
      loadingMoodId = null;
    }
    notifyTimeState();
    throw err;
  }
}

const timeController = {
  getState: getTimeState,
  select: selectTimeTarget,
  subscribe(fn) {
    timeListeners.add(fn);
    return () => timeListeners.delete(fn);
  },
};

// Keep Auto mode synchronized when the viewer's local clock crosses a time-of-day boundary
if (frozenT === null && simulatedHour === null) {
  window.setInterval(() => {
    if (timeMode !== 'auto') return;
    const clockMood = getClockMood();
    if (clockMood !== activeMoodId && loadingMoodId !== clockMood) {
      selectTimeTarget('auto').catch(() => {});
    } else {
      notifyTimeState();
    }
  }, 15000);
}

// Dismiss the login screen to reveal the live cityscape, then launch the terminal boot animation
await login.finish();
const ui = mountProfileUi({
  config: CONFIG,
  instant: frozenT !== null,
  timeController,
});

const loadMs = Math.round((performance.now() - t0) * 10) / 10;

// Small debug & runtime API handle
/** @type {any} */ (window).__aozora = {
  ready: true,
  loadMs,
  runtime,
  ui,
  setMood: (/** @type {'auto' | import('./src/time.js').MoodId} */ id) => selectTimeTarget(id),
  getTimeState,
  isMoodLoaded,
  getLoadedMoods,
  layout: () => runtime.getLayout(),
};
