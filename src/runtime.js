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
    }
    canvas.style.width = `${layout.W * layout.scale}px`;
    canvas.style.height = `${layout.H * layout.scale}px`;
    document.documentElement?.style?.setProperty?.('--px', `${layout.scale}px`);
    ctx.imageSmoothingEnabled = false;
  }

  /** Draw a 1 px pixel-art Bresenham line in integer coords (no anti-aliasing). */
  function drawPixelLine(x0, y0, x1, y1, color) {
    ctx.fillStyle = color;
    let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    let dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0, y = y0;
    while (true) {
      ctx.fillRect(x, y, 1, 1);
      if (x === x1 && y === y1) break;
      const e2 = err * 2;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }

  /**
   * Draw one frame at elapsed loop time `t` seconds.
   * @param {number} t
   */
  function drawFrame(t) {
    const { manifest: M, layers: L } = currentPack;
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
      ctx.drawImage(layer.img, baseOx + layer.trimX, baseOy + layer.trimY);
      return [baseOx, baseOy];
    };

    // 0. Seamless banded high-altitude sky above WORLD_H (for tall desktop portrait displays like 1440x2560!)
    ctx.imageSmoothingEnabled = false;
    const topRgb = currentPack.skyTopRgb || [18, 98, 158];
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
        ctx.fillStyle = mixRgbHex(topRgb, deepRgb, f * f);
        ctx.fillRect(0, y0, W, h0);
        if (b > 0) {
          ctx.fillStyle = mixRgbHex(topRgb, deepRgb, Math.pow(1 - (b - 0.5) / (bands - 1), 2));
          for (let sx = 0; sx < W; sx += 8) {
            const dy = Math.round(Math.sin(sx * 0.025 + b * 1.7) * 2);
            ctx.fillRect(sx, y0 + dy, 8, 2);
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
          ctx.fillStyle = hex(tw ? litPalette[2] : C.cloud[5]);
          ctx.globalAlpha = isNight ? (tw ? 0.92 : 0.65) : 0.45;
          ctx.fillRect(sx, sy, tw && isNight && i % 5 === 0 ? 2 : 1, 1);
        }
        ctx.globalAlpha = 1;
      }

      // Crisp opaque straight-line high-altitude cloud shelves matching sky.png's mood cloud palette
      const highClouds = [
        { x: Math.round(W * 0.20), y: Math.round(baseOy * 0.28), w: 58, h: 12 },
        { x: Math.round(W * 0.78), y: Math.round(baseOy * 0.56), w: 72, h: 14 },
        { x: Math.round(W * 0.32), y: Math.round(baseOy * 0.92), w: 54, h: 10 },
        { x: Math.round(W * 0.72), y: Math.round(baseOy * 0.16), w: 40, h: 8 },
      ];
      const hcTop = hex(isNight ? C.cloud[4] : C.cloud[6]);
      const hcMid = hex(isNight ? C.cloud[3] : C.cloud[5]);
      const hcSh1 = hex(isNight ? C.cloud[1] : C.cloud[2]);
      const hcSh2 = hex(isNight ? C.cloud[0] : C.cloud[1]);
      for (const hc of highClouds) {
        const cx0 = hc.x - (hc.w >> 1);
        const topW = Math.round(hc.w * 0.48) & ~1;
        ctx.fillStyle = hcTop;
        ctx.fillRect(cx0 + Math.round(hc.w * 0.34), hc.y - 4, topW, 4);
        ctx.fillRect(cx0 + 6, hc.y, hc.w - 10, 4);
        ctx.fillStyle = hcMid;
        ctx.fillRect(cx0 + 2, hc.y + 4, hc.w - 4, 2);
        ctx.fillStyle = hcSh1;
        ctx.fillRect(cx0, hc.y + 6, hc.w - 2, 2);
        ctx.fillStyle = hcSh2;
        ctx.fillRect(cx0 + 4, hc.y + 8, hc.w - 10, 2);
      }
    } else {
      ctx.fillStyle = mixRgbHex(topRgb, topRgb, 0);
      ctx.fillRect(0, 0, W, H);
    }

    // 1. SKY + subtle twinkling stars (night/twilight) + gliding bird flock (day/dawn/dusk) + slow pufflets
    const [skyOx, skyOy] = drawLayer('sky');

    if (cel.stars && M.starTwinkles?.length) {
      for (const st of M.starTwinkles) {
        if (pulse(t, T, 2, st.phase, 0.28) > 0.1) {
          const sx = skyOx + st.x;
          const sy = skyOy + st.y;
          ctx.fillStyle = hex(st.bright ? litPalette[2] : C.cloud[6]);
          ctx.globalAlpha = isNight ? 0.90 : 0.55;
          ctx.fillRect(sx, sy, st.bright && isNight ? 2 : 1, st.bright && isNight ? 2 : 1);
        }
      }
      ctx.globalAlpha = 1;
    }

    if (cel.birds !== false) {
      const skySpan = W + 160;
      const birdU = cycle(t + 1.5, T, 1);
      const flockX = Math.round(-60 + birdU * skySpan);
      const flockY = Math.round(Math.max(20, Math.min(H - 220, baseOy + WORLD_H - 240)));
      const wingUp = Math.floor(cycle(t, T, 24) * 2) === 0;
      const birdOffsets = [[0, 0], [-9, 3], [-17, -3], [-24, 5], [-31, 1]];
      for (let i = 0; i < birdOffsets.length; i++) {
        const [bx, by] = birdOffsets[i];
        const bob = ((i + (wingUp ? 1 : 0)) % 2 === 0) ? 0 : 1;
        const wx = flockX + bx, wy = flockY + by + bob;
        ctx.globalAlpha = 0.80;
        ctx.fillStyle = hex(C.steel[2]);
        ctx.fillRect(wx, wy, 2, 2);
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = hex(C.steel[3]);
        ctx.fillRect(wx - 2, wy - (wingUp ? 1 : 0), 2, 1);
        ctx.fillRect(wx + 2, wy - (wingUp ? 1 : 0), 2, 1);
      }
    }

    if (cel.cloudPuffs !== false) {
      const puffBaseY = Math.max(18, baseOy > 30 ? Math.round(baseOy * 0.55) : 18);
      for (let i = 0; i < 3; i++) {
        const cu = cycle(t + i * (T / 3), T, 1);
        const wx = Math.round(-70 + cu * (W + 150));
        const wy = Math.round(puffBaseY + i * (baseOy > 30 ? 44 : 16));
        const cw = 18 + (i % 2) * 8;
        ctx.globalAlpha = isNight ? 0.42 : 0.72;
        ctx.fillStyle = hex(isNight ? C.cloud[4] : C.cloud[6]);
        ctx.fillRect(wx + 4, wy - 2, cw - 8, 2);
        ctx.fillRect(wx + 2, wy, cw - 2, 2);
        ctx.fillStyle = hex(isNight ? C.cloud[1] : C.cloud[2]);
        ctx.fillRect(wx, wy + 2, cw, 2);
        ctx.fillStyle = hex(isNight ? C.cloud[0] : C.cloud[1]);
        ctx.fillRect(wx + 2, wy + 4, cw - 4, 2);
      }
    }
    ctx.globalAlpha = 1;

    // 2. BG4 (farthest misty skyline + Tokyo Tower) + blinking aviation beacons
    const [bg4Ox, bg4Oy] = drawLayer('bg4');
    for (const bc of M.beacons || []) {
      if (bc.layer !== 'bg4') continue;
      if (pulse(t, T, bc.freq, bc.phase, 0.38) > 0.1) {
        const wx = bg4Ox + bc.x, wy = bg4Oy + bc.y;
        ctx.fillStyle = hex(C.signal[0]);
        ctx.globalAlpha = isNight ? 0.42 : 0.28;
        ctx.fillRect(wx - 2, wy - 1, 4, 2);
        ctx.globalAlpha = 0.95;
        ctx.fillRect(wx - 1, wy - 1, 2, 2);
      }
    }
    ctx.globalAlpha = 1;

    // 3. BG3 (far-mid skyscrapers) + beacons + sunlit glass glints (or warm distant window twinkles at night)
    const [bg3Ox, bg3Oy] = drawLayer('bg3');
    for (const bc of M.beacons || []) {
      if (bc.layer !== 'bg3') continue;
      if (pulse(t, T, bc.freq, bc.phase, 0.38) > 0.1) {
        const wx = bg3Ox + bc.x, wy = bg3Oy + bc.y;
        ctx.fillStyle = hex(C.signal[0]);
        ctx.globalAlpha = isNight ? 0.42 : 0.28;
        ctx.fillRect(wx - 2, wy - 1, 4, 2);
        ctx.globalAlpha = 0.95;
        ctx.fillRect(wx - 1, wy - 1, 2, 2);
      }
    }
    ctx.fillStyle = hex(act.nightTwinkle ? litPalette[0] : C.cloud[6]);
    ctx.globalAlpha = act.nightTwinkle ? 0.80 : 0.72;
    for (const g of M.glintsBg3 || []) {
      if (pulse(t, T, 2, g.phase, 0.22) > 0.1) {
        ctx.fillRect(bg3Ox + g.x, bg3Oy + g.y, 2, 2);
      }
    }
    ctx.globalAlpha = 1;

    // 4. BG2 (mid-city skyline) + distant commuter shuttle gliding right-to-left
    const [bg2Ox, bg2Oy] = drawLayer('bg2');
    const farSpan = WORLD_W + 160;
    const farU = cycle(t + 2.0, T, 1);
    const farX = Math.round(bg2Ox + WORLD_W + 60 - farU * farSpan);
    const farY = bg2Oy + M.farBridgeY - 3;
    if (act.distantTrainLit) {
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = hex(C.train[1]);
      ctx.fillRect(farX, farY, 36, 3);
      ctx.fillStyle = hex(litPalette[0]);
      for (let wx = 2; wx < 34; wx += 4) {
        if (wx === 10 || wx === 22) continue;
        ctx.fillRect(farX + wx, farY + 1, 2, 1);
      }
      ctx.fillStyle = hex(C.signal[3]);
      ctx.fillRect(farX, farY + 1, 2, 1);
      ctx.fillStyle = hex(C.signal[0]);
      ctx.fillRect(farX + 34, farY + 1, 2, 1);
    } else {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = hex(C.train[4]);
      ctx.fillRect(farX, farY, 36, 3);
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = hex(C.stripe[2]);
      ctx.fillRect(farX, farY + 2, 36, 1);
      ctx.globalAlpha = 0.70;
      ctx.fillStyle = hex(C.steel[2]);
      ctx.fillRect(farX + 11, farY, 1, 3);
      ctx.fillRect(farX + 23, farY, 1, 3);
    }
    ctx.globalAlpha = 1;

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
          ctx.drawImage(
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
          ctx.drawImage(
            treesLayer.img,
            sx, syTop, sw, midH,
            baseOx + treesLayer.trimX + sx + push, baseOy + treesLayer.trimY + syTop, sw, midH,
          );
          if (sh > midH) {
            ctx.drawImage(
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
      ctx.fillStyle = hex(isNight ? C.cloud[4] : C.cloud[5]);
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
          ctx.globalAlpha = a;
          const sz = age > 0.45 ? 3 : 2;
          ctx.fillRect(bg1Ox + vent.x + driftX, bg1Oy + vent.y - riseY, sz, sz);
        }
      }
      ctx.globalAlpha = 1;
    }

    // 6. PLAY PLANE: viaduct back -> gliding 5-car commuter train -> headlight beam -> viaduct front -> catenary wires
    const [playOx, playOy] = drawLayer('viaduct_back');

    const trainLayer = L.train;
    if (trainLayer) {
      const span = WORLD_W + trainLayer.w + 180;
      const u = cycle(t + 4.2, T, 1);
      const trainWorldX = Math.round(-trainLayer.w - 60 + u * span);
      ctx.drawImage(trainLayer.img, playOx + trainWorldX, playOy + trainLayer.trimY);

      // Stepped pixel headlight beam along the rail ahead of the train at dawn / dusk / night
      const glow = act.trainHeadlightGlow ?? 0;
      if (glow > 0) {
        const noseX = playOx + trainWorldX + trainLayer.w;
        const beamY = playOy + M.railY - 5;
        ctx.fillStyle = hex(C.signal[3]);
        ctx.globalAlpha = 0.14 * glow;
        ctx.fillRect(noseX, beamY - 2, 34, 7);
        ctx.globalAlpha = 0.24 * glow;
        ctx.fillRect(noseX, beamY - 1, 20, 5);
        ctx.globalAlpha = 0.42 * glow;
        ctx.fillRect(noseX, beamY, 8, 3);
        ctx.globalAlpha = 1;
      }
    }

    // Foreground catenary masts, signal pole, and viaduct lip (in front of the train!)
    drawLayer('viaduct_front');

    // Overhead contact wire + gently wind-swayed sagging messenger cable
    const contactY = playOy + M.railY - 25;
    const topWireY = playOy + M.railY - 38;
    const wireCol1 = hex(C.steel[1]);
    const wireCol2 = hex(C.steel[2]);
    ctx.fillStyle = wireCol1;
    ctx.fillRect(playOx, contactY, WORLD_W, 1);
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
        drawPixelLine(px, py, nx, ny, wireCol2);
        if (s % 2 === 0 && s < steps) {
          ctx.fillStyle = wireCol1;
          ctx.fillRect(nx, ny, 1, Math.max(1, contactY - ny));
        }
        px = nx;
        py = ny;
      }
    }

    // Trackside railway signal glowing aspect
    if (M.signalPos) {
      const sigAmber = pulse(t + 1.0, T, 1, 0.78, 0.20) > 0.2;
      const sigCol = hex(sigAmber ? C.signal[1] : C.signal[2]);
      const sx = playOx + M.signalPos[0];
      const sy = playOy + M.signalPos[1] + (sigAmber ? 0 : 3);
      if (isNight || M.moodId === 'dusk') {
        ctx.fillStyle = sigCol;
        ctx.globalAlpha = 0.28;
        ctx.fillRect(sx - 1, sy - 1, 4, 4);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = sigCol;
      ctx.fillRect(sx, sy, 2, 2);
    }

    // 7. FOREGROUND PLANE: dark steel overpass safety balustrade
    drawLayer('fore');

    if (!readyFired) {
      readyFired = true;
      window.dispatchEvent(new CustomEvent('aozora:ready'));
    }
  }

  function tick(now) {
    const t = pausedTime !== null ? pausedTime : Math.max(0, (now - startMs) / 1000);
    drawFrame(t);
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
      if (t !== null) drawFrame(t);
    },
    /**
     * Lazily load and switch to another mood pack at runtime (cached after first load).
     * Guarded against out-of-order resolution during rapid switching.
     * @param {string} moodId
     * @param {(progress: { loaded: number, total: number, layerId?: string }) => void} [onProgress]
     */
    async setMood(moodId, onProgress) {
      const seq = ++moodSeq;
      const fromCache = isMoodLoaded(moodId);
      const next = await loadMoodPack(moodId, onProgress);
      if (seq !== moodSeq) {
        return { moodId: next.manifest.moodId, applied: false, fromCache };
      }
      currentPack = next;
      applyMoodTheme(next.manifest.ui, next.manifest.skyZenith);
      resize();
      const t = pausedTime !== null ? pausedTime : (performance.now() - startMs) / 1000;
      drawFrame(t);
      window.dispatchEvent(new CustomEvent('aozora:moodchange', { detail: { moodId: next.manifest.moodId } }));
      return { moodId: next.manifest.moodId, applied: true, fromCache };
    },
    getMoodId: () => currentPack.manifest.moodId,
    isMoodLoaded,
    getLayout: () => ({ ...layout }),
    dispose() {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    },
  };
}
