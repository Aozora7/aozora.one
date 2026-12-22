// @ts-check
/**
 * Entry point for aozora.one — live animated pixel-art Tokyo cityscape + responsive pixel profile page.
 *
 * URL params supported:
 *   ?size=480x270   Force a specific internal art resolution (used for verification & aspect testing)
 *   ?mood=day       Select mood preset from src/moods.js (default: 'day')
 *   ?parallax=0     Disable mouse parallax
 *   ?nohud=1        Hide HTML profile card overlay (used by pixelcore round/shot/record scripts)
 */
import { createApp, readParam } from './engine/pixelcore.js';
import { createCityScene } from './src/scene.js';
import { applyMoodCss } from './src/moods.js';

/**
 * Compute crisp whole-number CSS pixel scale and internal [W, H] for the current viewport.
 * Ensures every art pixel maps to an exact integer block of CSS pixels with zero letterboxing
 * across ultrawide (21:9, 32:9), desktop (16:9), tablet, and mobile portrait (9:16).
 */
function computeViewportResolution() {
  const params = new URLSearchParams(location.search);
  const explicit = params.get('size');
  if (explicit) {
    const m = /^(\d+)x(\d+)$/i.exec(explicit.trim());
    if (m) return { W: Number(m[1]), H: Number(m[2]), scale: 0, explicit: true };
  }

  // Headless pixelcore verification runs (paused=1 or nohud=1 without explicit size) use canonical 480x270
  if (params.has('paused') || params.has('nohud') || params.has('t') || params.has('view')) {
    return { W: 480, H: 270, scale: 0, explicit: true };
  }

  const vw = Math.max(320, window.innerWidth);
  const vh = Math.max(320, window.innerHeight);
  const shortSide = Math.min(vw, vh);

  // Target ~230-300 art px on the short side for crisp retro pixel density matching our references
  let scale = Math.max(2, Math.round(shortSide / 260));
  let W = Math.ceil(vw / scale);
  let H = Math.ceil(vh / scale);

  // Keep internal bounds reasonable for WebGL2 performance & visual framing
  while ((W > 740 || H > 460) && scale < 8) {
    scale++;
    W = Math.ceil(vw / scale);
    H = Math.ceil(vh / scale);
  }
  while (W < 190 && scale > 1) {
    scale--;
    W = Math.ceil(vw / scale);
    H = Math.ceil(vh / scale);
  }

  // Even dimensions keep video encoders and integer splits tidy
  W = W + (W % 2);
  H = H + (H % 2);
  return { W, H, scale, explicit: false };
}

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
const moodId = readParam(location.search, 'mood', 'day');
const allowParallax = readParam(location.search, 'parallax', 1) !== 0;

/** @type {any} */ let currentApp = null;
/** @type {any} */ let activeSceneRef = null;
let currentDims = computeViewportResolution();

/** Sync canvas sizing & CSS `--px` scale token so pixel-art HTML UI locks to the exact same grid. */
function syncCanvasPresentation(dims) {
  if (!dims.explicit && dims.scale > 0) {
    const cssW = dims.W * dims.scale;
    const cssH = dims.H * dims.scale;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    document.documentElement?.style?.setProperty?.('--px', `${dims.scale}px`);
  } else {
    canvas.style.width = '100vw';
    canvas.style.height = '100vh';
    const estScale = Math.max(2, Math.floor(Math.min((window.innerWidth || dims.W) / dims.W, (window.innerHeight || dims.H) / dims.H)));
    document.documentElement?.style?.setProperty?.('--px', `${estScale}px`);
  }
}

async function mountApp(dims) {
  if (currentApp) {
    currentApp.stop();
    currentApp.renderer?.dispose?.();
    currentApp = null;
  }

  syncCanvasPresentation(dims);

  const built = createCityScene({
    W: dims.W,
    H: dims.H,
    moodId,
    seed: 7,
    interactive: allowParallax && !dims.explicit,
  });
  applyMoodCss(built.mood);

  /** @param {any} app */
  const wrappedScene = (app) => {
    const s = built.factory(app);
    activeSceneRef = s;
    return s;
  };

  currentApp = await createApp({
    canvas,
    width: dims.W,
    height: dims.H,
    seed: 7,
    rendererOptions: {
      depth: built.stack.depth,
      quality: 'low',
      ...(dims.explicit ? {} : { autoResize: false }),
    },
    scenes: { main: wrappedScene },
    initial: 'main',
  });

  if (!dims.explicit && dims.scale > 0) {
    // Match exact integer backing buffer so browser CSS nearest-neighbor upscaling stays razor sharp
    canvas.width = dims.W;
    canvas.height = dims.H;
  }

  currentApp.start();
}

await mountApp(currentDims);

// Subtle desktop mouse parallax (ignored on touch devices and reduced-motion preference)
const hasDomWindow = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
const reducedMotion = hasDomWindow && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
if (hasDomWindow && allowParallax && !reducedMotion) {
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !activeSceneRef) return;
    const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    activeSceneRef.setPointer(nx, ny);
  }, { passive: true });
  window.addEventListener('pointerleave', () => {
    activeSceneRef?.setPointer(0, 0);
  });
}

// Debounced responsive resize for live browser sessions (ultrawide <-> desktop <-> portrait)
if (hasDomWindow && !currentDims.explicit) {
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const next = computeViewportResolution();
      if (next.W !== currentDims.W || next.H !== currentDims.H || next.scale !== currentDims.scale) {
        currentDims = next;
        mountApp(next);
      }
    }, 180);
  });
}
