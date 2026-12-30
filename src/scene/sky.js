// @ts-check
/**
 * Procedural sky, celestial (stars & crescent moon), and mood-specific cloud painters
 * for the offline pixelcore cityscape bake.
 */
import { makeRng, rampFrom, skyGradient } from '../../engine/pixelcore.js';

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/**
 * Mark a 2x2 pixel block as occluded in `trackMask` so stars behind clouds don't twinkle.
 * @param {Uint8Array | undefined} trackMask
 * @param {number} width
 * @param {number} x
 * @param {number} y
 */
function markCloudBlock(trackMask, width, x, y) {
  if (!trackMask) return;
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      const idx = (y + dy) * width + (x + dx);
      if (idx >= 0 && idx < trackMask.length) trackMask[idx] = 1;
    }
  }
}

/**
 * Paint geometric straight-line anime pixel-art cumulus clouds:
 * built strictly from stacked horizontal, vertical, and 45°-chamfered octagonal blocks
 * quantized to 2 px grid steps, with crisp rectilinear/45° sunlit upper-right volumes
 * stepping cleanly into cool shadow blocks (or moody moonlit silhouettes at night).
 * @param {any} pb
 * @param {Array<{ x: number, y: number, rx: number, ry: number, bevel?: number }>} blocks
 * @param {number[]} cloudRamp
 * @param {number} seed
 * @param {{ darkMode?: boolean, trackMask?: Uint8Array }} [opts]
 */
export function paintCumulusCluster(pb, blocks, cloudRamp, seed = 1, opts = {}) {
  if (!blocks.length) return;
  const rng = makeRng(seed + 71);
  const darkMode = Boolean(opts.darkMode);
  const trackMask = opts.trackMask;
  /** @type {Array<{ x: number, y: number, rx: number, ry: number, bev: number }>} */
  const shapes = [];
  for (const b of blocks) {
    shapes.push({ x: b.x, y: b.y, rx: b.rx, ry: b.ry, bev: b.bevel ?? 0.72 });
    if (b.rx >= 18) {
      const steps = b.rx >= 32 ? 3 : 2;
      for (let k = 0; k < steps; k++) {
        const side = k % 2 === 0 ? -1 : 1;
        const ox = Math.round(side * b.rx * (0.45 + rng() * 0.35)) & ~1;
        const oy = Math.round((k === 2 ? -0.48 : 0.12 - rng() * 0.45) * b.ry) & ~1;
        shapes.push({
          x: b.x + ox,
          y: b.y + oy,
          rx: Math.max(6, Math.round(b.rx * (0.36 + rng() * 0.24)) & ~1),
          ry: Math.max(4, Math.round(b.ry * (0.34 + rng() * 0.28)) & ~1),
          bev: 0.70 + (k % 2) * 0.04,
        });
      }
    }
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of shapes) {
    if (s.x - s.rx < minX) minX = s.x - s.rx;
    if (s.x + s.rx > maxX) maxX = s.x + s.rx;
    if (s.y - s.ry < minY) minY = s.y - s.ry;
    if (s.y + s.ry > maxY) maxY = s.y + s.ry;
  }
  const x0 = Math.max(0, Math.floor(minX) & ~1);
  const y0 = Math.max(0, Math.floor(minY) & ~1);
  const x1 = Math.min(pb.w - 2, Math.ceil(maxX));
  const y1 = Math.min(pb.h - 2, Math.ceil(maxY));

  /** Signed-like straight-line chamfered-octagon field: flat H/V edges + crisp 45° corners ONLY. */
  const fieldAt = (/** @type {number} */ px, /** @type {number} */ py) => {
    let best = -1;
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      const ax = Math.abs(px - s.x) / s.rx;
      const ay = Math.abs(py - s.y) / s.ry;
      const d = Math.max(ax, ay, (ax + ay) * s.bev);
      const v = 1 - d;
      if (v > best) best = v;
    }
    return best;
  };

  pb.brush({ z: 1.0, occ: 0, emis: 0, nx: 0, ny: 0 });
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const v = fieldAt(x + 1, y + 1);
      if (v <= 0) continue;

      const sunNear = fieldAt(x + 8, y - 8);
      const sunFar  = fieldAt(x + 22, y - 18);
      const shade   = fieldAt(x - 4, y + 6);
      const deepSh  = fieldAt(x - 10, y + 10);

      let tone;
      if (darkMode) {
        if (shade <= 0.04) tone = cloudRamp[0];
        else if (sunNear <= 0.14) tone = cloudRamp[5];
        else if (sunNear <= 0.28 || sunFar <= 0.18) tone = cloudRamp[4];
        else if (deepSh <= 0.14) tone = cloudRamp[1];
        else tone = cloudRamp[2];
      } else if (shade <= 0.02) {
        tone = cloudRamp[1];
      } else if (deepSh <= 0.10 && sunNear > 0.16) {
        tone = cloudRamp[2];
      } else if (sunNear <= 0.16 || sunFar <= 0.18) {
        tone = cloudRamp[6];
      } else if (sunFar <= 0.42) {
        tone = cloudRamp[5];
      } else {
        tone = cloudRamp[3];
      }
      pb.rect(x, y, 2, 2, tone);
      markCloudBlock(trackMask, pb.w, x, y);
    }
  }
}

