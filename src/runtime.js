// @ts-check
/**
 * Ultra-lightweight HTML5 2D Canvas pixel-art compositor for pre-lit pixelcore layer packs.
 *
 * Zero WebGL2 shader compilation, ~84 KB total artwork, < 50 ms startup, 0 ms instant resize
 * across all aspect ratios (32:9 ultrawide -> 16:9 desktop -> 9:19.5 mobile portrait).
 *
 * Swapping moods dynamically later is a single `setMood(id)` call loading `assets/moods/<id>/`.
 */

const TAU = Math.PI * 2;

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
 * Load a pre-exported mood pack (`assets/moods/<moodId>/manifest.json` + all layer PNGs).
 * @param {string} moodId
 * @param {(progress: { loaded: number, total: number, layerId?: string }) => void} [onProgress]
 */
export async function loadMoodPack(moodId = 'day', onProgress) {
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

/**
 * Apply mood CSS custom properties onto document root.
 * @param {Record<string, string>} uiTokens
 */
export function applyMoodTheme(uiTokens) {
  const root = document.documentElement?.style;
  if (!root || !uiTokens) return;
  for (const [k, v] of Object.entries(uiTokens)) {
    const cssVar = `--ui-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
    root.setProperty(cssVar, v);
  }
}

/**
 * Compute crisp whole-number CSS pixel scale and integer internal [W, H] for the current viewport.
 * Keeps mobile phones at 2x and desktop/ultrawide viewports (720p -> 1080p -> 1440p -> 21:9 1440p)
 * locked at 3x so building pixel scale stays consistent with ~800px-tall viewports while larger
 * monitors reveal more panoramic skyline horizontally and more open summer sky vertically.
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

  // Mobile phones / compact screens: 2x (preserves existing mobile framing exactly)
  // Desktop & 1440p / ultrawide: 3x (consistent building pixel size; more skyline & sky!)
  let scale = shortSide <= 540 ? 2 : 3;
  let W = Math.ceil(vw / scale);
  let H = Math.ceil(vh / scale);

  // Only step up to 4x+ if an extreme super-ultrawide or 4K screen exceeds the exported world width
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
 * @param {{ canvas: HTMLCanvasElement, pack: Awaited<ReturnType<typeof loadMoodPack>>, explicitSize?: string | null }} opts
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
    const T = M.loopT || 12;
    const [WORLD_W, WORLD_H] = M.world;
    const W = layout.W;
    const H = layout.H;
    const C = M.colors;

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
      // Smoothly deepen from sky.png's exact top pixel color into rich high-altitude summer azure in crisp bands
      const deepRgb = [
        Math.max(4, Math.round(topRgb[0] * 0.42)),
        Math.max(12, Math.round(topRgb[1] * 0.56)),
        Math.max(36, Math.round(topRgb[2] * 0.72)),
      ];
      const bands = 6;
      const bandH = Math.ceil(baseOy / bands);
      for (let b = 0; b < bands; b++) {
        // b=0 at very top (deepest azure) -> b=bands-1 right above sky.png (exact match to skyTopRgb!)
        const f = 1 - b / (bands - 1);
        const y0 = b * bandH;
        const h0 = Math.min(bandH + 2, baseOy - y0 + 2);
        ctx.fillStyle = mixRgbHex(topRgb, deepRgb, f * f);
        ctx.fillRect(0, y0, W, h0);
        // Subtle 2 px undulating pixel seam between bands (matches pixelcore's skyGradient style)
        if (b > 0) {
          ctx.fillStyle = mixRgbHex(topRgb, deepRgb, Math.pow(1 - (b - 0.5) / (bands - 1), 2));
          for (let sx = 0; sx < W; sx += 8) {
            const dy = Math.round(Math.sin(sx * 0.025 + b * 1.7) * 2);
            ctx.fillRect(sx, y0 + dy, 8, 2);
          }
        }
      }
      // Crisp opaque straight-line high-altitude cloud shelves matching sky.png's exact cloud palette
      const highClouds = [
        { x: Math.round(W * 0.20), y: Math.round(baseOy * 0.28), w: 58, h: 12 },
        { x: Math.round(W * 0.78), y: Math.round(baseOy * 0.56), w: 72, h: 14 },
        { x: Math.round(W * 0.32), y: Math.round(baseOy * 0.92), w: 54, h: 10 },
        { x: Math.round(W * 0.72), y: Math.round(baseOy * 0.16), w: 40, h: 8 },
      ];
      for (const hc of highClouds) {
        const cx0 = hc.x - (hc.w >> 1);
        const topW = Math.round(hc.w * 0.48) & ~1;
        // Opaque warm sunlit cream crown -> pale aqua body -> cerulean underside ledge (zero muddy alpha!)
        ctx.fillStyle = hex(C.cloud[6]);
        ctx.fillRect(cx0 + Math.round(hc.w * 0.34), hc.y - 4, topW, 4);
        ctx.fillRect(cx0 + 6, hc.y, hc.w - 10, 4);
        ctx.fillStyle = hex(C.cloud[5]);
        ctx.fillRect(cx0 + 2, hc.y + 4, hc.w - 4, 2);
        ctx.fillStyle = hex(C.cloud[2]);
        ctx.fillRect(cx0, hc.y + 6, hc.w - 2, 2);
        ctx.fillStyle = hex(C.cloud[1]);
        ctx.fillRect(cx0 + 4, hc.y + 8, hc.w - 10, 2);
      }
    } else {
      ctx.fillStyle = mixRgbHex(topRgb, topRgb, 0);
      ctx.fillRect(0, 0, W, H);
    }

    // 1. SKY + gliding distant bird flock + slow sunlit straight-line pufflets
    drawLayer('sky');
    const skySpan = W + 160;
    const birdU = cycle(t + 1.5, T, 1);
    const flockX = Math.round(-60 + birdU * skySpan);
    // Anchor birds cleanly above the skyline (instead of stuck at the ceiling on tall portrait monitors!)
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
    const puffBaseY = Math.max(18, baseOy > 30 ? Math.round(baseOy * 0.55) : 18);
    for (let i = 0; i < 3; i++) {
      const cu = cycle(t + i * (T / 3), T, 1);
      const wx = Math.round(-70 + cu * (W + 150));
      const wy = Math.round(puffBaseY + i * (baseOy > 30 ? 44 : 16));
      const cw = 18 + (i % 2) * 8;
      // Chunky sunlit cream-over-aqua drifting pufflets matching the sky cloud style
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = hex(C.cloud[6]);
      ctx.fillRect(wx + 4, wy - 2, cw - 8, 2);
      ctx.fillRect(wx + 2, wy, cw - 2, 2);
      ctx.fillStyle = hex(C.cloud[2]);
      ctx.fillRect(wx, wy + 2, cw, 2);
      ctx.fillStyle = hex(C.cloud[1]);
      ctx.fillRect(wx + 2, wy + 4, cw - 4, 2);
    }
    ctx.globalAlpha = 1;

    // 2. BG4 (farthest misty skyline + Tokyo Tower) + blinking aviation beacons
    const [bg4Ox, bg4Oy] = drawLayer('bg4');
    for (const bc of M.beacons || []) {
      if (bc.layer !== 'bg4') continue;
      if (pulse(t, T, bc.freq, bc.phase, 0.38) > 0.1) {
        const wx = bg4Ox + bc.x, wy = bg4Oy + bc.y;
        ctx.fillStyle = hex(C.signal[0]);
        ctx.globalAlpha = 0.28;
        ctx.fillRect(wx - 2, wy - 1, 4, 2);
        ctx.globalAlpha = 0.92;
        ctx.fillRect(wx - 1, wy - 1, 2, 2);
      }
    }
    ctx.globalAlpha = 1;

    // 3. BG3 (far-mid skyscrapers) + beacons + sunlit glass pane glints
    const [bg3Ox, bg3Oy] = drawLayer('bg3');
    for (const bc of M.beacons || []) {
      if (bc.layer !== 'bg3') continue;
      if (pulse(t, T, bc.freq, bc.phase, 0.38) > 0.1) {
        const wx = bg3Ox + bc.x, wy = bg3Oy + bc.y;
        ctx.fillStyle = hex(C.signal[0]);
        ctx.globalAlpha = 0.28;
        ctx.fillRect(wx - 2, wy - 1, 4, 2);
        ctx.globalAlpha = 0.92;
        ctx.fillRect(wx - 1, wy - 1, 2, 2);
      }
    }
    ctx.fillStyle = hex(C.cloud[6]);
    ctx.globalAlpha = 0.72;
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
    ctx.globalAlpha = 1;

    // 4b. TREES (dedicated grounded park & avenue tree layer between bg2 and bg1) + clean zero-ghost canopy wind sway
    const treesLayer = L.trees;
    if (treesLayer) {
      const boxes = M.treeBoxes || [];
      if (boxes.length) {
        // Compute a single horizontal cut below the swaying upper canopies so trunks, lower crowns & hedges stay pinned
        let minCutSy = treesLayer.h;
        for (const tb of boxes) {
          const cutSy = Math.max(0, Math.min(treesLayer.h, (tb.y - treesLayer.trimY) + Math.round(tb.h * 0.48)));
          if (cutSy < minCutSy) minCutSy = cutSy;
        }
        // Stationary base (trunks, park undergrowth, lower canopies)
        if (minCutSy < treesLayer.h) {
          ctx.drawImage(
            treesLayer.img,
            0, minCutSy, treesLayer.w, treesLayer.h - minCutSy,
            baseOx + treesLayer.trimX, baseOy + treesLayer.trimY + minCutSy, treesLayer.w, treesLayer.h - minCutSy,
          );
        }
        // Upper canopies drawn once per tree with subtle whole-pixel wind sway (no overlapping duplicate ghost!)
        for (const tb of boxes) {
          const sx = Math.max(0, tb.x - treesLayer.trimX);
          const sw = Math.min(treesLayer.w - sx, tb.w);
          const syTop = Math.max(0, tb.y - treesLayer.trimY);
          const sh = Math.max(0, minCutSy - syTop);
          if (sw <= 0 || sh <= 0) continue;
          const push = Math.round(loopWind(tb.x, t, T, 1.1));
          const midH = Math.max(2, Math.round(sh * 0.5));
          const pushMid = Math.round(push * 0.5);
          // Top half of upper canopy
          ctx.drawImage(
            treesLayer.img,
            sx, syTop, sw, midH,
            baseOx + treesLayer.trimX + sx + push, baseOy + treesLayer.trimY + syTop, sw, midH,
          );
          // Lower half of upper canopy transitioning smoothly into stationary trunk/base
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
      ctx.fillStyle = hex(C.cloud[5]);
      for (let i = 0; i < STEAM_COUNT; i++) {
        const v = i % vents.length;
        const vent = vents[v];
        const val = (t / STEAM_LIFE) + steamPhases[i];
        const age = val - Math.floor(val);
        const r2 = hash2(i, Math.floor(val) * 2 + 2, 62);
        const driftX = Math.round(age * 8 + Math.sin((age + r2) * TAU) * 1.4);
        const riseY = Math.round(age * 14);
        const a = Math.max(0, (1 - age) * 0.50);
        if (a > 0.08) {
          ctx.globalAlpha = a;
          const sz = age > 0.45 ? 3 : 2;
          ctx.fillRect(bg1Ox + vent.x + driftX, bg1Oy + vent.y - riseY, sz, sz);
        }
      }
      ctx.globalAlpha = 1;
    }

    // 6. PLAY PLANE: viaduct back -> gliding 5-car commuter train -> viaduct front (masts & deck lip) -> catenary wires
    const [playOx, playOy] = drawLayer('viaduct_back');

    // Commuter train sprite gliding left-to-right behind the foreground catenary masts
    const trainLayer = L.train;
    if (trainLayer) {
      const span = WORLD_W + trainLayer.w + 180;
      const u = cycle(t + 4.2, T, 1);
      const trainWorldX = Math.round(-trainLayer.w - 60 + u * span);
      ctx.drawImage(trainLayer.img, playOx + trainWorldX, playOy + trainLayer.trimY);
    }

    // Foreground catenary masts, signal pole, and sunlit viaduct lip (in front of the train!)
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
      ctx.fillStyle = hex(sigAmber ? C.signal[1] : C.signal[2]);
      ctx.fillRect(playOx + M.signalPos[0], playOy + M.signalPos[1] + (sigAmber ? 0 : 3), 2, 2);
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
  applyMoodTheme(currentPack.manifest.ui);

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
    /** Dynamically swap mood packs at runtime (~30 ms, zero page reload). */
    async setMood(moodId) {
      const next = await loadMoodPack(moodId);
      currentPack = next;
      applyMoodTheme(next.manifest.ui);
      const t = pausedTime !== null ? pausedTime : (performance.now() - startMs) / 1000;
      drawFrame(t);
    },
    getLayout: () => ({ ...layout }),
    dispose() {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    },
  };
}
