// @ts-check
/**
 * Ultra-lightweight HTML5 2D Canvas pixel-art compositor for pre-lit pixelcore layer packs.
 *
 * Zero WebGL2 shader compilation, ~120 KB per mood pack, < 50 ms startup, 0 ms instant resize
 * across all aspect ratios (32:9 ultrawide -> 16:9 desktop -> 9:19.5 mobile portrait).
 *
 * Mood packs are loaded lazily on demand and cached in memory so switching back to a
 * previously viewed time of day requires zero network requests.
 */

const TAU = Math.PI * 2;
const DEFAULT_TRANSITION_MS = 800;

/**
 * Physically coordinated world-pixel velocities (px/s), invariant to viewport width:
 *   zenith highClouds (1.0..1.875) < sky clouds by altitude (2.0, 4.25, 7.0)
 *   < distant bg2 shuttle (20.0, 1/4-scale match for ~120 km/h)
 *   < bird flock (26.0, graceful mid-sky cruise)
 *   < foreground viaduct train (80.0, 48 px/car -> ~120 km/h)
 */
const FORE_TRAIN_SPEED = 80.0;
const FORE_TRAIN_PERIOD = 20.0; // span = 1600 px (> 1280 world + 238 train + 34 beam)
const FORE_TRAIN_PHASE_PX = 438;

const FAR_TRAIN_SPEED = -20.0;  // exact 1/4 perspective ratio vs foreground train
const FAR_TRAIN_STRIDE = 640;   // period = 32 s (2 * LOOP_T)
const FAR_TRAIN_PHASE_PX = 180;

const BIRD_SPEED = 26.0;
const BIRD_STRIDE = 832;        // period = 32 s (2 * LOOP_T)
const BIRD_PHASE_PX = 500;
const BIRD_CYCLE_S = 3.2;       // 10 flap-glide cycles per 32 s stride

/** Tall-portrait zenith clouds (baseOy > 0), ordered highest/slowest -> lowest/faster. */
const HIGH_CLOUD_DEFS = [
  { yFrac: 0.16, w: 40, h: 8,  speed: 1.0,   stride: 512, phase: 234 },
  { yFrac: 0.28, w: 58, h: 12, speed: 1.25,  stride: 640, phase: 496 },
  { yFrac: 0.56, w: 72, h: 14, speed: 1.5,   stride: 576, phase: 198 },
  { yFrac: 0.92, w: 54, h: 10, speed: 1.875, stride: 480, phase: 74  },
];

/** Sky drifting cloud lanes with altitude-differentiated speeds & scale. */
const SKY_CLOUD_LANES = [
  { alt: 'high', yFrac: 0.10, speed: 2.0,  stride: 512, phase: 472, dayW: 16, wispW: 24, alphaScale: 0.80 },
  { alt: 'mid',  yFrac: 0.48, speed: 4.25, stride: 544, phase: 196, dayW: 22, wispW: 30, alphaScale: 0.92 },
  { alt: 'low',  yFrac: 0.90, speed: 7.0,  stride: 448, phase: 136, dayW: 28, wispW: 38, alphaScale: 1.00 },
];

/**
 * 3/4 side-profile flying bird sprites heading right (+x).
 * Each pose lists [dx, dy, w, h, tone] (tone 0 = body/near wing, tone 1 = far wing)
 * plus vertical lift offset `bodyDy` coupled to wing thrust.
 * Poses: 0 UP, 1 MID_DOWN, 2 DOWN, 3 MID_UP, 4 GLIDE.
 */
const BIRD_SPRITES = {
  lg: [
    // 0: UP (peak upstroke, wings swept high in 3/4 V)
    { bodyDy: 1, rects: [[-2, 0, 5, 1, 0], [-1, -1, 2, 1, 0], [-2, -2, 1, 1, 0], [1, -1, 1, 1, 1], [0, -2, 1, 1, 1], [-1, -3, 1, 1, 1]] },
    // 1: MID_DOWN (power stroke driving past horizontal)
    { bodyDy: 0, rects: [[-2, 0, 5, 1, 0], [-1, 1, 2, 1, 0], [0, -1, 2, 1, 1]] },
    // 2: DOWN (deep thrust below belly, body lifts -1 px)
    { bodyDy: -1, rects: [[-2, 0, 5, 1, 0], [-1, 1, 2, 1, 0], [-2, 2, 1, 1, 0], [1, 1, 1, 1, 1], [0, 2, 1, 1, 1]] },
    // 3: MID_UP (wrist-flexed recovery upstroke)
    { bodyDy: 0, rects: [[-2, 0, 5, 1, 0], [-2, -1, 2, 1, 0], [1, -1, 1, 1, 1], [0, -2, 1, 1, 1]] },
    // 4: GLIDE (outstretched soaring gull dihedral)
    { bodyDy: 0, rects: [[-2, 0, 5, 1, 0], [-3, 1, 3, 1, 0], [-1, -1, 2, 1, 1]] },
  ],
  sm: [
    // 0: UP
    { bodyDy: 1, rects: [[-1, 0, 4, 1, 0], [-1, -1, 1, 1, 0], [-2, -2, 1, 1, 0], [0, -1, 1, 2, 1]] },
    // 1: MID_DOWN
    { bodyDy: 0, rects: [[-1, 0, 4, 1, 0], [-1, 1, 1, 1, 0], [0, -1, 1, 1, 1]] },
    // 2: DOWN
    { bodyDy: -1, rects: [[-1, 0, 4, 1, 0], [-1, 1, 1, 1, 0], [-2, 2, 1, 1, 0], [0, 1, 1, 1, 1]] },
    // 3: MID_UP
    { bodyDy: 0, rects: [[-1, 0, 4, 1, 0], [-2, -1, 1, 1, 0], [0, -1, 1, 1, 1]] },
    // 4: GLIDE
    { bodyDy: 0, rects: [[-1, 0, 4, 1, 0], [-2, 1, 2, 1, 0], [-1, -1, 2, 1, 1]] },
  ],
};