/**
 * Paint sleek, meteorologically authentic pixel-art stratiform, altocumulus, or cirrus cloud bands:
 * sculpted on a crisp 2 px pixel grid with flat stratiform bases, gentle wind-undulated crests,
 * feathered wispy wing tips, and mood-specific directional light.
 * @param {any} pb
 * @param {Array<{ x: number, y: number, rx: number, ry: number, tailL?: number, tailR?: number, alt?: 'low'|'mid'|'high', moonlit?: boolean }>} bands
 * @param {number[]} cloudRamp
 * @param {number} seed
 * @param {{ style: 'dawn' | 'dusk' | 'night', trackMask?: Uint8Array }} opts
 */
export function paintStratiformBand(pb, bands, cloudRamp, seed = 1, opts) {
  if (!bands.length) return;
  const rng = makeRng(seed + 131);
  const style = opts.style;
  const trackMask = opts.trackMask;

  /** @type {Array<{ x: number, y: number, rx: number, ry: number, alt: string, moonlit: boolean, phase: number }>} */
  const shapes = [];
  for (const b of bands) {
    const alt = b.alt || 'mid';
    const moonlit = Boolean(b.moonlit);
    const phase = rng() * Math.PI * 2;
    shapes.push({ x: b.x, y: b.y, rx: b.rx, ry: b.ry, alt, moonlit, phase });

    if (b.rx >= 20) {
      const nSub = b.rx >= 52 ? 3 : 2;
      for (let k = 0; k < nSub; k++) {
        const u = nSub === 2 ? (k === 0 ? -0.44 : 0.42) : (k === 0 ? -0.52 : k === 1 ? 0.08 : 0.54);
        const ox = Math.round(u * b.rx + (rng() - 0.5) * 6) & ~1;
        const lift = k === 1 ? 0.42 : (0.18 + rng() * 0.24);
        const oy = Math.round(-Math.max(2, b.ry * lift)) & ~1;
        shapes.push({
          x: b.x + ox,
          y: b.y + oy,
          rx: Math.max(8, Math.round(b.rx * (0.34 + rng() * 0.16)) & ~1),
          ry: Math.max(3, Math.round(b.ry * (0.64 + rng() * 0.22)) & ~1),
          alt,
          moonlit,
          phase: phase + k * 1.1,
        });
      }
    }

    if (b.tailL && b.tailL > 4) {
      shapes.push({
        x: (b.x - b.rx - Math.round(b.tailL * 0.28)) & ~1,
        y: (b.y + Math.max(0, Math.round(b.ry * 0.22))) & ~1,
        rx: Math.max(6, Math.round(b.tailL * 0.55) & ~1),
        ry: Math.max(2, Math.min(4, Math.round(b.ry * 0.42)) & ~1),
        alt,
        moonlit,
        phase: phase + 0.5,
      });
    }
    if (b.tailR && b.tailR > 4) {
      shapes.push({
        x: (b.x + b.rx + Math.round(b.tailR * 0.28)) & ~1,
        y: (b.y + Math.max(0, Math.round(b.ry * 0.14))) & ~1,
        rx: Math.max(6, Math.round(b.tailR * 0.55) & ~1),
        ry: Math.max(2, Math.min(4, Math.round(b.ry * 0.42)) & ~1),
        alt,
        moonlit,
        phase: phase + 1.7,
      });
    }
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of shapes) {
    if (s.x - s.rx - 4 < minX) minX = s.x - s.rx - 4;
    if (s.x + s.rx + 4 > maxX) maxX = s.x + s.rx + 4;
    if (s.y - s.ry - 4 < minY) minY = s.y - s.ry - 4;
    if (s.y + s.ry + 4 > maxY) maxY = s.y + s.ry + 4;
  }
  const x0 = Math.max(0, Math.floor(minX) & ~1);
  const y0 = Math.max(0, Math.floor(minY) & ~1);
  const x1 = Math.min(pb.w - 2, Math.ceil(maxX));
  const y1 = Math.min(pb.h - 2, Math.ceil(maxY));

  /** Elongated flat-bottomed stratiform pixel field with subtle wind undulation. */
  const fieldAt = (/** @type {number} */ px, /** @type {number} */ py) => {
    let best = -1;
    let bestAlt = 'mid';
    let bestMoon = false;
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      const ax = Math.abs(px - s.x) / Math.max(2, s.rx);
      const wave = Math.sin(px * 0.055 + s.phase) * 1.6;
      const dy = (py + wave) - s.y;
      const ay = dy > 0
        ? dy / Math.max(2, s.ry * 0.62)
        : (-dy) / Math.max(2, s.ry);
      const d = Math.max(ax, ay, ax * 0.78 + ay * 0.68);
      const v = 1 - d;
      if (v > best) {
        best = v;
        bestAlt = s.alt;
        bestMoon = s.moonlit;
      }
    }
    return { v: best, alt: bestAlt, moonlit: bestMoon };
  };

  pb.brush({ z: 1.0, occ: 0, emis: 0, nx: 0, ny: 0 });
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const here = fieldAt(x + 1, y + 1);
      if (here.v <= 0) continue;

      const up = fieldAt(x + 1, y - 2).v;
      const dn = fieldAt(x + 1, y + 3).v;
      const sunR = fieldAt(x + 10, y - 3).v;
      const sunLowR = fieldAt(x + 8, y + 3).v;
      const shL = fieldAt(x - 6, y + 2).v;

      let tone;
      if (style === 'night') {
        if (dn <= 0.02) tone = cloudRamp[0];
        else if (up <= 0.08 && sunR <= 0.16) tone = here.moonlit ? cloudRamp[5] : cloudRamp[4];
        else if (up <= 0.24) tone = here.moonlit ? cloudRamp[4] : cloudRamp[3];
        else if (shL <= 0.12) tone = cloudRamp[1];
        else tone = cloudRamp[2];
      } else if (style === 'dusk') {
        if (here.alt === 'high') {
          if (dn <= 0.10 || sunLowR <= 0.12) tone = cloudRamp[4];
          else if (sunR <= 0.24 || dn <= 0.26) tone = cloudRamp[3];
          else if (up <= 0.16 && shL <= 0.24) tone = cloudRamp[1];
          else tone = cloudRamp[2];
        } else {
          if (dn <= 0.04 && shL <= 0.22) tone = cloudRamp[2];
          else if (sunR <= 0.14 || (up <= 0.08 && sunR <= 0.26)) tone = cloudRamp[5];
          else if (sunLowR <= 0.16 || sunR <= 0.34) tone = cloudRamp[4];
          else if (shL <= 0.14 || dn <= 0.12) tone = cloudRamp[2];
          else tone = cloudRamp[3];
        }
      } else {
        if (dn <= 0.02) tone = cloudRamp[1];
        else if (up <= 0.08 || sunR <= 0.14) tone = cloudRamp[6];
        else if (up <= 0.24 || sunR <= 0.36) tone = cloudRamp[5];
        else if (dn <= 0.14 && shL <= 0.22) tone = cloudRamp[2];
        else tone = cloudRamp[3];
      }

      pb.rect(x, y, 2, 2, tone);
      markCloudBlock(trackMask, pb.w, x, y);
    }
  }
}

