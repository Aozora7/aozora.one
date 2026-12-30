// @ts-check
/**
 * Whole-pixel 2D Canvas pack renderer and coordinated live animations
 * (high-altitude sky, clouds, stars, beacons, glints, birds, distant shuttle,
 * wind-swayed trees, steam vents, commuter train + headlight beam, catenary wires, signal).
 */

const TAU = Math.PI * 2;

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

const STEAM_COUNT = 20;
const STEAM_LIFE = 4;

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
    { bodyDy: 1,  rects: [[-2, 0, 5, 1, 0], [-1, -1, 2, 1, 0], [-2, -2, 1, 1, 0], [1, -1, 1, 1, 1], [0, -2, 1, 1, 1], [-1, -3, 1, 1, 1]] },
    { bodyDy: 0,  rects: [[-2, 0, 5, 1, 0], [-1, 1, 2, 1, 0], [0, -1, 2, 1, 1]] },
    { bodyDy: -1, rects: [[-2, 0, 5, 1, 0], [-1, 1, 2, 1, 0], [-2, 2, 1, 1, 0], [1, 1, 1, 1, 1], [0, 2, 1, 1, 1]] },
    { bodyDy: 0,  rects: [[-2, 0, 5, 1, 0], [-2, -1, 2, 1, 0], [1, -1, 1, 1, 1], [0, -2, 1, 1, 1]] },
    { bodyDy: 0,  rects: [[-2, 0, 5, 1, 0], [-3, 1, 3, 1, 0], [-1, -1, 2, 1, 1]] },
  ],
  sm: [
    { bodyDy: 1,  rects: [[-1, 0, 4, 1, 0], [-1, -1, 1, 1, 0], [-2, -2, 1, 1, 0], [0, -1, 1, 2, 1]] },
    { bodyDy: 0,  rects: [[-1, 0, 4, 1, 0], [-1, 1, 1, 1, 0], [0, -1, 1, 1, 1]] },
    { bodyDy: -1, rects: [[-1, 0, 4, 1, 0], [-1, 1, 1, 1, 0], [-2, 2, 1, 1, 0], [0, 1, 1, 1, 1]] },
    { bodyDy: 0,  rects: [[-1, 0, 4, 1, 0], [-2, -1, 1, 1, 0], [0, -1, 1, 1, 1]] },
    { bodyDy: 0,  rects: [[-1, 0, 4, 1, 0], [-2, 1, 2, 1, 0], [-1, -1, 2, 1, 1]] },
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

/** Deterministic integer hash -> [0, 1). */
function hash2(x, y, seed = 1) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const STEAM_PHASES = Array.from({ length: STEAM_COUNT }, (_, i) => hash2(i, 7, 62));

/** Convert 0xRRGGBB integer to '#rrggbb'. @param {number} n */
const hex = (n) => `#${(n >>> 0).toString(16).padStart(6, '0')}`;

/** Convert an [r, g, b] triple to '#rrggbb'. @param {number[]} rgb */
const rgbToHex = (rgb) => `#${(((rgb[0] & 255) << 16) | ((rgb[1] & 255) << 8) | (rgb[2] & 255)).toString(16).padStart(6, '0')}`;

/** Mix two [r,g,b] triples by t in [0,1] and return '#rrggbb'. */
function mixRgbHex(a, b, t) {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `#${((r << 16) | (g << 8) | bl).toString(16).padStart(6, '0')}`;
}

/** Positive modulo in [0, m). @param {number} n @param {number} m */
function posMod(n, m) {
  const r = n % m;
  return r < 0 ? r + m : r;
}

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
 * @param {typeof BIRD_FLOCK[number]} bird @param {number} t
 */
function sampleBirdFlight(bird, t) {
  const u = posMod(t / BIRD_CYCLE_S + bird.phase, 1);
  if (u < bird.flapFrac) {
    const burstU = u / bird.flapFrac;
    const strokeU = (burstU * bird.flaps) % 1;
    let pose = 3;
    if (strokeU < 0.26) pose = 0;
    else if (strokeU < 0.44) pose = 1;
    else if (strokeU < 0.68) pose = 2;
    return { pose, arcDy: Math.round(1 - burstU * 2) };
  }
  const glideU = (u - bird.flapFrac) / (1 - bird.flapFrac);
  return { pose: 4, arcDy: Math.round(-1 + glideU * 2) };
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

/** Render the seamless high-altitude sky extension, stars, and zenith clouds above `WORLD_H`. */
function drawHighAltitudeSky(targetCtx, packToRender, W, H, baseOx, baseOy, t, T, cel, isNight, litPalette) {
  const M = packToRender.manifest;
  const C = M.colors;
  const topRgb = packToRender.skyTopRgb || [18, 98, 158];

  if (baseOy <= 0) {
    targetCtx.fillStyle = rgbToHex(topRgb);
    targetCtx.fillRect(0, 0, W, H);
    return;
  }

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
        const rw = Math.round(def.w * 1.15) & ~1;
        const cx0 = hx - (rw >> 1);
        targetCtx.fillStyle = hex(C.cloud[3]);
        targetCtx.fillRect(cx0 + 10, hy, rw - 20, 2);
        targetCtx.fillStyle = hex(C.cloud[1]);
        targetCtx.fillRect(cx0 + 2, hy + 2, rw - 4, 2);
        targetCtx.fillStyle = hex(C.cloud[0]);
        targetCtx.fillRect(cx0 + 14, hy + 4, Math.max(8, rw - 28), 2);
      } else if (M.moodId === 'dusk') {
        const rw = Math.round(def.w * 1.15) & ~1;
        const cx0 = hx - (rw >> 1);
        targetCtx.fillStyle = hex(C.cloud[1]);
        targetCtx.fillRect(cx0 + 8, hy, rw - 16, 2);
        targetCtx.fillStyle = hex(C.cloud[2]);
        targetCtx.fillRect(cx0 + 2, hy + 2, rw - 4, 2);
        targetCtx.fillStyle = hex(C.cloud[3]);
        targetCtx.fillRect(cx0 + 10, hy + 4, Math.max(8, rw - 20), 2);
      } else {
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
}

/** Render altitude-differentiated drifting clouds across the main sky layer. */
function drawSkyDriftingClouds(targetCtx, M, L, W, H, baseOx, baseOy, t, isNight) {
  const C = M.colors;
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
        const cw = lane.wispW;
        targetCtx.globalAlpha = 0.34 * lane.alphaScale;
        targetCtx.fillStyle = hex(C.cloud[3]);
        targetCtx.fillRect(wx + 6, wy, Math.max(8, cw - 12), 2);
        targetCtx.fillStyle = hex(C.cloud[1]);
        targetCtx.fillRect(wx, wy + 2, cw, 2);
      } else if (M.moodId === 'dusk') {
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
  targetCtx.globalAlpha = 1;
}

/** Render blinking rooftop aviation warning beacons belonging to `layerName`. */
function drawBeacons(targetCtx, beacons, layerName, ox, oy, t, T, signalColor, isNight) {
  if (!beacons?.length) return;
  const col = hex(signalColor);
  for (const bc of beacons) {
    if (bc.layer !== layerName) continue;
    if (pulse(t, T, bc.freq, bc.phase, 0.38) > 0.1) {
      const wx = ox + bc.x;
      const wy = oy + bc.y;
      targetCtx.fillStyle = col;
      targetCtx.globalAlpha = isNight ? 0.42 : 0.28;
      targetCtx.fillRect(wx - 2, wy - 1, 4, 2);
      targetCtx.globalAlpha = 0.95;
      targetCtx.fillRect(wx - 1, wy - 1, 2, 2);
    }
  }
  targetCtx.globalAlpha = 1;
}

/** Render the 3/4 side-profile asymmetric bird flock cruising across mid-sky. */
function drawBirdFlock(targetCtx, M, W, H, WORLD_H, baseOx, baseOy, t) {
  const C = M.colors;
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

/** Render the distant 1/4-scale bg2 commuter shuttle gliding right-to-left. */
function drawDistantTrain(targetCtx, M, bg2Ox, bg2Oy, W, t, act, litPalette) {
  const C = M.colors;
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
}

/** Render the dedicated trees layer with zero-ghost wind-swayed canopy bands. */
function drawWindSwayedTrees(targetCtx, treesLayer, boxes, baseOx, baseOy, t, T) {
  if (!treesLayer) return;
  if (!boxes?.length) {
    targetCtx.drawImage(treesLayer.img, baseOx + treesLayer.trimX, baseOy + treesLayer.trimY);
    return;
  }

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
}

/** Render rising rooftop vent steam particles on `bg1`. */
function drawSteamVents(targetCtx, vents, bg1Ox, bg1Oy, t, act, C, isNight) {
  if (!vents?.length) return;
  const steamMaxAlpha = act.steamAlpha ?? 0.50;
  targetCtx.fillStyle = hex(isNight ? C.cloud[4] : C.cloud[5]);
  for (let i = 0; i < STEAM_COUNT; i++) {
    const vent = vents[i % vents.length];
    const val = (t / STEAM_LIFE) + STEAM_PHASES[i];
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

/** Render overhead contact wire and wind-swayed catenary messenger cables. */
function drawCatenaryWires(targetCtx, M, playOx, playOy, WORLD_W, t, T) {
  const C = M.colors;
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
}

/**
 * Render one complete mood pack onto `targetCtx` at elapsed loop time `t` seconds.
 * @param {CanvasRenderingContext2D} targetCtx
 * @param {import('./packs.js').MoodPack} packToRender
 * @param {{ W: number, H: number }} layout
 * @param {number} t
 */
export function renderMoodPack(targetCtx, packToRender, layout, t) {
  const { manifest: M, layers: L } = packToRender;
  const T = M.loopT || 16;
  const [WORLD_W, WORLD_H] = M.world;
  const { W, H } = layout;
  const C = M.colors;
  const cel = M.celestial || { stars: false, moon: false, birds: true, cloudPuffs: true };
  const act = M.activity || {};
  const isNight = M.moodId === 'night';
  const litPalette = C.windowLit || [0xffda78, 0xff9e44, 0xfff0c4, 0x84dcff];

  const baseOx = Math.round(W / 2 - WORLD_W / 2);
  const baseOy = Math.round(H - WORLD_H);

  /** Draw a trimmed pre-lit layer PNG at its fixed integer position. */
  const drawLayer = (/** @type {string} */ id) => {
    const layer = L[id];
    if (!layer) return [0, 0];
    targetCtx.drawImage(layer.img, baseOx + layer.trimX, baseOy + layer.trimY);
    return [baseOx, baseOy];
  };

  targetCtx.imageSmoothingEnabled = false;
  targetCtx.globalAlpha = 1;

  // 0. Seamless high-altitude sky extension above WORLD_H
  drawHighAltitudeSky(targetCtx, packToRender, W, H, baseOx, baseOy, t, T, cel, isNight, litPalette);

  // 1. SKY + subtle twinkling stars + drifting clouds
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
    drawSkyDriftingClouds(targetCtx, M, L, W, H, baseOx, baseOy, t, isNight);
  }

  // 2. BG4 + blinking aviation beacons
  const [bg4Ox, bg4Oy] = drawLayer('bg4');
  drawBeacons(targetCtx, M.beacons, 'bg4', bg4Ox, bg4Oy, t, T, C.signal[0], isNight);

  // 3. BG3 + beacons + sunlit glass glints (or night window twinkles)
  const [bg3Ox, bg3Oy] = drawLayer('bg3');
  drawBeacons(targetCtx, M.beacons, 'bg3', bg3Ox, bg3Oy, t, T, C.signal[0], isNight);
  targetCtx.fillStyle = hex(act.nightTwinkle ? litPalette[0] : C.cloud[6]);
  targetCtx.globalAlpha = act.nightTwinkle ? 0.80 : 0.72;
  for (const g of M.glintsBg3 || []) {
    if (pulse(t, T, 2, g.phase, 0.22) > 0.1) {
      targetCtx.fillRect(bg3Ox + g.x, bg3Oy + g.y, 2, 2);
    }
  }
  targetCtx.globalAlpha = 1;

  // 3b. MID-SKY BIRD FLOCK
  if (cel.birds !== false) {
    drawBirdFlock(targetCtx, M, W, H, WORLD_H, baseOx, baseOy, t);
  }

  // 4. BG2 + distant commuter shuttle
  const [bg2Ox, bg2Oy] = drawLayer('bg2');
  drawDistantTrain(targetCtx, M, bg2Ox, bg2Oy, W, t, act, litPalette);

  // 4b. TREES + wind-swayed canopy bands
  drawWindSwayedTrees(targetCtx, L.trees, M.treeBoxes, baseOx, baseOy, t, T);

  // 5. BG1 + rising rooftop steam
  const [bg1Ox, bg1Oy] = drawLayer('bg1');
  drawSteamVents(targetCtx, M.steamVentsBg1, bg1Ox, bg1Oy, t, act, C, isNight);

  // 6. PLAY PLANE: viaduct back -> gliding 5-car train -> headlight beam -> viaduct front -> wires -> signal
  const [playOx, playOy] = drawLayer('viaduct_back');

  const trainLayer = L.train;
  let foreTrainWorldX = -9999;
  if (trainLayer) {
    const span = FORE_TRAIN_SPEED * FORE_TRAIN_PERIOD;
    const offset = posMod(FORE_TRAIN_PHASE_PX + FORE_TRAIN_SPEED * t, span);
    const trainWorldX = Math.round(-trainLayer.w - 42 + offset);
    foreTrainWorldX = trainWorldX;
    targetCtx.drawImage(trainLayer.img, playOx + trainWorldX, playOy + trainLayer.trimY);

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

  drawLayer('viaduct_front');
  drawCatenaryWires(targetCtx, M, playOx, playOy, WORLD_W, t, T);

  if (M.signalPos) {
    const sigX = M.signalPos[0];
    const trainW = trainLayer ? trainLayer.w : 238;
    const sigAmber = foreTrainWorldX + trainW >= sigX && foreTrainWorldX < sigX + 320;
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