/** Loose asymmetric echelon flock: closer lead birds ('lg') + distant trailing birds ('sm'). */
const BIRD_FLOCK = [
  { dx: 0,   dy: 0,  size: /** @type {'lg'|'sm'} */ ('lg'), phase: 0.00, flapFrac: 0.56, flaps: 4, driftP: 0.10 },
  { dx: -13, dy: -6, size: /** @type {'lg'|'sm'} */ ('lg'), phase: 0.23, flapFrac: 0.52, flaps: 3, driftP: 0.37 },
  { dx: -11, dy: 7,  size: /** @type {'lg'|'sm'} */ ('lg'), phase: 0.57, flapFrac: 0.58, flaps: 4, driftP: 0.64 },
  { dx: -24, dy: 1,  size: /** @type {'lg'|'sm'} */ ('sm'), phase: 0.81, flapFrac: 0.50, flaps: 3, driftP: 0.82 },
  { dx: -31, dy: -8, size: /** @type {'lg'|'sm'} */ ('sm'), phase: 0.39, flapFrac: 0.54, flaps: 3, driftP: 0.25 },
  { dx: -39, dy: 5,  size: /** @type {'lg'|'sm'} */ ('sm'), phase: 0.66, flapFrac: 0.60, flaps: 4, driftP: 0.51 },
];

/** Positive modulo in [0, m). @param {number} n @param {number} m */
function posMod(n, m) {
  const r = n % m;
  return r < 0 ? r + m : r;
}

/**
 * Invoke `fn(screenX, worldX)` for every periodic world-space instance visible in `[-margin, viewW + margin]`.
 * Keeps world-pixel velocity constant across mobile, 1080p, 1440p, and ultrawide viewports.
 *
 * @param {number} baseOx
 * @param {number} viewW
 * @param {number} t
 * @param {number} speedPxPerSec
 * @param {number} stride
 * @param {number} phasePx
 * @param {number} margin
 * @param {(screenX: number, worldX: number) => void} fn
 */
function forEachTiledX(baseOx, viewW, t, speedPxPerSec, stride, phasePx, margin, fn) {
  const viewMinWorld = -baseOx - margin;
  const viewMaxWorld = viewW - baseOx + margin;
  const shift = posMod(phasePx + speedPxPerSec * t, stride);
  const kStart = Math.floor((viewMinWorld - shift) / stride);
  const kEnd = Math.ceil((viewMaxWorld - shift) / stride);
  for (let k = kStart; k <= kEnd; k++) {
    const worldX = k * stride + shift;
    if (worldX < viewMinWorld || worldX > viewMaxWorld) continue;
    fn(Math.round(baseOx + worldX), worldX);
  }
}

/**
 * Resolve pose index (0..4) and vertical flight arc offset (whole px) for one bird at time `t`.
 * Uses an asymmetric flap-burst + soaring-glide cadence with individual phase offsets.
 *
 * @param {typeof BIRD_FLOCK[number]} bird
 * @param {number} t
 */
function sampleBirdFlight(bird, t) {
  const u = posMod(t / BIRD_CYCLE_S + bird.phase, 1);
  if (u < bird.flapFrac) {
    const burstU = u / bird.flapFrac;
    const strokeU = (burstU * bird.flaps) % 1;
    // Asymmetric wingbeat: lingering peak -> brisk power downstroke -> lift trough -> recovery
    let pose = 3;
    if (strokeU < 0.26) pose = 0;
    else if (strokeU < 0.44) pose = 1;
    else if (strokeU < 0.68) pose = 2;
    // Gentle climb across the active flap burst (+1 -> -1 px)
    const climbDy = Math.round(1 - burstU * 2);
    return { pose, arcDy: climbDy };
  }
  // Outstretched soaring glide: crests slightly then settles gently before next flap burst
  const glideU = (u - bird.flapFrac) / (1 - bird.flapFrac);
  const settleDy = Math.round(-1 + glideU * 2);
  return { pose: 4, arcDy: settleDy };
}