/**
 * Paint a crisp pixel-art crescent moon with a tight, ordered-dithered moonlight glow on the sky plane.
 * @param {any} pb @param {number} cx @param {number} cy @param {number} r @param {any} R
 */
export function paintPixelMoon(pb, cx, cy, r, R) {
  const cutX = cx - Math.round(r * 0.46);
  const cutY = cy - Math.round(r * 0.20);
  const cutR = r * 0.88;

  const glowPad = 7;
  const x0 = Math.max(0, Math.floor(cx - r - glowPad));
  const x1 = Math.min(pb.w - 1, Math.ceil(cx + r + glowPad));
  const y0 = Math.max(0, Math.floor(cy - r - glowPad));
  const y1 = Math.min(pb.h - 1, Math.ceil(cy + r + glowPad));

  pb.brush({ z: 1.0, occ: 0, emis: 0, nx: 0, ny: 0 });
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d <= r || d > r + glowPad) continue;

      const limbDot = (dx * 0.78 + dy * 0.45) / Math.max(1, d);
      const limbBias = Math.max(0.18, Math.min(1.0, 0.52 + limbDot * 0.55));
      const radial = 1 - (d - r) / glowPad;
      const strength = radial * radial * limbBias * 0.68;
      const threshold = (BAYER4[y & 3][x & 3] + 0.5) / 16;

      if (strength > threshold) {
        pb.rect(x, y, 1, 1, radial > 0.55 && limbBias > 0.6 ? R.cloud[3] : R.cloud[2]);
      }
    }
  }

  for (let y = Math.max(0, cy - r); y <= Math.min(pb.h - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(pb.w - 1, cx + r); x++) {
      const d1 = Math.hypot(x - cx, y - cy);
      if (d1 > r) continue;
      const d2 = Math.hypot(x - cutX, y - cutY);
      if (d2 < cutR) continue;
      const litEdge = d2 > cutR + 1.4 && x >= cx - 1;
      pb.brush({ z: 1.0, occ: 0, emis: litEdge ? 76 : 48, nx: 0, ny: 0 });
      pb.rect(x, y, 1, 1, litEdge ? R.windowLit[2] : R.cloud[6]);
    }
  }
  pb.brush({ z: 1.0, occ: 0, emis: 0, nx: 0, ny: 0 });
}

