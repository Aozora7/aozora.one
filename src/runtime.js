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

/** Load an Image from URL. @param {string} src @returns {Promise<HTMLImageElement>} */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

/**
 * Load a pre-exported mood pack (`assets/moods/<moodId>/manifest.json` + all layer PNGs).
 * @param {string} moodId
 */
export async function loadMoodPack(moodId = 'day') {
  const base = `assets/moods/${encodeURIComponent(moodId)}`;
  const res = await fetch(`${base}/manifest.json`);
  if (!res.ok) throw new Error(`Mood pack "${moodId}" not found (${res.status})`);
  const manifest = await res.json();

  const entries = Object.entries(manifest.layers);
  const loaded = await Promise.all(
    entries.map(async ([id, info]) => {
      const img = await loadImage(`${base}/${info.file}`);
      return [id, { ...info, img }];
    }),
  );

  return {
    manifest,
    layers: Object.fromEntries(loaded),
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
 */
export function computeViewportLayout(explicitSize = null) {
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

  let scale = Math.max(2, Math.round(shortSide / 260));
  let W = Math.ceil(vw / scale);
  let H = Math.ceil(vh / scale);

  while ((W > 780 || H > 436) && scale < 8) {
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
 * @param {{ canvas: HTMLCanvasElement, pack: Awaited<ReturnType<typeof loadMoodPack>>, allowParallax?: boolean, explicitSize?: string | null }} opts
 */
export function createCityRuntime({ canvas, pack, allowParallax = true, explicitSize = null }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('2D Canvas context unavailable');

  let currentPack = pack;
  let layout = computeViewportLayout(explicitSize);
  let rafId = 0;
  let startMs = performance.now();
  let pausedTime = /** @type {number | null} */ (null);
  let readyFired = false;

  const pointer = { nx: 0, ny: 0, curX: 0, curY: 0 };
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

  // Precompute deterministic rooftop vent steam phases
  const STEAM_COUNT = 16;
  const STEAM_LIFE = 3;
  const steamPhases = Array.from({ length: STEAM_COUNT }, (_, i) => hash2(i, 7, 62));

  /** Apply integer canvas dimensions & CSS scale in 0 ms (no re-bake, no shader compile!). */
  function resize() {
    layout = computeViewportLayout(explicitSize);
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

    // Smooth whole-pixel mouse parallax
    if (allowParallax && !reducedMotion && pausedTime === null) {
      const maxDx = Math.max(4, Math.min(18, Math.floor((WORLD_W - W) / 2) - 4));
      const maxDy = Math.max(0, Math.min(5, Math.floor((WORLD_H - H) * 0.25)));
      pointer.curX += (pointer.nx * maxDx - pointer.curX) * 0.08;
      pointer.curY += (pointer.ny * maxDy - pointer.curY) * 0.08;
    } else {
      pointer.curX = 0;
      pointer.curY = 0;
    }

    const baseOx = W / 2 - WORLD_W / 2;
    const baseOy = H - WORLD_H;

    /** Screen offset for a layer with parallax `p`. */
    const layerOrigin = (p) => [
      Math.round(baseOx - pointer.curX * p),
      Math.round(baseOy - pointer.curY * p),
    ];

    /** Draw a trimmed pre-lit layer PNG at its exact parallax-aligned integer position. */
    const drawLayer = (id) => {
      const layer = L[id];
      if (!layer) return [0, 0];
      const [ox, oy] = layerOrigin(layer.parallax);
      ctx.drawImage(layer.img, ox + layer.trimX, oy + layer.trimY);
      return [ox, oy];
    };

    // 0. Fill zenith sky color (covers top edge if an ultra-tall viewport exceeds WORLD_H)
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = M.skyZenith || '#103c86';
    ctx.fillRect(0, 0, W, H);

    // 1. SKY + gliding distant bird flock + slow sunlit high cirrus streaks
    const [skyOx, skyOy] = drawLayer('sky');
    const skySpan = W + 160;
    const birdU = cycle(t + 1.5, T, 1);
    const flockX = Math.round(-60 + birdU * skySpan - pointer.curX * 0.05);
    const flockY = Math.round(Math.max(18, H * 0.16) - pointer.curY * 0.05);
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
    for (let i = 0; i < 3; i++) {
      const cu = cycle(t + i * (T / 3), T, 1);
      const wx = Math.round(-70 + cu * (W + 150) - pointer.curX * 0.05);
      const wy = Math.round(14 + i * 15 - pointer.curY * 0.05);
      const cw = 36 + (i % 2) * 20;
      ctx.fillStyle = hex(C.cloud[6]);
      ctx.globalAlpha = 0.34;
      ctx.fillRect(wx, wy, cw, 1);
      ctx.globalAlpha = 0.28;
      ctx.fillRect(wx + 8, wy - 1, Math.round(cw * 0.50), 2);
      ctx.fillStyle = hex(C.cloud[4]);
      ctx.globalAlpha = 0.20;
      ctx.fillRect(wx + 10, wy + 1, Math.round(cw * 0.60), 1);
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

    // 5. BG1 (near apartments + wind-swayed emerald tree crowns + rising rooftop steam)
    const [bg1Ox, bg1Oy] = drawLayer('bg1');
    const bg1Layer = L.bg1;
    // Gentle 1-2 px horizontal top-slice wind sway on emerald tree canopies (matches createWarp)
    if (bg1Layer && !reducedMotion) {
      for (const tb of M.treeBoxesBg1 || []) {
        const push = Math.round(loopWind(tb.x, t, T, 1.4));
        if (push === 0) continue;
        const sx = tb.x - bg1Layer.trimX;
        const sy = tb.y - bg1Layer.trimY;
        const swayH = Math.max(4, Math.round(tb.h * 0.45));
        if (sx >= 0 && sy >= 0 && sx + tb.w <= bg1Layer.w && sy + swayH <= bg1Layer.h) {
          ctx.drawImage(
            bg1Layer.img,
            sx, sy, tb.w, swayH,
            bg1Ox + tb.x + push, bg1Oy + tb.y, tb.w, swayH,
          );
        }
      }
    }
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

    // 7. FOREGROUND PLANE: dark steel overpass safety balustrade (parallax 1.10)
    drawLayer('fore');

    if (!readyFired) {
      readyFired = true;
      window.dispatchEvent(new CustomEvent('aozora:ready'));
    }
  }

  function tick(now) {
    const t = pausedTime !== null ? pausedTime : (reducedMotion ? 0 : (now - startMs) / 1000);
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

  // Subtle desktop mouse parallax
  const onPointerMove = (e) => {
    if (e.pointerType !== 'mouse') return;
    pointer.nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    pointer.ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };
  const onPointerLeave = () => { pointer.nx = 0; pointer.ny = 0; };
  if (allowParallax && !reducedMotion) {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave);
  }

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
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
    },
  };
}
