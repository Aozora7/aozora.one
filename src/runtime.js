// @ts-check
/**
 * Ultra-lightweight HTML5 2D Canvas pixel-art compositor for pre-lit pixelcore layer packs.
 *
 * Zero WebGL2 shader compilation, ~120 KB per mood pack, < 50 ms startup, 0 ms instant resize
 * across all aspect ratios (32:9 ultrawide -> 16:9 desktop -> 9:19.5 mobile portrait).
 *
 * Mood packs are loaded lazily on demand and cached in memory (`./runtime/packs.js`);
 * frame rendering and live movers live in `./runtime/render.js`.
 */
import {
  isMoodLoaded,
  getLoadedMoods,
  loadMoodPack,
  applyMoodTheme,
  computeViewportLayout,
} from './runtime/packs.js';
import { renderMoodPack } from './runtime/render.js';

export {
  isMoodLoaded,
  getLoadedMoods,
  loadMoodPack,
  applyMoodTheme,
  computeViewportLayout,
};

const DEFAULT_TRANSITION_MS = 800;

/** Smooth ease-in-out cubic curve for atmospheric time-of-day crossfades. @param {number} u */
function easeInOutCubic(u) {
  const c = Math.max(0, Math.min(1, u));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/**
 * Create the 60 fps whole-pixel 2D Canvas cityscape runtime.
 * @param {{ canvas: HTMLCanvasElement, pack: import('./runtime/packs.js').MoodPack, explicitSize?: string | null }} opts
 */
export function createCityRuntime({ canvas, pack, explicitSize = null }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('2D Canvas context unavailable');

  let currentPack = pack;
  let layout = computeViewportLayout(explicitSize, currentPack.manifest.world);
  let rafId = 0;
  let startMs = performance.now();
  let pausedTime = /** @type {number | null} */ (null);
  let readyFired = false;
  let moodSeq = 0;

  /**
   * Active smooth time-of-day transition state.
   * @type {{ fromPack: import('./runtime/packs.js').MoodPack | null, fromSnapshot: HTMLCanvasElement | null, startMs: number, durationMs: number, lastProgress: number } | null}
   */
  let transition = null;

  /** Reusable offscreen internal-resolution buffers allocated lazily on first mood switch. @type {Map<'A'|'B'|'snap', { buf: HTMLCanvasElement, ctx: CanvasRenderingContext2D | null }>} */
  const offscreenPool = new Map();

  /** Ensure an offscreen buffer matches current integer canvas dimensions [W, H]. @param {'A'|'B'|'snap'} kind */
  function ensureOffscreen(kind) {
    let entry = offscreenPool.get(kind);
    if (!entry) {
      const buf = document.createElement('canvas');
      entry = { buf, ctx: buf.getContext('2d', { alpha: false }) };
      offscreenPool.set(kind, entry);
    }
    if (entry.buf.width !== layout.W || entry.buf.height !== layout.H) {
      entry.buf.width = layout.W;
      entry.buf.height = layout.H;
    }
    if (entry.ctx) entry.ctx.imageSmoothingEnabled = false;
    return entry;
  }

  /** Apply integer canvas dimensions & CSS scale in 0 ms. */
  function resize() {
    layout = computeViewportLayout(explicitSize, currentPack.manifest.world);
    if (canvas.width !== layout.W || canvas.height !== layout.H) {
      canvas.width = layout.W;
      canvas.height = layout.H;
      if (transition?.fromSnapshot) transition = null;
    }
    canvas.style.width = `${layout.W * layout.scale}px`;
    canvas.style.height = `${layout.H * layout.scale}px`;
    document.documentElement?.style?.setProperty?.('--px', `${layout.scale}px`);
    ctx.imageSmoothingEnabled = false;
  }

  /**
   * Draw one frame at elapsed loop time `t` seconds, smoothly crossfading between
   * outgoing and incoming mood packs while a time-of-day transition is active.
   * @param {number} t
   * @param {number} [nowMs]
   */
  function drawFrame(t, nowMs = performance.now()) {
    if (transition) {
      const raw = transition.durationMs > 0
        ? (nowMs - transition.startMs) / transition.durationMs
        : 1;
      if (raw >= 1) {
        transition = null;
        renderMoodPack(ctx, currentPack, layout, t);
      } else {
        const eased = easeInOutCubic(raw);
        transition.lastProgress = eased;
        const a = ensureOffscreen('A');
        const b = ensureOffscreen('B');
        if (a.ctx && b.ctx) {
          if (transition.fromSnapshot) {
            a.ctx.globalAlpha = 1;
            a.ctx.drawImage(transition.fromSnapshot, 0, 0);
          } else if (transition.fromPack) {
            renderMoodPack(a.ctx, transition.fromPack, layout, t);
          }
          renderMoodPack(b.ctx, currentPack, layout, t);

          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = 1;
          ctx.drawImage(a.buf, 0, 0);
          ctx.globalAlpha = eased;
          ctx.drawImage(b.buf, 0, 0);
          ctx.globalAlpha = 1;
        } else {
          renderMoodPack(ctx, currentPack, layout, t);
        }
      }
    } else {
      renderMoodPack(ctx, currentPack, layout, t);
    }

    if (!readyFired) {
      readyFired = true;
      window.dispatchEvent(new CustomEvent('aozora:ready'));
    }
  }

  function tick(now) {
    const t = pausedTime !== null ? pausedTime : Math.max(0, (now - startMs) / 1000);
    drawFrame(t, now);
    rafId = requestAnimationFrame(tick);
  }

  resize();
  applyMoodTheme(currentPack.manifest.ui, currentPack.manifest.skyZenith);

  const onResize = () => {
    resize();
    const t = pausedTime !== null ? pausedTime : (performance.now() - startMs) / 1000;
    drawFrame(t);
  };
  window.addEventListener('resize', onResize);

  return {
    start() {
      cancelAnimationFrame(rafId);
      startMs = performance.now();
      drawFrame(0);
      rafId = requestAnimationFrame(tick);
    },
    stop() {
      cancelAnimationFrame(rafId);
      rafId = 0;
    },
    /** Seek and freeze at time `t` seconds (or pass null to resume live clock). */
    setTime(t) {
      pausedTime = t;
      if (t !== null) {
        transition = null;
        drawFrame(t);
      }
    },
    /**
     * Lazily load and smoothly transition to another mood pack at runtime (cached after first load).
     * Guarded against out-of-order resolution during rapid switching.
     * @param {string} moodId
     * @param {((progress: { loaded: number, total: number, layerId?: string }) => void) | {
     *   onProgress?: (progress: { loaded: number, total: number, layerId?: string }) => void,
     *   animate?: boolean,
     *   durationMs?: number,
     * }} [progressOrOpts]
     */
    async setMood(moodId, progressOrOpts) {
      const opts = typeof progressOrOpts === 'function'
        ? { onProgress: progressOrOpts }
        : (progressOrOpts || {});
      const seq = ++moodSeq;
      const fromCache = isMoodLoaded(moodId);
      const next = await loadMoodPack(moodId, opts.onProgress);
      if (seq !== moodSeq) {
        return { moodId: next.manifest.moodId, applied: false, fromCache };
      }

      const prevPack = currentPack;
      const sameMood = prevPack.manifest.moodId === next.manifest.moodId;
      const durationMs = typeof opts.durationMs === 'number' ? opts.durationMs : DEFAULT_TRANSITION_MS;
      const shouldAnimate = !sameMood
        && durationMs > 0
        && (opts.animate ?? (pausedTime === null));

      const now = performance.now();
      if (shouldAnimate) {
        if (transition) {
          const snap = ensureOffscreen('snap');
          if (snap.ctx) {
            snap.ctx.globalAlpha = 1;
            snap.ctx.drawImage(canvas, 0, 0);
          }
          transition = {
            fromPack: null,
            fromSnapshot: snap.buf,
            startMs: now,
            durationMs,
            lastProgress: 0,
          };
        } else {
          transition = {
            fromPack: prevPack,
            fromSnapshot: null,
            startMs: now,
            durationMs,
            lastProgress: 0,
          };
        }
      } else {
        transition = null;
      }

      currentPack = next;
      applyMoodTheme(next.manifest.ui, next.manifest.skyZenith);
      resize();
      const t = pausedTime !== null ? pausedTime : (now - startMs) / 1000;
      drawFrame(t, now);
      window.dispatchEvent(new CustomEvent('aozora:moodchange', { detail: { moodId: next.manifest.moodId } }));
      return { moodId: next.manifest.moodId, applied: true, fromCache, animated: shouldAnimate };
    },
    isTransitioning: () => Boolean(transition),
    getTransitionProgress: () => (transition ? transition.lastProgress : 1),
    getMoodId: () => currentPack.manifest.moodId,
    isMoodLoaded,
    getLayout: () => ({ ...layout }),
    dispose() {
      cancelAnimationFrame(rafId);
      rafId = 0;
      window.removeEventListener('resize', onResize);
    },
  };
}