/** Paint convective summer anime cumulus towers for the `day` mood. */
function paintDayClouds(L, cxMid, horizonY, R, seed, cloudMask) {
  const cloudOpts = { darkMode: false, trackMask: cloudMask };
  const cloudTowers = [
    [
      { x: cxMid - 560, y: horizonY - 88, rx: 48, ry: 34 },
      { x: cxMid - 518, y: horizonY - 122, rx: 38, ry: 32 },
      { x: cxMid - 472, y: horizonY - 92, rx: 44, ry: 28 },
      { x: cxMid - 432, y: horizonY - 68, rx: 36, ry: 22 },
    ],
    [
      { x: cxMid - 340, y: horizonY - 74, rx: 46, ry: 30 },
      { x: cxMid - 310, y: horizonY - 102, rx: 34, ry: 28 },
      { x: cxMid - 274, y: horizonY - 82, rx: 38, ry: 26 },
      { x: cxMid - 244, y: horizonY - 62, rx: 32, ry: 22 },
    ],
    [
      { x: cxMid - 186, y: horizonY - 68, rx: 44, ry: 26 },
      { x: cxMid - 156, y: horizonY - 96, rx: 30, ry: 26 },
      { x: cxMid - 122, y: horizonY - 78, rx: 34, ry: 24 },
      { x: cxMid - 92,  y: horizonY - 56, rx: 28, ry: 18 },
    ],
    [
      { x: cxMid - 28,  y: horizonY - 56, rx: 40, ry: 22 },
      { x: cxMid + 14,  y: horizonY - 78, rx: 32, ry: 26 },
      { x: cxMid + 48,  y: horizonY - 62, rx: 36, ry: 22 },
      { x: cxMid + 84,  y: horizonY - 86, rx: 26, ry: 24 },
    ],
    [
      { x: cxMid + 138, y: horizonY - 76, rx: 48, ry: 30 },
      { x: cxMid + 178, y: horizonY - 118, rx: 40, ry: 36 },
      { x: cxMid + 218, y: horizonY - 144, rx: 34, ry: 32 },
      { x: cxMid + 250, y: horizonY - 110, rx: 42, ry: 32 },
      { x: cxMid + 286, y: horizonY - 84, rx: 44, ry: 28 },
      { x: cxMid + 114, y: horizonY - 54, rx: 34, ry: 20 },
    ],
    [
      { x: cxMid + 344, y: horizonY - 98, rx: 42, ry: 34 },
      { x: cxMid + 378, y: horizonY - 124, rx: 32, ry: 28 },
      { x: cxMid + 408, y: horizonY - 86, rx: 38, ry: 28 },
    ],
    [
      { x: cxMid + 486, y: horizonY - 78, rx: 46, ry: 30 },
      { x: cxMid + 530, y: horizonY - 114, rx: 38, ry: 34 },
      { x: cxMid + 572, y: horizonY - 92, rx: 44, ry: 28 },
    ],
  ];
  cloudTowers.forEach((tower, ti) => paintCumulusCluster(L, tower, R.cloud, seed + 200 + ti * 31, cloudOpts));

  const highShelves = [
    [
      { x: cxMid + 168, y: horizonY - 266, rx: 46, ry: 12 },
      { x: cxMid + 206, y: horizonY - 282, rx: 28, ry: 14 },
      { x: cxMid + 244, y: horizonY - 268, rx: 32, ry: 10 },
    ],
    [
      { x: cxMid - 126, y: horizonY - 236, rx: 34, ry: 9 },
      { x: cxMid - 98,  y: horizonY - 246, rx: 18, ry: 10 },
    ],
    [
      { x: cxMid - 420, y: horizonY - 252, rx: 40, ry: 11 },
      { x: cxMid - 386, y: horizonY - 264, rx: 22, ry: 12 },
    ],
    [
      { x: cxMid + 468, y: horizonY - 244, rx: 38, ry: 10 },
      { x: cxMid + 502, y: horizonY - 256, rx: 20, ry: 11 },
    ],
    [
      { x: cxMid + 12,  y: horizonY - 352, rx: 38, ry: 9 },
      { x: cxMid + 42,  y: horizonY - 362, rx: 20, ry: 10 },
    ],
  ];
  highShelves.forEach((shelf, si) => paintCumulusCluster(L, shelf, R.cloud, seed + 410 + si * 23, cloudOpts));

  const pufflets = [
    [cxMid - 278, horizonY - 146, 14, 8],
    [cxMid - 42,  horizonY - 156, 12, 7],
    [cxMid + 114, horizonY - 168, 15, 9],
    [cxMid + 318, horizonY - 162, 12, 7],
    [cxMid - 76,  horizonY - 310, 14, 8],
  ];
  pufflets.forEach(([px, py, rx, ry], pi) => {
    if (py < 8) return;
    paintCumulusCluster(L, [
      { x: px, y: py, rx, ry },
      { x: px + Math.round(rx * 0.65), y: py - 2, rx: Math.round(rx * 0.55), ry: Math.round(ry * 0.65) },
    ], R.cloud, seed + 500 + pi * 17, cloudOpts);
  });

  const flecks = [
    [cxMid - 460, horizonY - 148], [cxMid - 196, horizonY - 122], [cxMid - 62, horizonY - 110],
    [cxMid + 26, horizonY - 134],  [cxMid + 154, horizonY - 138], [cxMid + 268, horizonY - 166],
    [cxMid + 412, horizonY - 160],
  ];
  L.brush({ z: 1.0, occ: 0, emis: 0, nx: 0, ny: 0 });
  for (const [fx, fy] of flecks) {
    if (fy < 6) continue;
    L.rect(fx, fy, 6, 2, R.cloud[6]);
    L.rect(fx + 2, fy - 2, 4, 2, R.cloud[6]);
    L.rect(fx, fy + 2, 4, 2, R.cloud[2]);
  }
}