/** Smooth ease-in-out cubic curve for atmospheric time-of-day crossfades. @param {number} u */
function easeInOutCubic(u) {
  const c = Math.max(0, Math.min(1, u));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/** @typedef {Awaited<ReturnType<typeof loadMoodPackInternal>>} MoodPack */

/** In-memory cache of decoded mood packs keyed by mood id. @type {Map<string, MoodPack>} */
const packCache = new Map();
/** In-flight mood pack loads keyed by mood id for request deduplication. @type {Map<string, Promise<MoodPack>>} */
const pendingLoads = new Map();

/** Convert 0xRRGGBB integer to '#rrggbb'. @param {number} n */
const hex = (n) => `#${(n >>> 0).toString(16).padStart(6, '0')}`;

/** Periodic 0..1 sawtooth with integer cycles per loop T. */
function cycle(t, T, n = 1) {
  const v = ((t / T) * n) % 1;
  return v < 0 ? v + 1 : v;
}

/** Periodic 0..1 pulse with duty width in (0, 1). */
function pulse(t, T, n, phase = 0, width = 0.35) {
  const u = cycle(t + phase * (T / n), T, n);
  return u < width ? 1 : 0;
}

/** Periodic smooth wind function matching pixelcore's loopWind. */
function loopWind(x, t, T, amp = 1) {
  const u = t / T;
  return amp * (
    Math.sin(TAU * (u + x * 0.0033)) * 0.55
    + Math.sin(TAU * (2 * u + x * 0.0071) + 1.3) * 0.28
    + Math.sin(TAU * (5 * u + x * 0.017)) * 0.10
  );
}

/** Deterministic integer hash -> [0, 1). */
function hash2(x, y, seed = 1) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Load and decode an Image from URL so first canvas paint is hitch-free. @param {string} src @returns {Promise<HTMLImageElement>} */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

/** Mix two [r,g,b] triples by t in [0,1] and return '#rrggbb'. */
function mixRgbHex(a, b, t) {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `#${((r << 16) | (g << 8) | bl).toString(16).padStart(6, '0')}`;
}

/** Sample the exact top-center RGB of an image so tall portrait skies continue with zero seam. */
function sampleTopRgb(img) {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  const g = c.getContext('2d');
  if (!g) return [18, 98, 158];
  g.drawImage(img, Math.floor(img.width / 2), 0, 1, 1, 0, 0, 1, 1);
  const d = g.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}

/**
 * Internal uncached loader for one mood pack (`assets/moods/<moodId>/manifest.json` + layer PNGs).
 * @param {string} moodId
 * @param {(progress: { loaded: number, total: number, layerId?: string }) => void} [onProgress]
 */
async function loadMoodPackInternal(moodId, onProgress) {
  const base = `assets/moods/${encodeURIComponent(moodId)}`;
  const res = await fetch(`${base}/manifest.json`);
  if (!res.ok) throw new Error(`Mood pack "${moodId}" not found (${res.status})`);
  const manifest = await res.json();

  const entries = Object.entries(manifest.layers);
  const total = entries.length;
  let loadedCount = 0;
  onProgress?.({ loaded: 0, total });

  const loaded = await Promise.all(
    entries.map(async ([id, info]) => {
      const img = await loadImage(`${base}/${info.file}`);
      loadedCount++;
      onProgress?.({ loaded: loadedCount, total, layerId: id });
      return [id, { ...info, img }];
    }),
  );

  const layers = Object.fromEntries(loaded);
  const skyTopRgb = layers.sky ? sampleTopRgb(layers.sky.img) : [18, 98, 158];

  return {
    manifest,
    layers,
    skyTopRgb,
  };
}

/** Return true if a mood pack has already been lazily loaded and cached in memory. @param {string} moodId */
export function isMoodLoaded(moodId) {
  return packCache.has(moodId);
}

/** Return all mood ids currently cached in memory. */
export function getLoadedMoods() {
  return [...packCache.keys()];
}

/**
 * Lazily load (or return from memory cache) a pre-exported mood pack.
 * Deduplicates concurrent requests for the same mood id.
 * @param {string} [moodId]
 * @param {(progress: { loaded: number, total: number, layerId?: string }) => void} [onProgress]
 * @returns {Promise<MoodPack>}
 */
export async function loadMoodPack(moodId = 'day', onProgress) {
  const cached = packCache.get(moodId);
  if (cached) {
    const total = Object.keys(cached.layers).length;
    onProgress?.({ loaded: total, total });
    return cached;
  }

  let promise = pendingLoads.get(moodId);
  if (!promise) {
    promise = loadMoodPackInternal(moodId, onProgress)
      .then((pack) => {
        packCache.set(moodId, pack);
        pendingLoads.delete(moodId);
        return pack;
      })
      .catch((err) => {
        pendingLoads.delete(moodId);
        throw err;
      });
    pendingLoads.set(moodId, promise);
  }
  return promise;
}

/**
 * Apply mood CSS custom properties and browser theme-color onto document root.
 * @param {Record<string, string>} uiTokens
 * @param {string} [skyZenith]
 */
export function applyMoodTheme(uiTokens, skyZenith) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement?.style;
  if (root && uiTokens) {
    for (const [k, v] of Object.entries(uiTokens)) {
      const cssVar = `--ui-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
      root.setProperty(cssVar, v);
    }
  }
  if (skyZenith) {
    root?.setProperty('--ui-sky-bg', skyZenith);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', skyZenith);
  }
}

/**
 * Compute crisp whole-number CSS pixel scale and integer internal [W, H] for the current viewport.
 * Keeps mobile phones at 2x and desktop/ultrawide viewports (720p -> 1080p -> 1440p -> 21:9 1440p)
 * locked at 3x so building pixel scale stays consistent with ~800px-tall viewports while larger
 * monitors reveal more panoramic skyline horizontally and more open sky vertically.
 */
export function computeViewportLayout(explicitSize = null, worldSize = [1280, 560]) {
  if (explicitSize) {
    const m = /^(\d+)x(\d+)$/i.exec(explicitSize.trim());
    if (m) {
      const W = Number(m[1]), H = Number(m[2]);
      const scale = Math.max(1, Math.floor(Math.min(window.innerWidth / W, window.innerHeight / H)));
      return { W, H, scale, explicit: true };
    }
  }

  const vw = Math.max(320, window.innerWidth || 960);
  const vh = Math.max(320, window.innerHeight || 540);
  const shortSide = Math.min(vw, vh);
  const [maxW] = worldSize;

  let scale = shortSide <= 540 ? 2 : 3;
  let W = Math.ceil(vw / scale);
  let H = Math.ceil(vh / scale);

  while (W > maxW && scale < 8) {
    scale++;
    W = Math.ceil(vw / scale);
    H = Math.ceil(vh / scale);
  }
  while (W < 190 && scale > 1) {
    scale--;
    W = Math.ceil(vw / scale);
    H = Math.ceil(vh / scale);
  }

  W += W % 2;
  H += H % 2;
  return { W, H, scale, explicit: false };
}

/**
 * Create the 60 fps whole-pixel 2D Canvas cityscape runtime.
 * @param {{ canvas: HTMLCanvasElement, pack: MoodPack, explicitSize?: string | null }} opts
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
   * When `fromPack` is set, both outgoing and incoming moods animate live at 60 fps during the crossfade.
   * If interrupted mid-transition, `fromSnapshot` freezes the exact current blended frame to avoid pops.
   * @type {{ fromPack: MoodPack | null, fromSnapshot: HTMLCanvasElement | null, startMs: number, durationMs: number, lastProgress: number } | null}
   */
  let transition = null;

  /** Reusable offscreen internal-resolution buffers allocated lazily on first mood switch. */
  let bufA = /** @type {HTMLCanvasElement | null} */ (null);
  let ctxA = /** @type {CanvasRenderingContext2D | null} */ (null);
  let bufB = /** @type {HTMLCanvasElement | null} */ (null);
  let ctxB = /** @type {CanvasRenderingContext2D | null} */ (null);
  let snapBuf = /** @type {HTMLCanvasElement | null} */ (null);
  let snapCtx = /** @type {CanvasRenderingContext2D | null} */ (null);

  /** Ensure an offscreen buffer matches current integer canvas dimensions [W, H]. */
  function ensureOffscreen(kind) {
    if (kind === 'A') {
      if (!bufA) {
        bufA = document.createElement('canvas');
        ctxA = bufA.getContext('2d', { alpha: false });
      }
      if (bufA.width !== layout.W || bufA.height !== layout.H) {
        bufA.width = layout.W;
        bufA.height = layout.H;
      }
      if (ctxA) ctxA.imageSmoothingEnabled = false;
      return { buf: bufA, ctx: ctxA };
    }
    if (kind === 'B') {
      if (!bufB) {
        bufB = document.createElement('canvas');
        ctxB = bufB.getContext('2d', { alpha: false });
      }
      if (bufB.width !== layout.W || bufB.height !== layout.H) {
        bufB.width = layout.W;
        bufB.height = layout.H;
      }
      if (ctxB) ctxB.imageSmoothingEnabled = false;
      return { buf: bufB, ctx: ctxB };
    }
    if (!snapBuf) {
      snapBuf = document.createElement('canvas');
      snapCtx = snapBuf.getContext('2d', { alpha: false });
    }
    if (snapBuf.width !== layout.W || snapBuf.height !== layout.H) {
      snapBuf.width = layout.W;
      snapBuf.height = layout.H;
    }
    if (snapCtx) snapCtx.imageSmoothingEnabled = false;
    return { buf: snapBuf, ctx: snapCtx };
  }

  // Precompute deterministic rooftop vent steam phases
  const STEAM_COUNT = 20;
  const STEAM_LIFE = 4;
  const steamPhases = Array.from({ length: STEAM_COUNT }, (_, i) => hash2(i, 7, 62));

  /** Apply integer canvas dimensions & CSS scale in 0 ms (no re-bake, no shader compile!). */
  function resize() {
    layout = computeViewportLayout(explicitSize, currentPack.manifest.world);
    if (canvas.width !== layout.W || canvas.height !== layout.H) {
      canvas.width = layout.W;
      canvas.height = layout.H;
      // Drop any frozen snapshot from an old viewport size so resize stays crisp
      if (transition?.fromSnapshot) transition = null;
    }
    canvas.style.width = `${layout.W * layout.scale}px`;
    canvas.style.height = `${layout.H * layout.scale}px`;
    document.documentElement?.style?.setProperty?.('--px', `${layout.scale}px`);
    ctx.imageSmoothingEnabled = false;
  }

  /** Draw a 1 px pixel-art Bresenham line in integer coords (no anti-aliasing). */
  function drawPixelLine(targetCtx, x0, y0, x1, y1, color) {
    targetCtx.fillStyle = color;
    let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    let dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0, y = y0;
    while (true) {
      targetCtx.fillRect(x, y, 1, 1);
      if (x === x1 && y === y1) break;
      const e2 = err * 2;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }

  /**
   * Render one complete mood pack onto `targetCtx` at elapsed loop time `t` seconds.
   * @param {CanvasRenderingContext2D} targetCtx
   * @param {MoodPack} packToRender
   * @param {number} t
   */
  function renderPack(targetCtx, packToRender, t) {
    const { manifest: M, layers: L } = packToRender;
    const T = M.loopT || 16;
    const [WORLD_W, WORLD_H] = M.world;
    const W = layout.W;
    const H = layout.H;
    const C = M.colors;
    const cel = M.celestial || { stars: false, moon: false, birds: true, cloudPuffs: true };
    const act = M.activity || {};
    const isNight = M.moodId === 'night';
    const litPalette = C.windowLit || [0xffda78, 0xff9e44, 0xfff0c4, 0x84dcff];

    const baseOx = Math.round(W / 2 - WORLD_W / 2);
    const baseOy = Math.round(H - WORLD_H);

    /** Draw a trimmed pre-lit layer PNG at its fixed integer position. */
    const drawLayer = (id) => {
      const layer = L[id];
      if (!layer) return [0, 0];
      targetCtx.drawImage(layer.img, baseOx + layer.trimX, baseOy + layer.trimY);
      return [baseOx, baseOy];
    };

    // 0. Seamless banded high-altitude sky above WORLD_H (for tall desktop portrait displays like 1440x2560!)
    targetCtx.imageSmoothingEnabled = false;
    targetCtx.globalAlpha = 1;
    const topRgb = packToRender.skyTopRgb || [18, 98, 158];
    if (baseOy > 0) {
      const deepRgb = M.skyDeepRgb || [
        Math.max(4, Math.round(topRgb[0] * 0.48)),
        Math.max(6, Math.round(topRgb[1] * 0.56)),
        Math.max(14, Math.round(topRgb[2] * 0.72)),
      ];
      const bands = 6;
      const bandH = Math.ceil(baseOy / bands);
      for (let b = 0; b < bands; b++) {
        const f = 1 - b / (bands - 1);
        const y0 = b * bandH;
        const h0 = Math.min(bandH + 2, baseOy - y0 + 2);
        targetCtx.fillStyle = mixRgbHex(topRgb, deepRgb, f * f);
        targetCtx.fillRect(0, y0, W, h0);
        if (b > 0) {
          targetCtx.fillStyle = mixRgbHex(topRgb, deepRgb, Math.pow(1 - (b - 0.5) / (bands - 1), 2));
          for (let sx = 0; sx < W; sx += 8) {
            const dy = Math.round(Math.sin(sx * 0.025 + b * 1.7) * 2);
            targetCtx.fillRect(sx, y0 + dy, 8, 2);
          }
        }
      }

      // Sparse deterministic high-altitude stars on tall displays for night / twilight moods
      if (cel.stars) {
        const highStarCount = isNight ? 24 : 10;
        for (let i = 0; i < highStarCount; i++) {
          const sx = Math.floor(hash2(i, 19, 91) * (W - 12)) + 6;
          const sy = Math.floor(hash2(i, 37, 91) * Math.max(8, baseOy - 10)) + 4;
          const tw = pulse(t, T, 2, hash2(i, 53, 91), 0.30) > 0.1;
          targetCtx.fillStyle = hex(tw ? litPalette[2] : C.cloud[5]);
          targetCtx.globalAlpha = isNight ? (tw ? 0.92 : 0.65) : 0.45;
          targetCtx.fillRect(sx, sy, tw && isNight && i % 5 === 0 ? 2 : 1, 1);
        }
        targetCtx.globalAlpha = 1;
      }

      // Mood-characteristic high-altitude clouds on tall portrait displays (gentle altitude-sheared drift)
      for (const def of HIGH_CLOUD_DEFS) {
        const hy = Math.round(baseOy * def.yFrac);
        forEachTiledX(baseOx, W, t, def.speed, def.stride, def.phase, def.w + 24, (hx) => {
          if (M.moodId === 'day') {
            const cx0 = hx - (def.w >> 1);
            const topW = Math.round(def.w * 0.48) & ~1;
            targetCtx.fillStyle = hex(C.cloud[6]);
            targetCtx.fillRect(cx0 + Math.round(def.w * 0.34), hy - 4, topW, 4);
            targetCtx.fillRect(cx0 + 6, hy, def.w - 10, 4);
            targetCtx.fillStyle = hex(C.cloud[5]);
            targetCtx.fillRect(cx0 + 2, hy + 4, def.w - 4, 2);
            targetCtx.fillStyle = hex(C.cloud[2]);
            targetCtx.fillRect(cx0, hy + 6, def.w - 2, 2);
            targetCtx.fillStyle = hex(C.cloud[1]);
            targetCtx.fillRect(cx0 + 4, hy + 8, def.w - 10, 2);
          } else if (isNight) {
            // Ultra-slender nocturnal high cirrus wisps (no chunky night cumulus!)
            const rw = Math.round(def.w * 1.15) & ~1;
            const cx0 = hx - (rw >> 1);
            targetCtx.fillStyle = hex(C.cloud[3]);
            targetCtx.fillRect(cx0 + 10, hy, rw - 20, 2);
            targetCtx.fillStyle = hex(C.cloud[1]);
            targetCtx.fillRect(cx0 + 2, hy + 2, rw - 4, 2);
            targetCtx.fillStyle = hex(C.cloud[0]);
            targetCtx.fillRect(cx0 + 14, hy + 4, Math.max(8, rw - 28), 2);
          } else if (M.moodId === 'dusk') {
            // Quiet muted twilight altocumulus ribbons (restrained contrast against dark cobalt upper sky)
            const rw = Math.round(def.w * 1.15) & ~1;
            const cx0 = hx - (rw >> 1);
            targetCtx.fillStyle = hex(C.cloud[1]);
            targetCtx.fillRect(cx0 + 8, hy, rw - 16, 2);
            targetCtx.fillStyle = hex(C.cloud[2]);
            targetCtx.fillRect(cx0 + 2, hy + 2, rw - 4, 2);
            targetCtx.fillStyle = hex(C.cloud[3]);
            targetCtx.fillRect(cx0 + 10, hy + 4, Math.max(8, rw - 20), 2);
          } else {
            // Dawn: calm slender morning cirrus ribbons
            const rw = Math.round(def.w * 1.25) & ~1;
            const cx0 = hx - (rw >> 1);
            targetCtx.fillStyle = hex(C.cloud[6]);
            targetCtx.fillRect(cx0 + 10, hy, rw - 18, 2);
            targetCtx.fillStyle = hex(C.cloud[5]);
            targetCtx.fillRect(cx0 + 2, hy + 2, rw - 4, 2);
            targetCtx.fillStyle = hex(C.cloud[2]);
            targetCtx.fillRect(cx0 + 6, hy + 4, rw - 12, 2);
          }
        });
      }
    } else {
      targetCtx.fillStyle = mixRgbHex(topRgb, topRgb, 0);
      targetCtx.fillRect(0, 0, W, H);
    }

    // 1. SKY + subtle twinkling stars (night/twilight) + altitude-differentiated slow drifting clouds
    const [skyOx, skyOy] = drawLayer('sky');

    if (cel.stars && M.starTwinkles?.length) {
      for (const st of M.starTwinkles) {
        if (pulse(t, T, 2, st.phase, 0.28) > 0.1) {
          const sx = skyOx + st.x;
          const sy = skyOy + st.y;
          targetCtx.fillStyle = hex(st.bright ? litPalette[2] : C.cloud[6]);
          targetCtx.globalAlpha = isNight ? 0.90 : 0.55;
          targetCtx.fillRect(sx, sy, st.bright && isNight ? 2 : 1, st.bright && isNight ? 2 : 1);
        }
      }
      targetCtx.globalAlpha = 1;
    }

    if (cel.cloudPuffs !== false) {
      const skyTopY = baseOy > 30 ? Math.round(baseOy + 28) : 16;
      const skylineY = baseOy + (L.bg4 ? L.bg4.trimY : 349);
      const skyBotY = Math.max(skyTopY + 38, Math.min(H - 180, skylineY + 8));
      for (const lane of SKY_CLOUD_LANES) {
        const wy = Math.round(skyTopY + (skyBotY - skyTopY) * lane.yFrac);
        const isHigh = lane.alt === 'high';
        forEachTiledX(baseOx, W, t, lane.speed, lane.stride, lane.phase, 64, (wx) => {
          if (M.moodId === 'day') {
            const cw = lane.dayW;
            targetCtx.globalAlpha = 0.72 * lane.alphaScale;
            targetCtx.fillStyle = hex(C.cloud[6]);
            if (!isHigh) targetCtx.fillRect(wx + 4, wy - 2, cw - 8, 2);
            targetCtx.fillRect(wx + 2, wy, cw - 4, 2);
            targetCtx.fillStyle = hex(C.cloud[2]);
            targetCtx.fillRect(wx, wy + 2, cw, 2);
            targetCtx.fillStyle = hex(C.cloud[1]);
            targetCtx.fillRect(wx + 2, wy + 4, cw - 4, 2);
          } else if (isNight) {
            // Thin nocturnal drifting cirrus wisps (never puffy cumulus!)
            const cw = lane.wispW;
            targetCtx.globalAlpha = 0.34 * lane.alphaScale;
            targetCtx.fillStyle = hex(C.cloud[3]);
            targetCtx.fillRect(wx + 6, wy, Math.max(8, cw - 12), 2);
            targetCtx.fillStyle = hex(C.cloud[1]);
            targetCtx.fillRect(wx, wy + 2, cw, 2);
          } else if (M.moodId === 'dusk') {
            // Quiet muted evening cloud wisps (never louder than the foreground!)
            const cw = lane.wispW - 4;
            targetCtx.globalAlpha = 0.44 * lane.alphaScale;
            targetCtx.fillStyle = hex(C.cloud[2]);
            targetCtx.fillRect(wx + 4, wy, Math.max(8, cw - 8), 2);
            targetCtx.fillStyle = hex(C.cloud[3]);
            targetCtx.fillRect(wx, wy + 2, cw, 2);
            if (!isHigh) {
              targetCtx.fillStyle = hex(C.cloud[4]);
              targetCtx.fillRect(wx + 6, wy + 4, Math.max(8, cw - 12), 2);
            }
          } else {
            // Dawn: slender flat-bottomed morning cirrus streaks
            const cw = lane.wispW;
            targetCtx.globalAlpha = 0.64 * lane.alphaScale;
            targetCtx.fillStyle = hex(C.cloud[6]);
            targetCtx.fillRect(wx + 6, wy, Math.max(8, cw - 10), 2);
            targetCtx.fillStyle = hex(C.cloud[3]);
            targetCtx.fillRect(wx, wy + 2, cw, 2);
            if (!isHigh) {
              targetCtx.fillStyle = hex(C.cloud[2]);
              targetCtx.fillRect(wx + 4, wy + 4, Math.max(8, cw - 8), 2);
            }
          }
        });
      }
    }
    targetCtx.globalAlpha = 1;

    // 2. BG4 (farthest misty skyline + Tokyo Tower) + blinking aviation beacons
    const [bg4Ox, bg4Oy] = drawLayer('bg4');
    for (const bc of M.beacons || []) {
      if (bc.layer !== 'bg4') continue;
      if (pulse(t, T, bc.freq, bc.phase, 0.38) > 0.1) {
        const wx = bg4Ox + bc.x, wy = bg4Oy + bc.y;
        targetCtx.fillStyle = hex(C.signal[0]);
        targetCtx.globalAlpha = isNight ? 0.42 : 0.28;
        targetCtx.fillRect(wx - 2, wy - 1, 4, 2);
        targetCtx.globalAlpha = 0.95;
        targetCtx.fillRect(wx - 1, wy - 1, 2, 2);
      }
    }
    targetCtx.globalAlpha = 1;

    // 3. BG3 (far-mid skyscrapers) + beacons + sunlit glass glints (or warm distant window twinkles at night)
    const [bg3Ox, bg3Oy] = drawLayer('bg3');
    for (const bc of M.beacons || []) {
      if (bc.layer !== 'bg3') continue;
      if (pulse(t, T, bc.freq, bc.phase, 0.38) > 0.1) {
        const wx = bg3Ox + bc.x, wy = bg3Oy + bc.y;
        targetCtx.fillStyle = hex(C.signal[0]);
        targetCtx.globalAlpha = isNight ? 0.42 : 0.28;
        targetCtx.fillRect(wx - 2, wy - 1, 4, 2);
        targetCtx.globalAlpha = 0.95;
        targetCtx.fillRect(wx - 1, wy - 1, 2, 2);
      }
    }
    targetCtx.fillStyle = hex(act.nightTwinkle ? litPalette[0] : C.cloud[6]);
    targetCtx.globalAlpha = act.nightTwinkle ? 0.80 : 0.72;
    for (const g of M.glintsBg3 || []) {
      if (pulse(t, T, 2, g.phase, 0.22) > 0.1) {
        targetCtx.fillRect(bg3Ox + g.x, bg3Oy + g.y, 2, 2);
      }
    }
    targetCtx.globalAlpha = 1;

    // 3b. MID-SKY BIRD FLOCK (drawn in front of drifting clouds & distant hazy skyline)
    if (cel.birds !== false) {
      const flockY = Math.round(Math.max(22, Math.min(H - 220, baseOy + WORLD_H - 238)));
      const bodyCol = hex(M.moodId === 'dusk' ? C.steel[0] : C.steel[1]);
      const farWingCol = hex(M.moodId === 'dusk' ? C.steel[2] : C.steel[3]);
      forEachTiledX(baseOx, W, t, BIRD_SPEED, BIRD_STRIDE, BIRD_PHASE_PX, 64, (flockX) => {
        for (const bird of BIRD_FLOCK) {
          const { pose, arcDy } = sampleBirdFlight(bird, t);
          const sprite = BIRD_SPRITES[bird.size][pose];
          const driftX = Math.round(Math.sin(TAU * (t / 16 + bird.driftP)) * 2);
          const bx = flockX + bird.dx + driftX;
          const by = flockY + bird.dy + arcDy + sprite.bodyDy;
          const baseAlpha = bird.size === 'lg' ? 0.88 : 0.70;
          for (const [rx, ry, rw, rh, tone] of sprite.rects) {
            targetCtx.globalAlpha = tone === 0 ? baseAlpha : baseAlpha * 0.84;
            targetCtx.fillStyle = tone === 0 ? bodyCol : farWingCol;
            targetCtx.fillRect(bx + rx, by + ry, rw, rh);
          }
        }
      });
      targetCtx.globalAlpha = 1;
    }

    // 4. BG2 (mid-city skyline) + distant commuter shuttle gliding right-to-left (1/4 scale = 20 px/s)
    const [bg2Ox, bg2Oy] = drawLayer('bg2');
    const farY = bg2Oy + M.farBridgeY - 3;
    forEachTiledX(bg2Ox, W, t, FAR_TRAIN_SPEED, FAR_TRAIN_STRIDE, FAR_TRAIN_PHASE_PX, 48, (farX) => {
      if (act.distantTrainLit) {
        targetCtx.globalAlpha = 0.92;
        targetCtx.fillStyle = hex(C.train[1]);
        targetCtx.fillRect(farX, farY, 36, 3);
        targetCtx.fillStyle = hex(litPalette[0]);
        for (let wx = 2; wx < 34; wx += 4) {
          if (wx === 10 || wx === 22) continue;
          targetCtx.fillRect(farX + wx, farY + 1, 2, 1);
        }
        targetCtx.fillStyle = hex(C.signal[3]);
        targetCtx.fillRect(farX, farY + 1, 2, 1);
        targetCtx.fillStyle = hex(C.signal[0]);
        targetCtx.fillRect(farX + 34, farY + 1, 2, 1);
      } else {
        targetCtx.globalAlpha = 0.85;
        targetCtx.fillStyle = hex(C.train[4]);
        targetCtx.fillRect(farX, farY, 36, 3);
        targetCtx.globalAlpha = 0.78;
        targetCtx.fillStyle = hex(C.stripe[2]);
        targetCtx.fillRect(farX, farY + 2, 36, 1);
        targetCtx.globalAlpha = 0.70;
        targetCtx.fillStyle = hex(C.steel[2]);
        targetCtx.fillRect(farX + 11, farY, 1, 3);
        targetCtx.fillRect(farX + 23, farY, 1, 3);
      }
    });
    targetCtx.globalAlpha = 1;

    // 4b. TREES (dedicated grounded park & avenue tree layer between bg2 and bg1) + clean zero-ghost canopy wind sway
    const treesLayer = L.trees;
    if (treesLayer) {
      const boxes = M.treeBoxes || [];
      if (boxes.length) {
        let minCutSy = treesLayer.h;
        for (const tb of boxes) {
          const cutSy = Math.max(0, Math.min(treesLayer.h, (tb.y - treesLayer.trimY) + Math.round(tb.h * 0.48)));
          if (cutSy < minCutSy) minCutSy = cutSy;
        }
        if (minCutSy < treesLayer.h) {
          targetCtx.drawImage(
            treesLayer.img,
            0, minCutSy, treesLayer.w, treesLayer.h - minCutSy,
            baseOx + treesLayer.trimX, baseOy + treesLayer.trimY + minCutSy, treesLayer.w, treesLayer.h - minCutSy,
          );
        }
        for (const tb of boxes) {
          const sx = Math.max(0, tb.x - treesLayer.trimX);
          const sw = Math.min(treesLayer.w - sx, tb.w);
          const syTop = Math.max(0, tb.y - treesLayer.trimY);
          const sh = Math.max(0, minCutSy - syTop);
          if (sw <= 0 || sh <= 0) continue;
          const push = Math.round(loopWind(tb.x, t, T, 1.1));
          const midH = Math.max(2, Math.round(sh * 0.5));
          const pushMid = Math.round(push * 0.5);
          targetCtx.drawImage(
            treesLayer.img,
            sx, syTop, sw, midH,
            baseOx + treesLayer.trimX + sx + push, baseOy + treesLayer.trimY + syTop, sw, midH,
          );
          if (sh > midH) {
            targetCtx.drawImage(
              treesLayer.img,
              sx, syTop + midH, sw, sh - midH,
              baseOx + treesLayer.trimX + sx + pushMid, baseOy + treesLayer.trimY + syTop + midH, sw, sh - midH,
            );
          }
        }
      } else {
        drawLayer('trees');
      }
    }

    // 5. BG1 (near mixed-use neighborhood blocks framing pocket parks + rising rooftop steam)
    const [bg1Ox, bg1Oy] = drawLayer('bg1');
    const vents = M.steamVentsBg1 || [];
    if (vents.length) {
      const steamMaxAlpha = act.steamAlpha ?? 0.50;
      targetCtx.fillStyle = hex(isNight ? C.cloud[4] : C.cloud[5]);
      for (let i = 0; i < STEAM_COUNT; i++) {
        const v = i % vents.length;
        const vent = vents[v];
        const val = (t / STEAM_LIFE) + steamPhases[i];
        const age = val - Math.floor(val);
        const r2 = hash2(i, Math.floor(val) * 2 + 2, 62);
        const driftX = Math.round(age * 8 + Math.sin((age + r2) * TAU) * 1.4);
        const riseY = Math.round(age * 14);
        const a = Math.max(0, (1 - age) * steamMaxAlpha);
        if (a > 0.06) {
          targetCtx.globalAlpha = a;
          const sz = age > 0.45 ? 3 : 2;
          targetCtx.fillRect(bg1Ox + vent.x + driftX, bg1Oy + vent.y - riseY, sz, sz);
        }
      }
      targetCtx.globalAlpha = 1;
    }

    // 6. PLAY PLANE: viaduct back -> gliding 5-car commuter train -> headlight beam -> viaduct front -> catenary wires
    const [playOx, playOy] = drawLayer('viaduct_back');

    const trainLayer = L.train;
    let foreTrainWorldX = -9999;
    if (trainLayer) {
      const span = FORE_TRAIN_SPEED * FORE_TRAIN_PERIOD;
      const offset = posMod(FORE_TRAIN_PHASE_PX + FORE_TRAIN_SPEED * t, span);
      const trainWorldX = Math.round(-trainLayer.w - 42 + offset);
      foreTrainWorldX = trainWorldX;
      targetCtx.drawImage(trainLayer.img, playOx + trainWorldX, playOy + trainLayer.trimY);

      // Stepped pixel headlight beam along the rail ahead of the train at dawn / dusk / night
      const glow = act.trainHeadlightGlow ?? 0;
      if (glow > 0) {
        const noseX = playOx + trainWorldX + trainLayer.w;
        const beamY = playOy + M.railY - 5;
        targetCtx.fillStyle = hex(C.signal[3]);
        targetCtx.globalAlpha = 0.14 * glow;
        targetCtx.fillRect(noseX, beamY - 2, 34, 7);
        targetCtx.globalAlpha = 0.24 * glow;
        targetCtx.fillRect(noseX, beamY - 1, 20, 5);
        targetCtx.globalAlpha = 0.42 * glow;
        targetCtx.fillRect(noseX, beamY, 8, 3);
        targetCtx.globalAlpha = 1;
      }
    }

    // Foreground catenary masts, signal pole, and viaduct lip (in front of the train!)
    drawLayer('viaduct_front');

    // Overhead contact wire + gently wind-swayed sagging messenger cable
    const contactY = playOy + M.railY - 25;
    const topWireY = playOy + M.railY - 38;
    const wireCol1 = hex(C.steel[1]);
    const wireCol2 = hex(C.steel[2]);
    targetCtx.fillStyle = wireCol1;
    targetCtx.fillRect(playOx, contactY, WORLD_W, 1);
    const masts = M.mastXs || [];
    for (let i = 0; i < masts.length - 1; i++) {
      const x0 = playOx + masts[i] - 8;
      const x1 = playOx + masts[i + 1] - 8;
      const sway = Math.round(loopWind(masts[i], t, T, 1.0));
      const steps = 8;
      let px = x0, py = topWireY;
      for (let s = 1; s <= steps; s++) {
        const f = s / steps;
        const nx = Math.round(x0 + (x1 - x0) * f);
        const sag = Math.round(Math.sin(f * Math.PI) * (7 + sway * 0.5));
        const ny = topWireY + sag;
        drawPixelLine(targetCtx, px, py, nx, ny, wireCol2);
        if (s % 2 === 0 && s < steps) {
          targetCtx.fillStyle = wireCol1;
          targetCtx.fillRect(nx, ny, 1, Math.max(1, contactY - ny));
        }
        px = nx;
        py = ny;
      }
    }

    // Trackside railway signal glowing aspect (switches to amber caution while train occupies block ahead)
    if (M.signalPos) {
      const sigX = M.signalPos[0];
      const trainW = trainLayer ? trainLayer.w : 238;
      const blockOccupied = foreTrainWorldX + trainW >= sigX && foreTrainWorldX < sigX + 320;
      const sigAmber = blockOccupied;
      const sigCol = hex(sigAmber ? C.signal[1] : C.signal[2]);
      const sx = playOx + sigX;
      const sy = playOy + M.signalPos[1] + (sigAmber ? 0 : 3);
      if (isNight || M.moodId === 'dusk') {
        targetCtx.fillStyle = sigCol;
        targetCtx.globalAlpha = 0.28;
        targetCtx.fillRect(sx - 1, sy - 1, 4, 4);
        targetCtx.globalAlpha = 1;
      }
      targetCtx.fillStyle = sigCol;
      targetCtx.fillRect(sx, sy, 2, 2);
    }

    // 7. FOREGROUND PLANE: dark steel overpass safety balustrade
    drawLayer('fore');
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
        renderPack(ctx, currentPack, t);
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
            renderPack(a.ctx, transition.fromPack, t);
          }
          renderPack(b.ctx, currentPack, t);

          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = 1;
          ctx.drawImage(a.buf, 0, 0);
          ctx.globalAlpha = eased;
          ctx.drawImage(b.buf, 0, 0);
          ctx.globalAlpha = 1;
        } else {
          renderPack(ctx, currentPack, t);
        }
      }
    } else {
      renderPack(ctx, currentPack, t);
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

  // Instant 0 ms viewport resize listener
  const onResize = () => {
    resize();
    const t = pausedTime !== null ? pausedTime : (performance.now() - startMs) / 1000;
    drawFrame(t);
  };
  window.addEventListener('resize', onResize);

  return {
    start() {
      startMs = performance.now();
      drawFrame(0);
      rafId = requestAnimationFrame(tick);
    },
    stop() {
      cancelAnimationFrame(rafId);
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
        // If interrupting an active transition, snapshot the blended canvas so there is zero visual pop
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
      window.removeEventListener('resize', onResize);
    },
  };
}