/** Paint low morning mist decks & high sunrise cirrus streaks for the `dawn` mood. */
function paintDawnClouds(L, cxMid, horizonY, R, seed, cloudMask) {
  const dawnOpts = { style: /** @type {const} */ ('dawn'), trackMask: cloudMask };
  const dawnBanks = [
    [
      { x: cxMid - 510, y: horizonY - 62, rx: 92, ry: 14, tailL: 28, tailR: 34, alt: /** @type {const} */ ('low') },
      { x: cxMid - 340, y: horizonY - 56, rx: 84, ry: 12, tailL: 24, tailR: 30, alt: /** @type {const} */ ('low') },
    ],
    [
      { x: cxMid - 160, y: horizonY - 60, rx: 78, ry: 12, tailL: 24, tailR: 32, alt: /** @type {const} */ ('low') },
      { x: cxMid + 14,  y: horizonY - 54, rx: 88, ry: 11, tailL: 26, tailR: 28, alt: /** @type {const} */ ('low') },
    ],
    [
      { x: cxMid + 188, y: horizonY - 66, rx: 96, ry: 15, tailL: 34, tailR: 40, alt: /** @type {const} */ ('low') },
      { x: cxMid + 368, y: horizonY - 58, rx: 88, ry: 13, tailL: 26, tailR: 32, alt: /** @type {const} */ ('low') },
      { x: cxMid + 530, y: horizonY - 64, rx: 84, ry: 14, tailL: 26, tailR: 28, alt: /** @type {const} */ ('low') },
    ],
    [
      { x: cxMid + 132, y: horizonY - 108, rx: 68, ry: 9, tailL: 30, tailR: 42, alt: /** @type {const} */ ('mid') },
      { x: cxMid + 236, y: horizonY - 118, rx: 56, ry: 8, tailL: 22, tailR: 36, alt: /** @type {const} */ ('mid') },
    ],
    [
      { x: cxMid - 278, y: horizonY - 112, rx: 64, ry: 8, tailL: 26, tailR: 32, alt: /** @type {const} */ ('mid') },
      { x: cxMid - 20,  y: horizonY - 102, rx: 54, ry: 7, tailL: 24, tailR: 28, alt: /** @type {const} */ ('mid') },
    ],
    [
      { x: cxMid + 64,  y: horizonY - 170, rx: 34, ry: 6, tailL: 16, tailR: 22, alt: /** @type {const} */ ('high') },
      { x: cxMid + 132, y: horizonY - 176, rx: 28, ry: 5, tailL: 14, tailR: 18, alt: /** @type {const} */ ('high') },
      { x: cxMid + 194, y: horizonY - 186, rx: 30, ry: 6, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
    ],
    [
      { x: cxMid - 120, y: horizonY - 196, rx: 34, ry: 6, tailL: 16, tailR: 18, alt: /** @type {const} */ ('high') },
      { x: cxMid + 24,  y: horizonY - 224, rx: 30, ry: 5, tailL: 14, tailR: 18, alt: /** @type {const} */ ('high') },
      { x: cxMid + 356, y: horizonY - 192, rx: 38, ry: 6, tailL: 18, tailR: 22, alt: /** @type {const} */ ('high') },
      { x: cxMid - 420, y: horizonY - 186, rx: 36, ry: 6, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
    ],
    [
      { x: cxMid + 150, y: horizonY - 278, rx: 38, ry: 6, tailL: 18, tailR: 22, alt: /** @type {const} */ ('high') },
      { x: cxMid - 96,  y: horizonY - 318, rx: 32, ry: 5, tailL: 14, tailR: 18, alt: /** @type {const} */ ('high') },
      { x: cxMid + 46,  y: horizonY - 384, rx: 36, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
    ],
  ];
  dawnBanks.forEach((group, gi) => paintStratiformBand(L, group, R.cloud, seed + 610 + gi * 29, dawnOpts));

  const dawnStreaks = [
    [cxMid - 210, horizonY - 156, 26], [cxMid + 4, horizonY - 150, 32],
    [cxMid + 158, horizonY - 146, 38], [cxMid + 266, horizonY - 208, 28],
    [cxMid - 48, horizonY - 262, 24],  [cxMid + 390, horizonY - 154, 30],
  ];
  L.brush({ z: 1.0, occ: 0, emis: 0, nx: 0, ny: 0 });
  for (const [sx, sy, sw] of dawnStreaks) {
    if (sy < 6) continue;
    L.rect(sx + 4, sy, sw - 6, 2, R.cloud[6]);
    L.rect(sx, sy + 2, sw, 2, R.cloud[3]);
  }
}

/** Paint restrained evening stratocumulus shelves & sparse twilight wisps for the `dusk` mood. */
function paintDuskClouds(L, cxMid, horizonY, R, seed, cloudMask) {
  const duskOpts = { style: /** @type {const} */ ('dusk'), trackMask: cloudMask };
  const duskBanks = [
    [
      { x: cxMid - 510, y: horizonY - 64, rx: 94, ry: 14, tailL: 24, tailR: 32, alt: /** @type {const} */ ('low') },
      { x: cxMid - 320, y: horizonY - 60, rx: 86, ry: 12, tailL: 22, tailR: 28, alt: /** @type {const} */ ('low') },
    ],
    [
      { x: cxMid - 140, y: horizonY - 58, rx: 78, ry: 11, tailL: 22, tailR: 28, alt: /** @type {const} */ ('low') },
      { x: cxMid + 46,  y: horizonY - 56, rx: 84, ry: 11, tailL: 24, tailR: 30, alt: /** @type {const} */ ('low') },
    ],
    [
      { x: cxMid + 216, y: horizonY - 66, rx: 92, ry: 14, tailL: 30, tailR: 36, alt: /** @type {const} */ ('low') },
      { x: cxMid + 404, y: horizonY - 62, rx: 88, ry: 13, tailL: 24, tailR: 30, alt: /** @type {const} */ ('low') },
      { x: cxMid + 554, y: horizonY - 66, rx: 78, ry: 13, tailL: 22, tailR: 24, alt: /** @type {const} */ ('low') },
    ],
    [
      { x: cxMid + 178, y: horizonY - 122, rx: 66, ry: 11, tailL: 28, tailR: 34, alt: /** @type {const} */ ('mid') },
      { x: cxMid + 248, y: horizonY - 134, rx: 48, ry: 9,  tailL: 20, tailR: 26, alt: /** @type {const} */ ('mid') },
    ],
    [
      { x: cxMid - 340, y: horizonY - 118, rx: 64, ry: 10, tailL: 24, tailR: 28, alt: /** @type {const} */ ('mid') },
      { x: cxMid + 420, y: horizonY - 124, rx: 64, ry: 10, tailL: 24, tailR: 28, alt: /** @type {const} */ ('mid') },
    ],
    [
      { x: cxMid + 128, y: horizonY - 186, rx: 38, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
      { x: cxMid - 126, y: horizonY - 196, rx: 34, ry: 5, tailL: 14, tailR: 18, alt: /** @type {const} */ ('high') },
      { x: cxMid + 368, y: horizonY - 192, rx: 42, ry: 5, tailL: 18, tailR: 22, alt: /** @type {const} */ ('high') },
      { x: cxMid - 418, y: horizonY - 198, rx: 40, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
    ],
    [
      { x: cxMid + 150, y: horizonY - 282, rx: 44, ry: 5, tailL: 18, tailR: 22, alt: /** @type {const} */ ('high') },
      { x: cxMid - 104, y: horizonY - 322, rx: 38, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
      { x: cxMid + 30,  y: horizonY - 384, rx: 42, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
    ],
  ];
  duskBanks.forEach((group, gi) => paintStratiformBand(L, group, R.cloud, seed + 710 + gi * 31, duskOpts));
}

/** Paint low horizon stratus ribbons & thin moonlit cirrus wisps for the `night` mood. */
function paintNightClouds(L, cxMid, horizonY, R, seed, cloudMask) {
  const nightOpts = { style: /** @type {const} */ ('night'), trackMask: cloudMask };
  const nightBands = [
    [
      { x: cxMid - 510, y: horizonY - 54, rx: 102, ry: 8, tailL: 34, tailR: 40, alt: /** @type {const} */ ('low') },
      { x: cxMid - 250, y: horizonY - 50, rx: 92,  ry: 7, tailL: 30, tailR: 38, alt: /** @type {const} */ ('low') },
    ],
    [
      { x: cxMid + 18,  y: horizonY - 52, rx: 86,  ry: 7, tailL: 28, tailR: 36, alt: /** @type {const} */ ('low') },
      { x: cxMid + 244, y: horizonY - 56, rx: 98,  ry: 8, tailL: 36, tailR: 42, alt: /** @type {const} */ ('low') },
      { x: cxMid + 506, y: horizonY - 52, rx: 96,  ry: 7, tailL: 32, tailR: 34, alt: /** @type {const} */ ('low') },
    ],
    [
      { x: cxMid + 104, y: horizonY - 168, rx: 28, ry: 5, tailL: 16, tailR: 18, alt: /** @type {const} */ ('high'), moonlit: true },
      { x: cxMid + 178, y: horizonY - 178, rx: 22, ry: 4, tailL: 12, tailR: 16, alt: /** @type {const} */ ('high'), moonlit: true },
    ],
    [
      { x: cxMid - 140, y: horizonY - 154, rx: 32, ry: 5, tailL: 14, tailR: 18, alt: /** @type {const} */ ('mid') },
      { x: cxMid - 392, y: horizonY - 176, rx: 36, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
      { x: cxMid + 382, y: horizonY - 148, rx: 34, ry: 5, tailL: 16, tailR: 18, alt: /** @type {const} */ ('mid') },
    ],
    [
      { x: cxMid + 136, y: horizonY - 274, rx: 34, ry: 5, tailL: 16, tailR: 18, alt: /** @type {const} */ ('high') },
      { x: cxMid - 114, y: horizonY - 322, rx: 30, ry: 5, tailL: 14, tailR: 16, alt: /** @type {const} */ ('high') },
      { x: cxMid + 38,  y: horizonY - 392, rx: 32, ry: 5, tailL: 14, tailR: 18, alt: /** @type {const} */ ('high') },
    ],
  ];
  nightBands.forEach((group, gi) => paintStratiformBand(L, group, R.cloud, seed + 810 + gi * 37, nightOpts));

  const nightStreaks = [
    [cxMid + 44, horizonY - 134, 28], [cxMid + 144, horizonY - 158, 26],
    [cxMid - 236, horizonY - 126, 26], [cxMid + 286, horizonY - 122, 30],
  ];
  L.brush({ z: 1.0, occ: 0, emis: 0, nx: 0, ny: 0 });
  for (const [sx, sy, sw] of nightStreaks) {
    if (sy < 6) continue;
    L.rect(sx + 4, sy, sw - 8, 2, R.cloud[3]);
    L.rect(sx, sy + 2, sw, 2, R.cloud[1]);
  }
}

/**
 * Create the `sky` bake stage for the cityscape scene.
 * @param {{
 *   mood: any,
 *   R: any,
 *   skyRamp: number[],
 *   seed: number,
 *   atLayer: (name: string, dx: number, dy: number) => [number, number],
 *   state: { starTwinkles: Array<{ x: number, y: number, phase: number, bright: boolean }> },
 * }} opts
 */
export function createSkyStage({ mood, R, skyRamp, seed, atLayer, state }) {
  const isNight = mood.id === 'night';

  return {
    name: 'sky',
    paint(ctx) {
      const L = ctx.layers.sky;
      const [, horizonY] = atLayer('sky', 0, 44);
      state.starTwinkles = [];

      const gradTop = Math.max(0, horizonY - 275);
      if (gradTop > 0) {
        const zenithRamp = rampFrom(mood.zenithStops || [0x12629e, 0x176ea6, mood.skyStops[0]], 4);
        skyGradient(L, 0, 0, L.w, gradTop + 4, zenithRamp, {
          seam: 2,
          warp: 3,
          warpFreq: 0.004,
          curve: 1.0,
          seed: seed + 7,
        });
      }

      const mainH = Math.max(120, L.h - gradTop);
      const sg = mood.skyGlow || { xFrac: 0.72, yOff: 130, rFrac: 0.65, steps: 2 };
      skyGradient(L, 0, gradTop, L.w, mainH, skyRamp, {
        seam: 2,
        warp: 3,
        warpFreq: 0.005,
        curve: 1.12,
        seed: seed + 11,
        glow: {
          x: L.w * sg.xFrac,
          y: Math.max(gradTop + 20, horizonY - sg.yOff),
          r: Math.max(110, mainH * sg.rFrac),
          steps: sg.steps,
        },
      });

      const cel = mood.celestial || {};
      const cxMid = Math.round(L.w * 0.5);
      const moonX = typeof cel.moonDx === 'number'
        ? cxMid + cel.moonDx
        : Math.round(L.w * (cel.moonXFrac ?? 0.615));
      const moonY = Math.max(48, horizonY - (cel.moonYOff ?? 186));

      /** @type {Array<{ x: number, y: number, bright: boolean }>} */
      const placedStars = [];
      if (cel.stars && (cel.starCount > 0 || cel.starLowCount > 0)) {
        const sRng = makeRng(seed + 801);
        const brightCol = R.windowLit ? R.windowLit[2] : R.cloud[6];
        const midCol = R.cloud[6];
        const dimCol = R.cloud[5];

        const paintStar = (/** @type {number} */ sx, /** @type {number} */ sy, /** @type {boolean} */ allowPlus) => {
          if (cel.moon && Math.hypot(sx - moonX, sy - moonY) < 28) return;
          const bright = allowPlus && sRng() < 0.22;
          const med = !bright && sRng() < 0.45;
          L.brush({ z: 1.0, occ: 0, emis: bright ? 64 : 0, nx: 0, ny: 0 });
          if (bright && isNight) {
            L.rect(sx, sy, 2, 2, brightCol);
            L.rect(sx - 1, sy, 1, 1, midCol);
            L.rect(sx + 2, sy, 1, 1, midCol);
            L.rect(sx, sy - 1, 1, 1, midCol);
            L.rect(sx, sy + 2, 1, 1, midCol);
          } else if (med) {
            L.rect(sx, sy, 2, 2, midCol);
          } else {
            L.rect(sx, sy, 1, 1, dimCol);
          }
          placedStars.push({ x: sx, y: sy, bright: bright || med });
        };

        const zenithMaxY = Math.max(40, horizonY - 245);
        for (let i = 0; i < (cel.starCount || 0); i++) {
          const sx = 12 + Math.floor(sRng() * (L.w - 24));
          const sy = 10 + Math.floor(sRng() * Math.max(12, zenithMaxY - 12));
          paintStar(sx, sy, true);
        }

        const bandTopY = Math.max(24, horizonY - 248);
        const bandBotY = Math.max(bandTopY + 30, horizonY - (isNight ? 96 : 168));
        for (let i = 0; i < (cel.starLowCount || 0); i++) {
          const sx = 16 + Math.floor(sRng() * (L.w - 32));
          const sy = bandTopY + Math.floor(Math.pow(sRng(), 1.1) * (bandBotY - bandTopY));
          paintStar(sx, sy, isNight);
        }
        L.brush({ z: 1.0, occ: 0, emis: 0, nx: 0, ny: 0 });
      }

      if (cel.moon) {
        paintPixelMoon(L, moonX, moonY, 11, R);
      }

      const cloudMask = cel.stars ? new Uint8Array(L.w * L.h) : undefined;
      if (mood.id === 'day') paintDayClouds(L, cxMid, horizonY, R, seed, cloudMask);
      else if (mood.id === 'dawn') paintDawnClouds(L, cxMid, horizonY, R, seed, cloudMask);
      else if (mood.id === 'dusk') paintDuskClouds(L, cxMid, horizonY, R, seed, cloudMask);
      else paintNightClouds(L, cxMid, horizonY, R, seed, cloudMask);

      if (cloudMask && placedStars.length) {
        placedStars.forEach((st, idx) => {
          const ci = st.y * L.w + st.x;
          if (ci >= 0 && ci < cloudMask.length && cloudMask[ci] === 0) {
            state.starTwinkles.push({ x: st.x, y: st.y, phase: (idx * 0.29) % 1, bright: st.bright });
          }
        });
      }
    },
  };
}
