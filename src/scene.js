// @ts-check
/**
 * Multi-layer procedural Tokyo daytime cityscape ("aozora") with seamless 12 s loop.
 *
 * Art direction combining panoramic pulled-back 7-plane depth with saturated summer anime colors:
 *   sky     (z 1.00, p 0.05)  Turquoise-cerulean banded sky + chunky sunlit cream-over-aqua cumulus puffs + birds
 *   bg4     (z 0.93, p 0.25)  Farthest misty horizon mega-towers + slender red/white Tokyo Tower spire
 *   bg3     (z 0.84, p 0.44)  Dense far-mid glass & warm concrete skyscrapers + rooftop cranes & beacons
 *   bg2     (z 0.75, p 0.56)  Mixed-use mid-city towers, warm stucco flats, rooftop billboards & distant shuttle
 *   bg1     (z 0.66, p 0.75)  Vibrant mixed-use Japanese neighborhood blocks (awnings, vertical banners, balconies,
 *                             rooftop signs, guardrails) + high-contrast lime-to-emerald leafy cluster trees
 *   surface (z 0.30-0.56, p1) Pulled-back concrete viaduct, slender catenary masts, 5-car commuter train
 *   fore    (z 0.19, p 1.10)  Crisp dark steel overpass safety balustrade
 */
import {
  setFrame, bakeScene, layerStack, registerPalette, rampFrom, makeRng, valueNoise,
  shapeRect, shapePoly, formPlane, formRound, formBevel,
  patternOf, paintSurface, skyGradient, bakeRim, bakeOcclusion,
  castKeyShade, createWind, createLife, createField, createWarp, STEP, zToByte,
  Z, OCC_CAST, makeStyle, hexToLinear, cycle, pulse, loopParticles, loopWind,
  withUrlEnv,
} from '../engine/pixelcore.js';
import { getMood, buildMoodEnv, buildMoodPalette } from './moods.js';

export const LOOP_T = 16;

/**
 * Compute panoramic world dimensions and base camera anchor for any internal viewport [W, H].
 * @param {number} W @param {number} H
 */
export function computeWorldMetrics(W, H) {
  const WORLD_W = Math.max(W + 80, 780);
  const WORLD_H = Math.max(H + 28, 340);
  const baseCamX = Math.round((WORLD_W - W) / 2);
  const baseCamY = Math.max(0, WORLD_H - H - 8);
  return { WORLD_W, WORLD_H, baseCamX, baseCamY };
}

/**
 * Paint geometric straight-line anime pixel-art cumulus clouds:
 * built strictly from stacked horizontal, vertical, and 45°-chamfered octagonal blocks (no circles,
 * no blobby noise!) quantized to 2 px grid steps, with crisp rectilinear/45° sunlit upper-right
 * volumes stepping cleanly into cool shadow blocks (or moody moonlit silhouettes at night).
 * @param {any} pb
 * @param {Array<{ x: number, y: number, rx: number, ry: number, bevel?: number }>} blocks
 * @param {number[]} cloudRamp
 * @param {number} seed
 * @param {{ darkMode?: boolean, trackMask?: Uint8Array }} [opts]
 */
function paintCumulusCluster(pb, blocks, cloudRamp, seed = 1, opts = {}) {
  if (!blocks.length) return;
  const rng = makeRng(seed + 71);
  const darkMode = Boolean(opts.darkMode);
  const trackMask = opts.trackMask;
  /** @type {Array<{ x: number, y: number, rx: number, ry: number, bev: number }>} */
  const shapes = [];
  for (const b of blocks) {
    shapes.push({ x: b.x, y: b.y, rx: b.rx, ry: b.ry, bev: b.bevel ?? 0.72 });
    // Add crisp stepped rectilinear shoulder blocks (horizontal/vertical/45° only) to build rich pixel silhouettes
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

      // Sample along crisp upper-right sun axis: generous luminous sunlit cream (~75% of cloud)
      // with compact pale-aqua / cerulean shadow steps tucked cleanly on lower-left ledges!
      const sunNear = fieldAt(x + 8, y - 8);
      const sunFar  = fieldAt(x + 22, y - 18);
      const shade   = fieldAt(x - 4, y + 6);
      const deepSh  = fieldAt(x - 10, y + 10);

      let tone;
      if (darkMode) {
        // Atmospheric night clouds: deep indigo silhouettes with delicate silver-blue moonlit upper-right rims
        if (shade <= 0.04) {
          tone = cloudRamp[0];
        } else if (sunNear <= 0.14) {
          tone = cloudRamp[5];
        } else if (sunNear <= 0.28 || sunFar <= 0.18) {
          tone = cloudRamp[4];
        } else if (deepSh <= 0.14) {
          tone = cloudRamp[1];
        } else {
          tone = cloudRamp[2];
        }
      } else if (shade <= 0.02) {
        // Crisp cool underside ledge (thin grounded shadow line)
        tone = cloudRamp[1];
      } else if (deepSh <= 0.10 && sunNear > 0.16) {
        // Compact lower-left shadow block
        tone = cloudRamp[2];
      } else if (sunNear <= 0.16 || sunFar <= 0.18) {
        // Generous luminous sunlit upper-right volume (bright backdrop for dark building silhouettes!)
        tone = cloudRamp[6];
      } else if (sunFar <= 0.42) {
        // Warm sunlit mid-plane
        tone = cloudRamp[5];
      } else {
        // Inner cloud body
        tone = cloudRamp[3];
      }
      pb.rect(x, y, 2, 2, tone);
      if (trackMask) {
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const idx = (y + dy) * pb.w + (x + dx);
            if (idx >= 0 && idx < trackMask.length) trackMask[idx] = 1;
          }
        }
      }
    }
  }
}

/**
 * Paint sleek, meteorologically authentic pixel-art stratiform, altocumulus, or cirrus cloud bands:
 * sculpted on a crisp 2 px pixel grid with flat stratiform bases, gentle wind-undulated crests
 * (never rigid ruler-straight planks!), feathered wispy wing tips, and mood-specific directional light.
 * @param {any} pb
 * @param {Array<{ x: number, y: number, rx: number, ry: number, tailL?: number, tailR?: number, alt?: 'low'|'mid'|'high', moonlit?: boolean }>} bands
 * @param {number[]} cloudRamp
 * @param {number} seed
 * @param {{ style: 'dawn' | 'dusk' | 'night', trackMask?: Uint8Array }} opts
 */
function paintStratiformBand(pb, bands, cloudRamp, seed = 1, opts) {
  if (!bands.length) return;
  const rng = makeRng(seed + 131);
  const style = opts.style;
  const trackMask = opts.trackMask;

  /** @type {Array<{ x: number, y: number, rx: number, ry: number, alt: string, moonlit: boolean, phase: number }>} */
  const shapes = [];
  for (let bi = 0; bi < bands.length; bi++) {
    const b = bands[bi];
    const alt = b.alt || 'mid';
    const moonlit = Boolean(b.moonlit);
    const phase = rng() * Math.PI * 2;
    shapes.push({ x: b.x, y: b.y, rx: b.rx, ry: b.ry, alt, moonlit, phase });

    // Organic asymmetric crest swells along the span so even thin cirrus/stratus bands never look like straight rulers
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

    // Slender tapered horizontal wing filaments slightly stepped in y for natural wind-swept ends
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

  /** Elongated flat-bottomed stratiform pixel field with subtle wind undulation (breaks up ruler lines). */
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
        // Quiet nocturnal stratus & thin moonlit cirrus wisps (never loud blocks!)
        if (dn <= 0.02) {
          tone = cloudRamp[0];
        } else if (up <= 0.08 && sunR <= 0.16) {
          tone = here.moonlit ? cloudRamp[5] : cloudRamp[4];
        } else if (up <= 0.24) {
          tone = here.moonlit ? cloudRamp[4] : cloudRamp[3];
        } else if (shL <= 0.12) {
          tone = cloudRamp[1];
        } else {
          tone = cloudRamp[2];
        }
      } else if (style === 'dusk') {
        if (here.alt === 'high') {
          // High twilight clouds sit against dark cobalt sky: keep them quiet, atmospheric & low-contrast so the foreground city leads
          if (dn <= 0.10 || sunLowR <= 0.12) {
            tone = cloudRamp[4];
          } else if (sunR <= 0.24 || dn <= 0.26) {
            tone = cloudRamp[3];
          } else if (up <= 0.16 && shL <= 0.24) {
            tone = cloudRamp[1];
          } else {
            tone = cloudRamp[2];
          }
        } else {
          // Low/mid evening stratocumulus shelves: soft sunset warmth harmonizing with the horizon (restrained contrast, no blazing cream)
          if (dn <= 0.04 && shL <= 0.22) {
            tone = cloudRamp[2];
          } else if (sunR <= 0.14 || (up <= 0.08 && sunR <= 0.26)) {
            tone = cloudRamp[5];
          } else if (sunLowR <= 0.16 || sunR <= 0.34) {
            tone = cloudRamp[4];
          } else if (shL <= 0.14 || dn <= 0.12) {
            tone = cloudRamp[2];
          } else {
            tone = cloudRamp[3];
          }
        }
      } else {
        // Dawn: serene horizontal morning mist decks & sunlit rose-peach cirrus ribbons
        if (dn <= 0.02) {
          tone = cloudRamp[1];
        } else if (up <= 0.08 || sunR <= 0.14) {
          tone = cloudRamp[6];
        } else if (up <= 0.24 || sunR <= 0.36) {
          tone = cloudRamp[5];
        } else if (dn <= 0.14 && shL <= 0.22) {
          tone = cloudRamp[2];
        } else {
          tone = cloudRamp[3];
        }
      }

      pb.rect(x, y, 2, 2, tone);
      if (trackMask) {
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const idx = (y + dy) * pb.w + (x + dx);
            if (idx >= 0 && idx < trackMask.length) trackMask[idx] = 1;
          }
        }
      }
    }
  }
}

/**
 * Paint a crisp pixel-art crescent moon with a tight, ordered-dithered moonlight glow on the sky plane.
 * Uses a 4x4 Bayer threshold matrix so the faint corona steps smoothly into the night sky without solid rings.
 * @param {any} pb @param {number} cx @param {number} cy @param {number} r @param {any} R
 */
function paintPixelMoon(pb, cx, cy, r, R) {
  const cutX = cx - Math.round(r * 0.46);
  const cutY = cy - Math.round(r * 0.20);
  const cutR = r * 0.88;

  // Classic 4x4 Bayer ordered dither matrix normalized to (0, 1)
  const BAYER4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];

  // Tight, subtle ordered-dithered corona biased toward the lit crescent limb (no thick solid halo rings)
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

      // Bias glow intensity toward the lit lower-right crescent limb and fade cleanly to 0 at edge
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

  // Crisp waxing crescent body (clean dark sky inside the concave curve — zero fake full-disc ring)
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

/**
 * Paint a grounded, high-contrast clustered Japanese urban tree:
 * sturdy shaded trunk rooted all the way down to `groundY` (visible beneath the elevated viaduct),
 * deep indigo-teal underside shadow pockets, rich emerald leaf bunches, and popping sunlit
 * lime-yellow upper foliage clusters with crisp jagged 2 px pixel edges.
 * @param {any} pb @param {number} cx @param {number} crownBaseY @param {number} groundY
 * @param {number} w @param {number} h @param {number} z @param {any} R @param {number} seed
 */
function paintClusterTree(pb, cx, crownBaseY, groundY, w, h, z, R, seed) {
  const rng = makeRng(seed);
  const fol = R.foliage;
  const crownBot = crownBaseY;
  const crownTop = crownBaseY - h;
  const trunkTop = crownBot - Math.max(4, Math.round(h * 0.22));
  const trunkW = w >= 42 ? 5 : 4;
  const trunkLeft = cx - (trunkW >> 1);

  // Sturdy grounded bark trunk extending all the way from crown interior down to groundY
  for (let ty = trunkTop; ty <= groundY; ty++) {
    const flare = ty >= groundY - 5 ? 1 : 0;
    const lx = trunkLeft - flare;
    const tw = trunkW + flare * 2;
    pb.brush({ z: z + 0.002, occ: 0, nx: -0.45, ny: 0 });
    pb.rect(lx, ty, Math.max(2, tw - 1), 1, R.warmWall[0]);
    pb.brush({ z: z + 0.002, occ: 0, nx: 0.45, ny: -0.2 });
    pb.rect(lx + tw - 1, ty, 1, 1, R.warmWall[1]);
  }
  // Forked upper boughs reaching into the lower canopy
  pb.brush({ z: z + 0.001, occ: 0, nx: -0.3, ny: -0.2 });
  pb.line(cx - 1, trunkTop + 6, cx - Math.round(w * 0.16), trunkTop - 1, R.warmWall[0], 2);
  pb.line(cx + 1, trunkTop + 5, cx + Math.round(w * 0.16), trunkTop - 2, R.warmWall[1], 1);

  // Build overlapping irregular leafy sub-bunches (lower/left shaded -> upper/right bright lime)
  /** @type {Array<{ x: number, y: number, rx: number, ry: number, tier: number }>} */
  const bunches = [];
  const count = Math.max(7, Math.round((w * h) / 68));
  for (let i = 0; i < count; i++) {
    const u = (i / (count - 1)) * 2 - 1; // -1..+1 across width
    const arch = 1 - u * u * 0.65;
    const bx = cx + Math.round(u * (w * 0.42) + (rng() - 0.5) * 6);
    const by = Math.round(crownBot - arch * (crownBot - crownTop) * (0.35 + rng() * 0.65));
    const rx = Math.max(4, Math.round(w * (0.16 + rng() * 0.10)));
    const ry = Math.max(3, Math.round(h * (0.16 + rng() * 0.11)));
    const tier = (crownBot - by) / Math.max(1, crownBot - crownTop); // 0 bottom .. 1 top
    bunches.push({ x: bx, y: by, rx, ry, tier });
  }
  // Anchor crown crest + broad base wings so silhouette stays full and organic
  bunches.push({ x: cx, y: crownTop + Math.round(h * 0.28), rx: Math.round(w * 0.28), ry: Math.round(h * 0.24), tier: 0.92 });
  bunches.push({ x: cx - Math.round(w * 0.28), y: crownBot - Math.round(h * 0.22), rx: Math.round(w * 0.24), ry: Math.round(h * 0.22), tier: 0.35 });
  bunches.push({ x: cx + Math.round(w * 0.28), y: crownBot - Math.round(h * 0.26), rx: Math.round(w * 0.24), ry: Math.round(h * 0.22), tier: 0.55 });

  const x0 = Math.max(0, Math.floor(cx - w * 0.6) & ~1);
  const x1 = Math.min(pb.w - 2, Math.ceil(cx + w * 0.6));
  const y0 = Math.max(0, Math.floor(crownTop - 4) & ~1);
  const y1 = Math.min(pb.h - 2, Math.ceil(crownBot + 4));

  // Paint in 2x2 crisp pixel leaf clusters with jagged breakup and bold dark/emerald/lime tiers
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      let best = -1;
      let bestTier = 0;
      let bestDx = 0;
      let bestDy = 0;
      for (let i = 0; i < bunches.length; i++) {
        const b = bunches[i];
        const dx = (x + 1 - b.x) / b.rx;
        const dy = (y + 1 - b.y) / b.ry;
        const n = (valueNoise((x + seed) * 0.22, (y + seed) * 0.22, seed + i) - 0.5) * 0.48;
        const d = 1 - (dx * dx + dy * dy) + n;
        if (d > best) {
          best = d;
          bestTier = b.tier;
          bestDx = dx;
          bestDy = dy;
        }
      }
      if (best <= 0.08) continue;

      // Directional sunlight score (upper-right sun) + bunch height tier -> crisp 5-step anime foliage shading
      const litScore = bestTier * 0.65 + (bestDx * 0.32 - bestDy * 0.45) + (valueNoise(x * 0.16, y * 0.16, seed + 55) - 0.5) * 0.35;
      let toneIdx, nx, ny;
      if (litScore < 0.18 || (best < 0.22 && bestDy > 0.2)) {
        toneIdx = 0; nx = -0.45; ny = 0.65; // deep indigo-teal underside pocket
      } else if (litScore < 0.40) {
        toneIdx = 1; nx = -0.35; ny = 0.3;  // dark pine-emerald shadow
      } else if (litScore < 0.64) {
        toneIdx = 2; nx = 0.05; ny = -0.15; // rich emerald foliage body
      } else if (litScore < 0.86) {
        toneIdx = 3; nx = 0.35; ny = -0.45; // bright spring green
      } else {
        toneIdx = 4; nx = 0.55; ny = -0.65; // vivid sunlit lime-yellow leaf crest
      }
      pb.brush({ z, occ: 0, emis: 0, nx, ny });
      pb.rect(x, y, 2, 2, fol[toneIdx]);
    }
  }
}

/**
 * Paint grounded park undergrowth / hedges around tree bases at street level (visible under the viaduct).
 * @param {any} pb @param {number} cx @param {number} groundY @param {number} w @param {number} h
 * @param {number} z @param {any} R @param {number} seed
 */
function paintParkShrub(pb, cx, groundY, w, h, z, R, seed) {
  const fol = R.foliage;
  const x0 = Math.max(0, Math.floor(cx - w * 0.55) & ~1);
  const x1 = Math.min(pb.w - 2, Math.ceil(cx + w * 0.55));
  const y0 = Math.max(0, Math.floor(groundY - h - 2) & ~1);
  const y1 = Math.min(pb.h - 2, groundY);
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const dx = (x + 1 - cx) / Math.max(4, w * 0.5);
      const dy = (y + 1 - groundY) / Math.max(4, h);
      const n = (valueNoise((x + seed) * 0.24, (y + seed) * 0.24, seed + 19) - 0.5) * 0.42;
      const d = 1 - (dx * dx + dy * dy * 0.85) + n;
      if (d <= 0.10) continue;
      // Slightly cooler/shaded under the canopy & viaduct, with bright upper-right leaf highlights
      const tier = Math.max(0, Math.min(1, (groundY - y) / Math.max(1, h)));
      const lit = tier * 0.65 + dx * 0.25 + (valueNoise(x * 0.2, y * 0.2, seed + 7) - 0.5) * 0.3;
      const toneIdx = lit < 0.26 ? 0 : lit < 0.52 ? 1 : lit < 0.78 ? 2 : 3;
      pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: dx * 0.4, ny: -0.35 });
      pb.rect(x, y, 2, 2, fol[toneIdx]);
    }
  }
}

/**
 * Paint a protruding vertical Japanese shop banner/signboard on a building side.
 * @param {any} pb @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {number} z @param {number} bgCol @param {number} borderCol @param {number} glyphCol @param {number} seed
 * @param {number} [signEmis]
 */
function paintVerticalBanner(pb, x, y, w, h, z, bgCol, borderCol, glyphCol, seed, signEmis = 0) {
  const rng = makeRng(seed);
  // Crisp dark steel mounting brackets & frame
  pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0.35, ny: -0.2 });
  pb.rect(x - 1, y - 1, w + 2, h + 2, borderCol);
  pb.brush({ z: z - 0.004, occ: 0, emis: Math.round(signEmis * 0.55), nx: 0.35, ny: -0.2 });
  pb.rect(x, y, w, h, bgCol);
  // Crisp geometric 2px horizontal/vertical pixel glyph clusters (reads cleanly like stylized kanji signage)
  pb.brush({ z: z - 0.004, occ: 0, emis: signEmis, nx: 0.35, ny: -0.2 });
  for (let gy = y + 2; gy <= y + h - 4; gy += 4) {
    const gw = Math.max(2, w - 2);
    const kind = Math.floor(rng() * 3);
    if (kind === 0) {
      pb.rect(x + 1, gy, gw, 2, glyphCol);
    } else if (kind === 1) {
      pb.rect(x + 1, gy, Math.max(2, gw - 1), 1, glyphCol);
      pb.rect(x + 2, gy + 1, Math.max(1, gw - 2), 2, glyphCol);
    } else {
      pb.rect(x + 1, gy, 2, 2, glyphCol);
      if (gw >= 4) pb.rect(x + w - 3, gy + 1, 2, 1, glyphCol);
    }
  }
  pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0.35, ny: -0.2 });
}

/**
 * Paint a 3D rooftop steel-frame billboard sign with a bold geometric diamond/stripe motif.
 * @param {any} pb @param {number} x @param {number} roofY @param {number} w @param {number} h
 * @param {number} z @param {any} R @param {'red'|'blue'|'gold'} theme @param {number} [signEmis]
 */
function paintRooftopBillboard(pb, x, roofY, w, h, z, R, theme, signEmis = 0) {
  const stiltH = 5;
  const topY = roofY - stiltH - h;
  const sideW = Math.max(3, Math.round(w * 0.28));
  const frontW = w - sideW;

  // Open steel lattice truss legs supporting the rooftop billboard
  pb.brush({ z: z - 0.002, occ: 0, emis: 0, nx: 0.2, ny: -0.2 });
  pb.rect(x + 1, roofY - stiltH, 2, stiltH + 1, R.steel[1]);
  pb.rect(x + w - 3, roofY - stiltH, 2, stiltH + 1, R.steel[1]);
  pb.rect(x + 1, roofY - 3, w - 2, 1, R.steel[2]);
  pb.line(x + 2, roofY - stiltH, x + w - 3, roofY, R.steel[1], 1);

  const bgFront = theme === 'red' ? R.towerRed[2] : theme === 'blue' ? R.stripe[1] : R.signal[1];
  const bgSide = theme === 'red' ? R.towerRed[1] : theme === 'blue' ? R.stripe[0] : R.warmWall[2];
  const accent = theme === 'red' ? R.signal[1] : theme === 'blue' ? R.signal[3] : R.towerRed[2];

  // Shaded side face + sunlit/backlit front face
  pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: -0.6, ny: 0 });
  pb.rect(x, topY, sideW, h, bgSide);
  pb.brush({ z: z - 0.004, occ: 0, emis: Math.round(signEmis * 0.45), nx: 0.35, ny: -0.25 });
  pb.rect(x + sideW, topY, frontW, h, bgFront);
  // Crisp outer top highlight lip
  pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0.35, ny: -0.25 });
  pb.rect(x, topY, w, 1, R.signal[3]);

  // Bold geometric graphic motif (diamond or dual stripe emblem)
  pb.brush({ z: z - 0.004, occ: 0, emis: signEmis, nx: 0.35, ny: -0.25 });
  const cx = x + sideW + (frontW >> 1);
  const cy = topY + (h >> 1);
  if (frontW >= 10 && h >= 10) {
    pb.rect(cx - 2, cy - 3, 4, 2, accent);
    pb.rect(cx - 3, cy - 1, 6, 2, accent);
    pb.rect(cx - 2, cy + 1, 4, 2, accent);
  } else {
    pb.rect(x + sideW + 2, cy - 1, Math.max(2, frontW - 4), 2, accent);
  }
  pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0.35, ny: -0.25 });
}

/**
 * Paint a two-sided 3D Tokyo skyscraper OR mixed-use neighborhood building.
 * Supports commercial glass towers, cream/mint-tiled shop-apartments, warm terracotta flats,
 * awnings, rooftop safety guardrails, vertical banners, rooftop billboards, and water tanks.
 * @param {any} pb
 * @param {{ x: number, baseY: number, w: number, h: number, z: number, ramp: number[], body: number,
 *   sideShare?: number, pattern?: 'panels'|'courses'|'none', cell?: number, detail?: number,
 *   gloss?: number, seed: number, roofStyle?: 'flat'|'setback'|'slant'|'spire'|'penthouse'|'mixed',
 *   balcony?: boolean, tank?: boolean, antenna?: boolean, windowScale?: 'tiny'|'small'|'med',
 *   mixedUse?: boolean, awning?: 'red'|'gold'|null, banner?: 'red'|'blue'|'green'|'gold'|null,
 *   billboard?: 'red'|'blue'|'gold'|null, railingColor?: number|null, fasciaColor?: number|null,
 *   litShare?: number, windowEmis?: number, R?: any }} o
 */
function paintTower(pb, o) {
  const { x, baseY, w, h, z, ramp, body, seed } = o;
  const topY = baseY - h;
  const sideShare = o.sideShare ?? 0.28;
  const sideW = Math.max(2, Math.round(w * sideShare));
  const frontW = Math.max(3, w - sideW);
  const detail = o.detail ?? 1;
  const cell = o.cell ?? 5;
  const litShare = o.litShare ?? 0;
  const windowEmis = o.windowEmis ?? 0;
  const signEmis = windowEmis > 0 ? Math.round(windowEmis * 0.72) : 0;
  const litPalette = o.R?.windowLit || [0xffda78, 0xff9e44, 0xfff0c4, 0x84dcff];
  /** Pick a realistic warm tungsten / amber / ivory / occasional cool-cyan office light tone. */
  const pickLitColor = (/** @type {() => number} */ rfn) => {
    const p = rfn();
    return p < 0.50 ? litPalette[0] : p < 0.72 ? litPalette[1] : p < 0.88 ? litPalette[2] : litPalette[3];
  };
  const patKind = o.pattern ?? 'panels';
  const pat = detail >= 0.45 && patKind !== 'none'
    ? patternOf(patKind, { cell, jitter: 0.04, relief: detail > 0.7 ? 2 : 1, seed })
    : undefined;

  const matBase = {
    ramp,
    body,
    pattern: pat,
    detail,
    seed,
    occ: 0,
    ...(o.gloss ? { light: { gloss: o.gloss } } : {}),
  };

  // Left shaded side
  paintSurface(
    pb,
    shapeRect(x, topY, sideW, h),
    formPlane({ origin: [x, topY], yaw: 58, pitch: 0 }),
    { ...matBase, body: Math.max(1, body - 1) },
    { z: z + 0.003, origin: [x, topY] },
  );

  // Right sunlit front face
  const frontX = x + sideW;
  paintSurface(
    pb,
    shapeRect(frontX, topY, frontW, h),
    formPlane({ origin: [frontX, topY], yaw: -24, pitch: 0 }),
    matBase,
    { z, origin: [frontX, topY] },
  );

  // Crisp roof cornice / parapet cap
  const capH = detail > 0.65 ? 2 : 1;
  const capShape = shapeRect(x, topY, w, capH);
  paintSurface(
    pb,
    capShape,
    formBevel(capShape, { width: 1, profile: 'bevel' }),
    { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
    { z: z - 0.003, origin: [x, topY] },
  );

  // Scale-appropriate windows & mixed-use architectural bays
  const wScale = o.windowScale ?? (detail > 0.78 ? 'med' : detail > 0.52 ? 'small' : 'tiny');
  if (frontW >= 7 && h >= 14 && detail >= 0.36) {
    const rng = makeRng(seed + 101);
    pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });

    if (o.mixedUse && wScale === 'med' && frontW >= 14) {
      // Mixed-use Japanese low/mid-rise facade: wide picture windows, recessed veranda floors, vibrant balcony rails
      const floorH = 10;
      let floorIdx = 0;
      for (let fy = topY + capH + 3; fy < baseY - 12; fy += floorH) {
        // Dark recessed interior band with crisp sunlit glass mullions
        pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
        pb.rect(frontX + 2, fy, frontW - 4, 5, o.R ? o.R.windowDk[0] : ramp[0]);
        pb.rect(frontX + 2, fy, frontW - 4, 1, o.R ? o.R.windowDk[3] : ramp[Math.min(ramp.length - 1, body + 2)]);
        // Glowing interior room panes at dawn / dusk / night
        if (litShare > 0 && windowEmis > 0) {
          for (let rx = frontX + 2; rx < x + w - 4; rx += 6) {
            const rw = Math.min(5, x + w - 2 - rx);
            if (rw >= 3 && rng() < litShare * 1.05) {
              const lc = pickLitColor(rng);
              pb.brush({ z: z - 0.002, occ: 0, emis: windowEmis, nx: 0.28, ny: -0.22 });
              pb.rect(rx + 1, fy + 1, Math.max(2, rw - 1), 3, lc);
            }
          }
          pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
        }
        // Vertical window frame mullions
        for (let mx = frontX + 6; mx < x + w - 4; mx += 6) {
          pb.rect(mx, fy, 1, 5, ramp[Math.min(ramp.length - 1, body + 1)]);
        }
        // Colored balcony safety rail or horizontal concrete spandrel ledge
        if (floorIdx === 0 && o.railingColor) {
          pb.rect(frontX + 2, fy + 4, frontW - 4, 1, o.railingColor);
          for (let rx = frontX + 3; rx < x + w - 3; rx += 3) {
            pb.rect(rx, fy + 4, 1, 3, o.railingColor);
          }
        } else {
          pb.rect(frontX + 1, fy + 6, frontW - 2, 2, ramp[Math.min(ramp.length - 1, body + 1)]);
        }
        floorIdx++;
      }
      // Vibrant horizontal shop fascia header & striped awning along lower mixed-use facade!
      const fasciaY = Math.min(baseY - 14, topY + h - 18);
      if (o.fasciaColor && fasciaY > topY + 10) {
        pb.brush({ z: z - 0.003, occ: 0, emis: Math.round(signEmis * 0.45), nx: 0.35, ny: -0.2 });
        pb.rect(frontX, fasciaY, frontW, 5, o.fasciaColor);
        pb.brush({ z: z - 0.003, occ: 0, emis: signEmis, nx: 0.35, ny: -0.2 });
        pb.rect(frontX + 2, fasciaY + 2, Math.max(4, Math.round(frontW * 0.45)), 2, o.R ? o.R.signal[3] : ramp[ramp.length - 1]);
        pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: 0.35, ny: -0.2 });
      }
      if (o.awning && o.R && fasciaY > topY + 10) {
        const awY = fasciaY + 5;
        const awCol = o.awning === 'red' ? o.R.towerRed[2] : o.R.signal[1];
        const awWhite = o.R.signal[3];
        pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0.2, ny: -0.6 });
        for (let ax = frontX; ax < x + w; ax += 4) {
          const sw = Math.min(2, x + w - ax);
          pb.rect(ax, awY, sw, 3, awCol);
          if (ax + 2 < x + w) pb.rect(ax + 2, awY, Math.min(2, x + w - ax - 2), 3, awWhite);
        }
      }
    } else {
      const stepY = wScale === 'med' ? 5 : 4;
      const stepX = wScale === 'med' ? 4 : 3;
      const winH = 2;
      const winW = 2;

      for (let wy = topY + capH + 2; wy < baseY - 5; wy += stepY) {
        const floorLitBias = litShare > 0 ? (rng() < 0.42 ? 1.45 : 0.45) : 0;
        if (o.balcony && wScale === 'med') {
          pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
          pb.rect(frontX + 2, wy, Math.max(2, frontW - 4), 2, ramp[Math.max(0, body - 2)]);
          if (litShare > 0 && windowEmis > 0 && frontW >= 8) {
            for (let rx = frontX + 2; rx < x + w - 4; rx += 6) {
              if (rng() < litShare * floorLitBias) {
                pb.brush({ z: z - 0.002, occ: 0, emis: windowEmis, nx: 0.28, ny: -0.22 });
                pb.rect(rx, wy, Math.min(4, x + w - 2 - rx), 2, pickLitColor(rng));
              }
            }
            pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
          }
          pb.rect(frontX + 2, wy + 2, Math.max(2, frontW - 4), 1, ramp[Math.min(ramp.length - 1, body + 1)]);
        } else if (wScale === 'tiny') {
          if (litShare > 0 && windowEmis > 0) {
            // Distant horizon skyscrapers: crisp lit office floor bands & clusters!
            if (rng() < litShare * 0.72) {
              const segW = Math.max(2, Math.round((frontW - 2) * (0.35 + rng() * 0.55)));
              const segX = frontX + 1 + Math.floor(rng() * Math.max(1, (frontW - 2) - segW + 1));
              pb.brush({ z: z - 0.002, occ: 0, emis: Math.round(windowEmis * 0.88), nx: 0.28, ny: -0.22 });
              pb.rect(segX, wy, segW, 2, pickLitColor(rng));
              pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
            } else if (rng() > 0.35) {
              pb.rect(frontX + 1, wy, Math.max(2, frontW - 2), 2, ramp[Math.max(0, body - 1)]);
            }
          } else if (rng() > 0.28) {
            const litBand = rng() < 0.18;
            pb.rect(
              frontX + 1,
              wy,
              Math.max(2, frontW - 2),
              2,
              litBand ? ramp[Math.min(ramp.length - 1, body + 2)] : ramp[Math.max(0, body - 1)],
            );
          }
        } else {
          // Coherent office-floor lighting runs so night skyscrapers read like real Tokyo towers (not random noise)
          let runLit = false;
          let runCol = litPalette[0];
          for (let wx = frontX + 1; wx < x + w - winW; wx += stepX) {
            const r = rng();
            if (litShare > 0 && windowEmis > 0) {
              const stayLit = runLit && rng() < 0.55;
              const startLit = !runLit && r < litShare * floorLitBias * 0.75;
              if (stayLit || startLit) {
                if (!runLit) runCol = pickLitColor(rng);
                runLit = true;
                pb.brush({ z: z - 0.002, occ: 0, emis: windowEmis, nx: 0.28, ny: -0.22 });
                pb.rect(wx, wy, winW, winH, runCol);
                pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
                continue;
              }
              runLit = false;
            }
            if (r < 0.12) continue;
            const tone = r < 0.26
              ? ramp[Math.min(ramp.length - 1, body + 2)]
              : ramp[Math.max(0, body - 2)];
            pb.rect(wx, wy, winW, winH, tone);
          }
        }
      }
    }

    // Subtle shaded window slits on left flank (with sparse warm lit windows at dusk/night)
    if (sideW >= 5 && wScale !== 'tiny') {
      const syStep = o.mixedUse ? 8 : (wScale === 'med' ? 5 : 4);
      for (let wy = topY + capH + 3; wy < baseY - 5; wy += syStep) {
        if (litShare > 0 && windowEmis > 0 && rng() < litShare * 0.42) {
          pb.brush({ z: z + 0.001, occ: 0, emis: Math.round(windowEmis * 0.85), nx: -0.7, ny: 0 });
          pb.rect(x + 1, wy, Math.max(2, sideW - 2), 2, pickLitColor(rng));
        } else {
          pb.brush({ z: z + 0.002, occ: 0, emis: 0, nx: -0.7, ny: 0 });
          pb.rect(x + 1, wy, Math.max(2, sideW - 2), 2, ramp[Math.max(0, body - 3)]);
        }
      }
      pb.brush({ z: z + 0.002, occ: 0, emis: 0, nx: -0.7, ny: 0 });
    }
  }

  // Varied Tokyo skyscraper crowns & mixed-use rooftops
  const roof = o.roofStyle ?? 'flat';
  if (roof === 'setback' && w >= 14) {
    const sw = Math.round(w * 0.62);
    const sh = Math.max(8, Math.round(h * 0.20));
    const sx = x + Math.round((w - sw) * 0.52);
    paintTower(pb, {
      x: sx, baseY: topY + 1, w: sw, h: sh, z: z - 0.002, ramp, body,
      sideShare: 0.30, pattern: patKind, cell, detail, gloss: o.gloss,
      seed: seed + 17, roofStyle: 'penthouse', windowScale: wScale, litShare, windowEmis, R: o.R,
    });
  } else if (roof === 'spire' && w >= 12) {
    const sw = Math.round(w * 0.56);
    const sh = Math.max(10, Math.round(h * 0.22));
    const sx = x + Math.round((w - sw) * 0.5);
    paintTower(pb, {
      x: sx, baseY: topY + 1, w: sw, h: sh, z: z - 0.002, ramp, body,
      sideShare: 0.30, pattern: patKind, cell, detail, gloss: o.gloss,
      seed: seed + 23, roofStyle: 'flat', windowScale: wScale, litShare, windowEmis, R: o.R,
    });
    const cw = Math.max(5, Math.round(sw * 0.44));
    const ch = Math.max(6, Math.round(sh * 0.48));
    const cx = sx + Math.round((sw - cw) * 0.5);
    paintSurface(
      pb,
      shapeRect(cx, topY - sh - ch + 1, cw, ch),
      formRound({ of: 'cylinder', box: [cx, topY - sh - ch + 1, cw, ch] }),
      { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
      { z: z - 0.003 },
    );
    pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: 0.3, ny: -0.6 });
    pb.rect(cx + (cw >> 1), topY - sh - ch - 11, 2, 12, ramp[Math.min(ramp.length - 1, body + 1)]);
  } else if (roof === 'slant' && w >= 12) {
    const slantH = Math.max(5, Math.round(w * 0.34));
    const poly = shapePoly([[x, topY + 1], [x + w, topY + 1], [x + w, topY - slantH]]);
    paintSurface(
      pb,
      poly,
      formPlane({ origin: [x, topY - slantH], yaw: -18, pitch: 28 }),
      { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
      { z: z - 0.003 },
    );
  } else if (roof === 'penthouse' && w >= 12) {
    const pw = Math.max(5, Math.round(w * 0.36));
    const ph = Math.max(4, Math.round(w * 0.20));
    const px = x + Math.round(w * 0.42);
    paintSurface(
      pb,
      shapeRect(px, topY - ph + 1, pw, ph),
      formPlane({ origin: [px, topY - ph], yaw: -22, pitch: 0 }),
      { ramp, body, occ: 0 },
      { z: z - 0.002 },
    );
    paintSurface(
      pb,
      shapeRect(px, topY - ph + 1, Math.max(2, Math.round(pw * 0.34)), ph),
      formPlane({ origin: [px, topY - ph], yaw: 58, pitch: 0 }),
      { ramp, body: Math.max(1, body - 1), occ: 0 },
      { z: z - 0.001 },
    );
  } else if (roof === 'mixed' && w >= 18 && o.R) {
    // Mixed-use Japanese rooftop fence, AC condenser boxes, and tiny utility posts
    pb.brush({ z: z - 0.002, occ: 0, nx: 0.2, ny: -0.4 });
    pb.rect(x + 2, topY - 4, w - 4, 1, o.R.steel[2]);
    for (let rx = x + 3; rx < x + w - 3; rx += 5) {
      pb.rect(rx, topY - 4, 1, 4, o.R.steel[1]);
    }
    // Pair of rooftop AC boxes
    pb.rect(x + 5, topY - 4, 5, 4, o.R.concrete[4]);
    pb.rect(x + 12, topY - 3, 4, 3, o.R.concrete[3]);
  }

  // Slender rooftop antenna mast
  if (o.antenna && w >= 10) {
    const ax = x + Math.round(w * 0.62);
    const ah = 8 + (seed % 7);
    pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: 0.3, ny: -0.5 });
    pb.rect(ax, topY - ah, 2, ah + 1, ramp[Math.min(ramp.length - 1, body + 1)]);
  }

  // Rooftop cylindrical water tank
  if (o.tank && w >= 16) {
    const tw = 6, th = 5;
    const tx = x + Math.round(w * 0.22);
    const ty = topY - th - 2;
    pb.brush({ z: z - 0.002, occ: 0, nx: 0, ny: 0 });
    pb.rect(tx + 1, topY - 2, 2, 2, ramp[1]);
    pb.rect(tx + tw - 3, topY - 2, 2, 2, ramp[1]);
    paintSurface(
      pb,
      shapeRect(tx, ty, tw, th),
      formRound({ of: 'cylinder', box: [tx, ty, tw, th], bands: 3 }),
      { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
      { z: z - 0.003 },
    );
  }

  // 3D rooftop billboard sign on steel frame
  if (o.billboard && o.R && w >= 20) {
    const bw = Math.min(18, Math.max(12, Math.round(w * 0.45)));
    const bh = 11;
    const bx = x + Math.round((w - bw) * 0.55);
    paintRooftopBillboard(pb, bx, topY, bw, bh, z - 0.003, o.R, o.billboard, signEmis);
  }

  // Protruding vertical Japanese signboard/banner on facade edge
  if (o.banner && o.R && h >= 22) {
    const bw = 5;
    const bh = Math.min(20, Math.max(12, Math.round(h * 0.42)));
    const bx = x + w - 3;
    const by = topY + capH + 4;
    const bgCol = o.banner === 'red' ? o.R.towerRed[2]
      : o.banner === 'blue' ? o.R.signal[4]
      : o.banner === 'green' ? o.R.foliage[2]
      : o.R.signal[1];
    const glyphCol = o.banner === 'gold' ? o.R.steel[0] : o.R.signal[3];
    paintVerticalBanner(pb, bx, by, bw, bh, z - 0.004, bgCol, o.R.steel[0], glyphCol, seed + 88, signEmis);
  }
}

/**
 * Paint a tapered Tokyo-Tower-inspired red-and-white lattice communications spire on bg4.
 * Supports iconic warm amber-orange landmark illumination at dusk and night.
 * @param {any} pb @param {number} cx @param {number} baseY @param {number} h @param {number} z @param {any} R @param {number} [glowEmis]
 */
function paintTokyoSpire(pb, cx, baseY, h, z, R, glowEmis = 0) {
  const topY = baseY - h;
  const red = R.towerRed;
  const white = R.train;
  const litAccent = R.windowLit ? R.windowLit[1] : 0xffa448;
  const deckGlow = R.windowLit ? R.windowLit[0] : 0xffda78;

  pb.brush({ z, occ: 0, emis: 0 });
  for (let row = 0; row < h; row++) {
    const u = row / h;
    const y = topY + row;
    let halfW;
    if (u < 0.24) {
      halfW = 1;
    } else {
      const t = (u - 0.24) / 0.76;
      halfW = Math.max(2, Math.round(1.5 + 13 * Math.pow(t, 1.85)));
    }

    const band = Math.floor(u * 7);
    const isRed = band % 2 === 1;
    const ramp = isRed ? red : white;
    const litTone = ramp[Math.min(ramp.length - 1, isRed ? 3 : 4)];
    const midTone = ramp[Math.min(ramp.length - 1, isRed ? 2 : 3)];
    const shadeTone = ramp[Math.max(0, isRed ? 1 : 2)];
    const frameEmis = glowEmis > 0 && u >= 0.24 && u < 0.86 ? Math.round(glowEmis * (isRed ? 0.55 : 0.35)) : 0;

    if (u < 0.24) {
      // Keep slender top antenna spire crisp structural steel/red-white (no lightsaber glare!)
      pb.brush({ z, occ: 0, emis: 0, nx: 0.4, ny: -0.4 });
      pb.rect(cx - 1, y, 2, 1, isRed ? red[2] : white[2]);
    } else {
      const legW = Math.max(2, Math.round(halfW * 0.28));
      pb.brush({ z, occ: 0, emis: Math.round(frameEmis * 0.6), nx: -0.65, ny: -0.2 });
      pb.rect(cx - halfW, y, legW, 1, shadeTone);
      pb.brush({ z, occ: 0, emis: frameEmis, nx: 0.65, ny: -0.35 });
      pb.rect(cx + halfW - legW, y, legW, 1, glowEmis > 80 && row % 3 === 0 ? litAccent : litTone);

      if (u < 0.86) {
        const phase = row % 5;
        const span = Math.max(0, halfW - legW);
        if (phase === 0 || phase === 2) {
          const trussEmis = glowEmis > 0 && phase === 0 ? Math.round(glowEmis * 0.78) : frameEmis;
          pb.brush({ z: z + 0.002, occ: 0, emis: trussEmis, nx: 0.1, ny: -0.2 });
          pb.rect(cx - span, y, span * 2, 1, glowEmis > 80 && phase === 0 ? litAccent : midTone);
        } else if (span >= 3) {
          const dx = Math.round((phase / 5) * span);
          pb.brush({ z: z + 0.002, occ: 0, emis: frameEmis, nx: 0.2, ny: -0.2 });
          pb.rect(cx - dx - 1, y, 2, 1, midTone);
          pb.rect(cx + dx - 1, y, 2, 1, litTone);
        }
      }
    }
  }

  const deck1Y = topY + Math.round(h * 0.36);
  const deck2Y = topY + Math.round(h * 0.58);
  for (const [dy, dw, dh] of [[deck1Y, 8, 4], [deck2Y, 14, 6]]) {
    paintSurface(
      pb,
      shapeRect(cx - (dw >> 1), dy, dw, dh),
      formBevel(shapeRect(cx - (dw >> 1), dy, dw, dh), { width: 1, profile: 'bevel' }),
      { ramp: white, body: 3, occ: 0 },
      { z: z - 0.003 },
    );
    pb.brush({ z: z - 0.004, occ: 0, emis: glowEmis > 0 ? Math.min(126, Math.round(glowEmis * 1.05)) : 0, nx: 0.3, ny: -0.2 });
    pb.rect(cx - (dw >> 1) + 2, dy + 2, dw - 4, Math.max(2, dh - 4), glowEmis > 0 ? deckGlow : R.windowDk[1]);
  }
  pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0, ny: 0 });

  return [cx, topY];
}

/**
 * Create the complete 7-plane pulled-back pixelcore Tokyo cityscape for any viewport [W, H] and mood.
 * @param {{ W: number, H: number, moodId?: string, seed?: number, interactive?: boolean, panoramic?: boolean }} opts
 */
export function createCityScene({ W, H, moodId = 'day', seed = 7, interactive = true, panoramic = false }) {
  setFrame(W, H);
  const mood = getMood(moodId);
  const metrics = panoramic
    ? { WORLD_W: W, WORLD_H: H, baseCamX: 0, baseCamY: 0 }
    : computeWorldMetrics(W, H);
  const { WORLD_W, WORLD_H, baseCamX, baseCamY } = metrics;

  const stack = layerStack({
    planes: [
      { name: 'bg1',   z: 0.68 },
      { name: 'trees', z: 0.74 },
      { name: 'bg2',   z: 0.80 },
      { name: 'bg3',   z: 0.86 },
      { name: 'bg4',   z: 0.92 },
    ],
    near: [{ name: 'fore', z: 0.19, parallax: 1.1 }],
    sky: true,
    haze: mood.haze,
    light: false,
  });

  const envBase = buildMoodEnv(mood, stack, LOOP_T);
  const ENV = withUrlEnv(envBase);
  const paletteColors = buildMoodPalette(mood, ENV, stack);
  const paletteName = `mood_${mood.id}`;
  registerPalette(paletteName, paletteColors);

  const R = mood.ramps;
  const skyRamp = rampFrom(mood.skyStops, mood.skyBandCount);

  const GROUND_Y = WORLD_H - 10;
  const RAIL_Y = GROUND_Y - 40;
  const VIADUCT_TOP = RAIL_Y - 1;

  const atLayer = (/** @type {string} */ layerName, /** @type {number} */ dxFromCenter, /** @type {number} */ dyFromBottom) => {
    const def = stack.layers.find((l) => l.name === layerName);
    const p = def ? def.parallax : 1;
    const sx = W / 2 + dxFromCenter;
    const sy = H - dyFromBottom;
    return [Math.round(baseCamX * p + sx), Math.round(baseCamY * p + sy)];
  };

  /** @type {{ x: number, y: number, layer: 'bg4'|'bg3', phase: number, freq: number }[]} */
  let beacons = [];
  /** @type {{ x: number, y: number, phase: number }[]} */
  let glintsBg3 = [];
  /** @type {{ x: number, y: number, w: number, h: number }[]} */
  let treeBoxes = [];
  /** @type {{ x: number, y: number }[]} */
  let steamVentsBg1 = [];
  /** @type {{ x: number, y: number, phase: number, bright: boolean }[]} */
  let starTwinkles = [];

  const litShare = mood.activity.litWindowShare ?? 0;
  const winEmis = mood.activity.windowEmis ?? 0;
  const rimCol = mood.rimColor ?? 0xfff8dc;
  const rimScale = mood.rimScale ?? 1.0;
  const isNight = mood.id === 'night';

  // Coordinated pocket-park / green-avenue groves sitting on the dedicated `trees` layer
  // between `bg2` and `bg1`. `bg1` opens natural street/park clearings around these slots so
  // tree crowns rise between buildings above the viaduct while grounded trunks & park hedges
  // remain clearly visible beneath the railway piers!
  const treeSpecs = [
    { dx: -578, w: 42, h: 32, clearW: 26 },
    { dx: -478, w: 38, h: 29, clearW: 22 },
    { dx: -380, w: 46, h: 35, clearW: 28 },
    { dx: -284, w: 40, h: 31, clearW: 24 },
    { dx: -178, w: 44, h: 34, clearW: 26 },
    { dx: -80,  w: 46, h: 36, clearW: 28 },
    { dx: 18,   w: 38, h: 28, clearW: 22 },
    { dx: 108,  w: 44, h: 34, clearW: 26 },
    { dx: 204,  w: 46, h: 35, clearW: 28 },
    { dx: 304,  w: 40, h: 30, clearW: 24 },
    { dx: 402,  w: 44, h: 34, clearW: 26 },
    { dx: 500,  w: 42, h: 32, clearW: 24 },
    { dx: 590,  w: 38, h: 29, clearW: 22 },
  ];
  /** @type {number[]} */
  let mastXs = [];
  let signalPos = [0, 0];
  let farBridgeY = 0;

  const stages = [
    // 1. SKY: mood-tuned banded sky + celestial moon/stars (night/twilight) + sculpted cumulus towers!
    {
      name: 'sky',
      paint(ctx) {
        const L = ctx.layers.sky;
        const [, horizonY] = atLayer('sky', 0, 44);
        starTwinkles = [];

        // Upper-altitude zenith sky gradient above the canonical 270p horizon band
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

        // Main banded mood sky anchored to the horizon
        const mainH = Math.max(120, L.h - gradTop);
        const sg = mood.skyGlow || { xFrac: 0.72, yOff: 130, rFrac: 0.65, steps: 2 };
        skyGradient(L, 0, gradTop, L.w, mainH, skyRamp, {
          seam: 2,
          warp: 3,
          warpFreq: 0.005,
          curve: 1.12,
          seed: seed + 11,
          glow: { x: L.w * sg.xFrac, y: Math.max(gradTop + 20, horizonY - sg.yOff), r: Math.max(110, mainH * sg.rFrac), steps: sg.steps },
        });

        // Paint crisp pixel crescent moon & sparse deterministic stars BEFORE clouds so clouds naturally occlude them
        const cel = mood.celestial || {};
        const cxMidSky = Math.round(L.w * 0.5);
        const moonX = typeof cel.moonDx === 'number'
          ? cxMidSky + cel.moonDx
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

          // Upper zenith star field (visible on 1440p & tall portrait displays)
          const zenithMaxY = Math.max(40, horizonY - 245);
          for (let i = 0; i < (cel.starCount || 0); i++) {
            const sx = 12 + Math.floor(sRng() * (L.w - 24));
            const sy = 10 + Math.floor(sRng() * Math.max(12, zenithMaxY - 12));
            paintStar(sx, sy, true);
          }

          // Canonical desktop sky band stars (visible on 720p/1080p/1440p desktop right above the skyline!)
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
        const cxMid = Math.round(L.w * 0.5);

        if (mood.id === 'day') {
          // DAY: towering convective summer anime cumulus / cumulonimbus (unchanged baseline!)
          const cloudOpts = { darkMode: false, trackMask: cloudMask };
          const cloudTowers = [
            // Outer-left wing (visible on 2560x1440 & ultrawide)
            [
              { x: cxMid - 560, y: horizonY - 88, rx: 48, ry: 34 },
              { x: cxMid - 518, y: horizonY - 122, rx: 38, ry: 32 },
              { x: cxMid - 472, y: horizonY - 92, rx: 44, ry: 28 },
              { x: cxMid - 432, y: horizonY - 68, rx: 36, ry: 22 },
            ],
            // Far-left towering cumulonimbus
            [
              { x: cxMid - 340, y: horizonY - 74, rx: 46, ry: 30 },
              { x: cxMid - 310, y: horizonY - 102, rx: 34, ry: 28 },
              { x: cxMid - 274, y: horizonY - 82, rx: 38, ry: 26 },
              { x: cxMid - 244, y: horizonY - 62, rx: 32, ry: 22 },
            ],
            // Left-mid summer cumulus rising behind the left skyscrapers
            [
              { x: cxMid - 186, y: horizonY - 68, rx: 44, ry: 26 },
              { x: cxMid - 156, y: horizonY - 96, rx: 30, ry: 26 },
              { x: cxMid - 122, y: horizonY - 78, rx: 34, ry: 24 },
              { x: cxMid - 92,  y: horizonY - 56, rx: 28, ry: 18 },
            ],
            // Center low sunlit horizon bank framing the Tokyo Tower vista cleanly
            [
              { x: cxMid - 28,  y: horizonY - 56, rx: 40, ry: 22 },
              { x: cxMid + 14,  y: horizonY - 78, rx: 32, ry: 26 },
              { x: cxMid + 48,  y: horizonY - 62, rx: 36, ry: 22 },
              { x: cxMid + 84,  y: horizonY - 86, rx: 26, ry: 24 },
            ],
            // Hero right towering cumulonimbus (bold sunlit summer anime mountain of clouds!)
            [
              { x: cxMid + 138, y: horizonY - 76, rx: 48, ry: 30 },
              { x: cxMid + 178, y: horizonY - 118, rx: 40, ry: 36 },
              { x: cxMid + 218, y: horizonY - 144, rx: 34, ry: 32 },
              { x: cxMid + 250, y: horizonY - 110, rx: 42, ry: 32 },
              { x: cxMid + 286, y: horizonY - 84, rx: 44, ry: 28 },
              { x: cxMid + 114, y: horizonY - 54, rx: 34, ry: 20 },
            ],
            // Far-right towering cumulus
            [
              { x: cxMid + 344, y: horizonY - 98, rx: 42, ry: 34 },
              { x: cxMid + 378, y: horizonY - 124, rx: 32, ry: 28 },
              { x: cxMid + 408, y: horizonY - 86, rx: 38, ry: 28 },
            ],
            // Outer-right wing (visible on 2560x1440 & ultrawide)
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
        } else if (mood.id === 'dawn') {
          // DAWN: calm low morning stratocumulus mist banks + delicate wind-swept high sunrise cirrus streaks
          const dawnOpts = { style: /** @type {const} */ ('dawn'), trackMask: cloudMask };
          const dawnBanks = [
            // Low calm morning horizon mist decks across the full 1280px panorama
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
            // Mid-altitude calm sunlit morning stratiform layers (catching first apricot light!)
            [
              { x: cxMid + 132, y: horizonY - 108, rx: 68, ry: 9, tailL: 30, tailR: 42, alt: /** @type {const} */ ('mid') },
              { x: cxMid + 236, y: horizonY - 118, rx: 56, ry: 8, tailL: 22, tailR: 36, alt: /** @type {const} */ ('mid') },
            ],
            [
              { x: cxMid - 278, y: horizonY - 112, rx: 64, ry: 8, tailL: 26, tailR: 32, alt: /** @type {const} */ ('mid') },
              { x: cxMid - 20,  y: horizonY - 102, rx: 54, ry: 7, tailL: 24, tailR: 28, alt: /** @type {const} */ ('mid') },
            ],
            // Graceful feathered high-altitude sunrise cirrus & morning altocumulus wisps (organic stepped clusters, never planks)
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
            // Upper-sky cirrus wisps visible on tall 1440p & portrait monitors
            [
              { x: cxMid + 150, y: horizonY - 278, rx: 38, ry: 6, tailL: 18, tailR: 22, alt: /** @type {const} */ ('high') },
              { x: cxMid - 96,  y: horizonY - 318, rx: 32, ry: 5, tailL: 14, tailR: 18, alt: /** @type {const} */ ('high') },
              { x: cxMid + 46,  y: horizonY - 384, rx: 36, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
            ],
          ];
          dawnBanks.forEach((group, gi) => paintStratiformBand(L, group, R.cloud, seed + 610 + gi * 29, dawnOpts));

          // Crisp thin sunrise cirrus filaments (long 2 px sunlit streaks)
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
        } else if (mood.id === 'dusk') {
          // DUSK: calm, restrained evening stratocumulus shelves & sparse muted twilight wisps (lets the foreground city lead!)
          const duskOpts = { style: /** @type {const} */ ('dusk'), trackMask: cloudMask };
          const duskBanks = [
            // Low soft horizon sunset cloud shelves resting quietly behind the skyline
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
            // Single graceful mid-altitude sunset shelf framing the right skyline (calm open sky on the left!)
            [
              { x: cxMid + 178, y: horizonY - 122, rx: 66, ry: 11, tailL: 28, tailR: 34, alt: /** @type {const} */ ('mid') },
              { x: cxMid + 248, y: horizonY - 134, rx: 48, ry: 9,  tailL: 20, tailR: 26, alt: /** @type {const} */ ('mid') },
            ],
            // Outer-wing mid shelves (visible only on 1440p & ultrawide)
            [
              { x: cxMid - 340, y: horizonY - 118, rx: 64, ry: 10, tailL: 24, tailR: 28, alt: /** @type {const} */ ('mid') },
              { x: cxMid + 420, y: horizonY - 124, rx: 64, ry: 10, tailL: 24, tailR: 28, alt: /** @type {const} */ ('mid') },
            ],
            // Sparse, quiet muted twilight wisps in the upper sky (zero clutter across the top!)
            [
              { x: cxMid + 128, y: horizonY - 186, rx: 38, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
              { x: cxMid - 126, y: horizonY - 196, rx: 34, ry: 5, tailL: 14, tailR: 18, alt: /** @type {const} */ ('high') },
              { x: cxMid + 368, y: horizonY - 192, rx: 42, ry: 5, tailL: 18, tailR: 22, alt: /** @type {const} */ ('high') },
              { x: cxMid - 418, y: horizonY - 198, rx: 40, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
            ],
            // Quiet upper-sky ribbons visible only on tall 1440p & portrait monitors
            [
              { x: cxMid + 150, y: horizonY - 282, rx: 44, ry: 5, tailL: 18, tailR: 22, alt: /** @type {const} */ ('high') },
              { x: cxMid - 104, y: horizonY - 322, rx: 38, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
              { x: cxMid + 30,  y: horizonY - 384, rx: 42, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
            ],
          ];
          duskBanks.forEach((group, gi) => paintStratiformBand(L, group, R.cloud, seed + 710 + gi * 31, duskOpts));
        } else {
          // NIGHT: vast, calm, starry midnight sky with ONLY low distant stratus haze bands & thin moonlit cirrus wisps!
          const nightOpts = { style: /** @type {const} */ ('night'), trackMask: cloudMask };
          const nightBands = [
            // Very low, quiet horizon stratus ribbons (keeps >80% of the night sky open & starry!)
            [
              { x: cxMid - 510, y: horizonY - 54, rx: 102, ry: 8, tailL: 34, tailR: 40, alt: /** @type {const} */ ('low') },
              { x: cxMid - 250, y: horizonY - 50, rx: 92,  ry: 7, tailL: 30, tailR: 38, alt: /** @type {const} */ ('low') },
            ],
            [
              { x: cxMid + 18,  y: horizonY - 52, rx: 86,  ry: 7, tailL: 28, tailR: 36, alt: /** @type {const} */ ('low') },
              { x: cxMid + 244, y: horizonY - 56, rx: 98,  ry: 8, tailL: 36, tailR: 42, alt: /** @type {const} */ ('low') },
              { x: cxMid + 506, y: horizonY - 52, rx: 96,  ry: 7, tailL: 32, tailR: 34, alt: /** @type {const} */ ('low') },
            ],
            // Delicate organic moonlit cirrus wisps drifting gracefully past the crescent moon
            [
              { x: cxMid + 104, y: horizonY - 168, rx: 28, ry: 5, tailL: 16, tailR: 18, alt: /** @type {const} */ ('high'), moonlit: true },
              { x: cxMid + 178, y: horizonY - 178, rx: 22, ry: 4, tailL: 12, tailR: 16, alt: /** @type {const} */ ('high'), moonlit: true },
            ],
            // Sparse delicate nocturnal stratus wisps in mid/outer sky (soft organic curves, never straight bars!)
            [
              { x: cxMid - 140, y: horizonY - 154, rx: 32, ry: 5, tailL: 14, tailR: 18, alt: /** @type {const} */ ('mid') },
              { x: cxMid - 392, y: horizonY - 176, rx: 36, ry: 5, tailL: 16, tailR: 20, alt: /** @type {const} */ ('high') },
              { x: cxMid + 382, y: horizonY - 148, rx: 34, ry: 5, tailL: 16, tailR: 18, alt: /** @type {const} */ ('mid') },
            ],
            // High delicate nocturnal cirrus wisps for tall 1440p & portrait monitors
            [
              { x: cxMid + 136, y: horizonY - 274, rx: 34, ry: 5, tailL: 16, tailR: 18, alt: /** @type {const} */ ('high') },
              { x: cxMid - 114, y: horizonY - 322, rx: 30, ry: 5, tailL: 14, tailR: 16, alt: /** @type {const} */ ('high') },
              { x: cxMid + 38,  y: horizonY - 392, rx: 32, ry: 5, tailL: 14, tailR: 18, alt: /** @type {const} */ ('high') },
            ],
          ];
          nightBands.forEach((group, gi) => paintStratiformBand(L, group, R.cloud, seed + 810 + gi * 37, nightOpts));

          // A few ultra-thin 2 px moonlit night cirrus filaments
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

        // Export non-occluded stars for subtle live runtime twinkle
        if (cloudMask && placedStars.length) {
          placedStars.forEach((st, idx) => {
            const ci = st.y * L.w + st.x;
            if (ci >= 0 && ci < cloudMask.length && cloudMask[ci] === 0) {
              starTwinkles.push({ x: st.x, y: st.y, phase: (idx * 0.29) % 1, bright: st.bright });
            }
          });
        }
      },
    },

    // 2. BG4: farthest misty horizon mega-skyscrapers + slender Tokyo Tower lattice spire
    {
      name: 'bg4',
      paint(ctx) {
        const L = ctx.layers.bg4;
        const z = stack.planes.find((p) => p.name === 'bg4').z;
        const rng = ctx.fork('bg4_horizon');
        beacons = [];
        const [, baseY] = atLayer('bg4', 0, 44);

        for (let x = 0; x < L.w; x++) {
          const ridge = Math.round(16 + 11 * valueNoise(x * 0.011, 0.3, seed + 5));
          L.brush({ z: z + 0.012, occ: 0, nx: 0.2, ny: -0.7 });
          L.rect(x, baseY - ridge, 1, L.h - (baseY - ridge), R.glass[3]);
        }

        /** @type {Array<{ dx: number, w: number, h: number, roof: any, ant?: boolean }>} */
        const horizonGiants = [
          { dx: -560, w: 36, h: 126, roof: 'setback', ant: true },
          { dx: -492, w: 42, h: 112, roof: 'flat' },
          { dx: -424, w: 30, h: 138, roof: 'spire', ant: true },
          { dx: -346, w: 36, h: 108, roof: 'penthouse' },
          { dx: -265, w: 38, h: 118, roof: 'flat', ant: true },
          { dx: -202, w: 28, h: 136, roof: 'setback', ant: true },
          { dx: -146, w: 34, h: 102, roof: 'penthouse' },
          { dx: -84,  w: 26, h: 126, roof: 'flat', ant: true },
          { dx: -24,  w: 22, h: 98,  roof: 'slant' },
          { dx: 30,   w: 24, h: 90,  roof: 'penthouse' },
          { dx: 140,  w: 44, h: 132, roof: 'flat', ant: true },
          { dx: 198,  w: 32, h: 112, roof: 'setback' },
          { dx: 256,  w: 36, h: 128, roof: 'flat', ant: true },
          { dx: 336,  w: 32, h: 142, roof: 'setback', ant: true },
          { dx: 408,  w: 40, h: 116, roof: 'slant' },
          { dx: 482,  w: 34, h: 134, roof: 'flat', ant: true },
          { dx: 554,  w: 38, h: 120, roof: 'penthouse' },
        ];
        horizonGiants.forEach((g, i) => {
          const [gx] = atLayer('bg4', g.dx, 0);
          paintTower(L, {
            x: gx - (g.w >> 1),
            baseY: baseY + 26,
            w: g.w,
            h: g.h,
            z: z + (i % 2) * 0.002,
            ramp: i % 3 === 1 ? R.concrete : R.glass,
            body: 3,
            sideShare: 0.26,
            pattern: 'panels',
            cell: 5,
            detail: 0.38,
            seed: seed + 150 + i * 11,
            roofStyle: g.roof,
            antenna: g.ant,
            windowScale: 'tiny',
            litShare: litShare * 0.72,
            windowEmis: Math.round(winEmis * 0.85),
            R,
          });
          if (g.ant) {
            beacons.push({ x: gx + Math.round(g.w * 0.12), y: baseY + 26 - g.h - 10, layer: 'bg4', phase: (i * 0.23) % 1, freq: 4 });
          }
        });

        let cx = -8;
        let idx = 0;
        while (cx < L.w + 12) {
          const tw = 10 + Math.floor(rng() * 14);
          const th = 36 + Math.floor(rng() * 44);
          paintTower(L, {
            x: cx,
            baseY: baseY + 26,
            w: tw,
            h: th,
            z: z + 0.004,
            ramp: idx % 3 === 0 ? R.concrete : R.glass,
            body: 3,
            sideShare: 0.28,
            pattern: 'none',
            detail: 0.36,
            seed: seed + 240 + idx * 7,
            roofStyle: idx % 4 === 0 ? 'penthouse' : 'flat',
            windowScale: 'tiny',
            litShare: litShare * 0.55,
            windowEmis: Math.round(winEmis * 0.82),
            R,
          });
          cx += tw - 1 + Math.floor(rng() * 3);
          idx++;
        }

        const [spireX, spireBaseY] = atLayer('bg4', 82, 42);
        const [tipX, tipY] = paintTokyoSpire(L, spireX, spireBaseY + 24, 134, z - 0.006, R, mood.activity.towerGlowEmis ?? 0);
        beacons.push({ x: tipX, y: tipY - 1, layer: 'bg4', phase: 0, freq: 6 });

        L.brush({ z: z + 0.015, occ: 0, nx: 0, ny: 0.2 });
        L.rect(0, baseY + 18, L.w, L.h - (baseY + 18), R.glass[2]);

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 22, soft: 4 });
        bakeRim(L, { dir: ENV.sun.dir, color: rimCol, plane: true, width: 1, flank: 2, amount: 0.32 * rimScale, minThick: 6 });
      },
    },

    // 3. BG3: dense far-mid glass & warm stucco skyscrapers
    {
      name: 'bg3',
      paint(ctx) {
        const L = ctx.layers.bg3;
        const z = stack.planes.find((p) => p.name === 'bg3').z;
        const rng = ctx.fork('bg3_midskyline');
        const [, baseY] = atLayer('bg3', 0, 40);
        glintsBg3 = [];

        /** @type {Array<{ dx: number, w: number, h: number, ramp: number[], body: number, roof: any, gloss?: number, ant?: boolean, billboard?: 'red'|'blue'|'gold'|null }>} */
        const bg3Heroes = [
          { dx: -582, w: 30, h: 116, ramp: R.glass, body: 2, roof: 'setback', gloss: 0.55 },
          { dx: -526, w: 26, h: 102, ramp: R.warmWall, body: 4, roof: 'penthouse', billboard: 'red' },
          { dx: -474, w: 32, h: 128, ramp: R.concrete, body: 4, roof: 'spire', gloss: 0.4, ant: true },
          { dx: -418, w: 28, h: 96,  ramp: R.glass, body: 3, roof: 'slant', gloss: 0.55 },
          { dx: -372, w: 24, h: 114, ramp: R.warmWall, body: 4, roof: 'setback' },
          { dx: -326, w: 28, h: 108, ramp: R.glass, body: 3, roof: 'setback', gloss: 0.55 },
          { dx: -280, w: 24, h: 92,  ramp: R.warmWall, body: 4, roof: 'penthouse' },
          { dx: -234, w: 30, h: 122, ramp: R.glass, body: 2, roof: 'slant', gloss: 0.6 },
          { dx: -178, w: 26, h: 118, ramp: R.concrete, body: 4, roof: 'spire', gloss: 0.4 },
          { dx: -136, w: 24, h: 94,  ramp: R.glass, body: 3, roof: 'setback', gloss: 0.55 },
          { dx: -96,  w: 24, h: 88,  ramp: R.warmWall, body: 4, roof: 'penthouse', billboard: 'red' },
          { dx: -52,  w: 20, h: 74,  ramp: R.glass, body: 3, roof: 'flat', gloss: 0.5 },
          { dx: -10,  w: 20, h: 68,  ramp: R.warmWall, body: 4, roof: 'penthouse' },
          { dx: 36,   w: 20, h: 72,  ramp: R.glass, body: 3, roof: 'slant', gloss: 0.5 },
          { dx: 116,  w: 26, h: 104, ramp: R.glass, body: 2, roof: 'slant', gloss: 0.6 },
          { dx: 158,  w: 26, h: 124, ramp: R.concrete, body: 4, roof: 'setback', gloss: 0.4, ant: true },
          { dx: 198,  w: 30, h: 98,  ramp: R.glass, body: 3, roof: 'penthouse', gloss: 0.55, billboard: 'blue' },
          { dx: 248,  w: 26, h: 112, ramp: R.warmWall, body: 4, roof: 'setback' },
          { dx: 294,  w: 30, h: 120, ramp: R.glass, body: 2, roof: 'spire', gloss: 0.6 },
          { dx: 356,  w: 28, h: 104, ramp: R.concrete, body: 4, roof: 'penthouse', billboard: 'gold' },
          { dx: 408,  w: 32, h: 126, ramp: R.glass, body: 3, roof: 'slant', gloss: 0.6, ant: true },
          { dx: 464,  w: 26, h: 98,  ramp: R.warmWall, body: 4, roof: 'setback' },
          { dx: 518,  w: 30, h: 118, ramp: R.glass, body: 2, roof: 'setback', gloss: 0.55 },
          { dx: 576,  w: 28, h: 108, ramp: R.concrete, body: 4, roof: 'penthouse' },
        ];

        let cx = -12;
        let idx = 0;
        while (cx < L.w + 14) {
          const tw = 12 + Math.floor(rng() * 14);
          const th = 36 + Math.floor(rng() * 44);
          paintTower(L, {
            x: cx,
            baseY: baseY + 26,
            w: tw,
            h: th,
            z: z + 0.005,
            ramp: idx % 4 === 1 ? R.warmWall : idx % 2 === 0 ? R.concrete : R.glass,
            body: 3,
            sideShare: 0.28,
            pattern: 'panels',
            cell: 5,
            detail: 0.50,
            seed: seed + 340 + idx * 13,
            roofStyle: idx % 3 === 0 ? 'penthouse' : 'flat',
            windowScale: 'small',
            litShare: litShare * 0.85,
            windowEmis: Math.round(winEmis * 0.92),
            R,
          });
          cx += tw - 1 + Math.floor(rng() * 4);
          idx++;
        }

        bg3Heroes.forEach((t, i) => {
          const [tx] = atLayer('bg3', t.dx, 0);
          const x = tx - (t.w >> 1);
          paintTower(L, {
            x,
            baseY: baseY + 26,
            w: t.w,
            h: t.h,
            z: z + (i % 2) * 0.002 - 0.003,
            ramp: t.ramp,
            body: t.body,
            sideShare: 0.28,
            pattern: 'panels',
            cell: 5,
            detail: 0.54,
            gloss: t.gloss,
            seed: seed + 420 + i * 19,
            roofStyle: t.roof,
            antenna: t.ant,
            billboard: t.billboard ?? null,
            windowScale: 'small',
            litShare,
            windowEmis: winEmis,
            R,
          });
          if (t.gloss && t.gloss >= 0.5) {
            glintsBg3.push({
              x: x + Math.round(t.w * 0.66),
              y: baseY + 26 - Math.round(t.h * 0.62),
              phase: (i * 0.17) % 1,
            });
          }
          if (t.ant) {
            beacons.push({ x: x + Math.round(t.w * 0.62), y: baseY + 26 - t.h - 10, layer: 'bg3', phase: 0.5, freq: 6 });
          }
        });

        const [craneX] = atLayer('bg3', 158, 0);
        const craneBaseY = baseY + 26 - 124;
        L.brush({ z: z - 0.005, occ: 0, nx: 0.4, ny: -0.4 });
        L.rect(craneX + 3, craneBaseY - 15, 2, 15, R.steel[2]);
        L.line(craneX - 6, craneBaseY - 12, craneX + 20, craneBaseY - 19, R.steel[3], 1);

        L.brush({ z: z + 0.015, occ: 0, nx: 0, ny: 0.25 });
        L.rect(0, baseY + 20, L.w, L.h - (baseY + 20), R.steel[1]);

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 28, soft: 4 });
        bakeRim(L, { dir: ENV.sun.dir, color: rimCol, plane: true, width: 1, flank: 3, amount: 0.40 * rimScale, minThick: 7 });
      },
    },

    // 4. BG2: mixed-use mid-city office & warm residential blocks, rooftop billboards & distant shuttle
    {
      name: 'bg2',
      paint(ctx) {
        const L = ctx.layers.bg2;
        const z = stack.planes.find((p) => p.name === 'bg2').z;
        const rng = ctx.fork('bg2_midcity');
        const [, baseY] = atLayer('bg2', 0, 38);

        let cx = -14;
        let idx = 0;
        while (cx < L.w + 18) {
          const tw = 18 + Math.floor(rng() * 18);
          const distFromCenter = Math.abs(cx - L.w * 0.5) / (L.w * 0.5);
          const heightBias = Math.round(18 * Math.min(1, distFromCenter * 1.25));
          const th = 46 + Math.floor(rng() * 36) + heightBias;
          const rampPick = idx % 3 === 0 ? R.warmWall : idx % 3 === 1 ? R.concrete : R.glass;
          const roofPick = rng();
          const roofStyle = roofPick < 0.28 ? 'penthouse' : roofPick < 0.42 ? 'slant' : roofPick < 0.55 ? 'setback' : 'flat';
          const bbPick = idx % 7 === 2 ? 'red' : idx % 9 === 5 ? 'gold' : null;
          const bannerPick = idx % 5 === 1 ? 'red' : idx % 7 === 4 ? 'blue' : null;
          paintTower(L, {
            x: cx,
            baseY: baseY + 26,
            w: tw,
            h: th,
            z: z + (idx % 3) * 0.003 - 0.003,
            ramp: rampPick,
            body: rampPick === R.warmWall ? 4 : 3,
            sideShare: 0.28,
            pattern: rampPick === R.warmWall ? 'courses' : 'panels',
            cell: 5,
            detail: 0.68,
            gloss: rampPick === R.glass ? 0.5 : 0,
            seed: seed + 560 + idx * 17,
            roofStyle,
            tank: idx % 4 === 1,
            billboard: bbPick,
            banner: bannerPick,
            windowScale: 'small',
            litShare: litShare * 0.95,
            windowEmis: winEmis,
            R,
          });
          cx += tw - 2 + Math.floor(rng() * 5);
          idx++;
        }

        farBridgeY = baseY - 24;
        paintSurface(
          L,
          shapeRect(0, farBridgeY, L.w, 4),
          formBevel(shapeRect(0, farBridgeY, L.w, 4), { width: 1, profile: 'bevel' }),
          { ramp: R.concrete, body: 3, occ: 0 },
          { z: z - 0.012 },
        );

        L.brush({ z: z + 0.014, occ: 0, nx: 0, ny: 0.25 });
        L.rect(0, baseY + 20, L.w, L.h - (baseY + 20), R.steel[1]);

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 32, soft: 5 });
        bakeRim(L, { dir: ENV.sun.dir, color: rimCol, plane: true, width: 2, flank: 5, amount: 0.58 * rimScale, minThick: 7 });
      },
    },

    // 4b. TREES: dedicated grounded urban park & street-tree layer between bg2 and bg1.
    //     Full trunks and park undergrowth anchor cleanly to ground level (visible beneath the
    //     viaduct piers), while lush lime-to-emerald crowns rise between bg1 blocks above the rail.
    {
      name: 'trees',
      paint(ctx) {
        const L = ctx.layers.trees;
        const z = stack.planes.find((p) => p.name === 'trees').z;
        const [, baseY] = atLayer('trees', 0, 34);
        const groundY = Math.min(L.h - 2, baseY + 24);
        const crownBaseY = VIADUCT_TOP + 10; // sits right at viaduct level so crowns billow above & trunks show below!
        treeBoxes = [];

        // Subtle continuous park soil/verge strip at ground level behind the viaduct piers
        L.brush({ z: z + 0.014, occ: 0, nx: 0, ny: -0.5 });
        L.rect(0, groundY - 3, L.w, L.h - (groundY - 3), R.foliage[0]);

        treeSpecs.forEach((ts, i) => {
          const [tx] = atLayer('trees', ts.dx, 0);
          // Grounded park hedges flanking the trunk base (clearly visible below the viaduct deck!)
          paintParkShrub(L, tx - Math.round(ts.w * 0.22), groundY - 1, Math.round(ts.w * 0.54), 20, z + 0.004, R, seed + 860 + i * 13);
          paintParkShrub(L, tx + Math.round(ts.w * 0.24), groundY - 1, Math.round(ts.w * 0.50), 18, z + 0.003, R, seed + 890 + i * 19);

          // Main grounded canopy tree with sturdy trunk all the way down to groundY
          const treeCrownBase = crownBaseY - (i % 3) * 2;
          paintClusterTree(L, tx, treeCrownBase, groundY, ts.w, ts.h, z - 0.010, R, seed + 900 + i * 17);

          const x0 = tx - (ts.w >> 1) - 4;
          const y0 = treeCrownBase - ts.h - 4;
          if (x0 >= 2 && x0 + ts.w + 8 < L.w - 2 && y0 >= 2 && y0 + ts.h + 4 < L.h - 2) {
            treeBoxes.push({ x: x0, y: y0, w: ts.w + 8, h: ts.h + 4 });
          }
        });

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 24, soft: 4 });
      },
    },

    // 5. BG1: vibrant mixed-use Japanese neighborhood blocks (awnings, vertical banners, rooftop billboards,
    //    mint-white & warm terracotta flats) framing open pocket-park clearings where the `trees` layer stands!
    {
      name: 'bg1',
      paint(ctx) {
        const L = ctx.layers.bg1;
        const z = stack.planes.find((p) => p.name === 'bg1').z;
        const rng = ctx.fork('bg1_nearblocks');
        const [, baseY] = atLayer('bg1', 0, 34);
        steamVentsBg1 = [];

        /** @type {Array<'red'|'blue'|'green'|'gold'|null>} */
        const bannerCycle = ['red', null, 'blue', 'red', null, 'gold', 'green', null, 'red'];
        /** @type {Array<'red'|'blue'|'gold'|null>} */
        const bbCycle = [null, 'red', null, null, 'gold', null, 'blue', null];

        // Build clean mixed-use building segments in the intervals between pocket-park clearings
        const clearings = treeSpecs
          .map((ts) => {
            const [cx] = atLayer('bg1', ts.dx, 0);
            const half = ts.clearW >> 1;
            return [cx - half, cx + half];
          })
          .sort((a, b) => a[0] - b[0]);

        /** @type {Array<[number, number]>} */
        const intervals = [];
        let cursor = -16;
        for (const [c0, c1] of clearings) {
          if (c0 - cursor >= 20) intervals.push([cursor, c0]);
          cursor = Math.max(cursor, c1);
        }
        if (L.w + 20 - cursor >= 20) intervals.push([cursor, L.w + 20]);

        let idx = 0;
        for (const [segStart, segEnd] of intervals) {
          let cx = segStart;
          while (cx < segEnd - 16) {
            const avail = segEnd - cx;
            const wantW = 24 + Math.floor(rng() * 20);
            const tw = avail < wantW + 18 ? avail : Math.min(wantW, avail);
            const edgeBoost = Math.abs(cx + tw * 0.5 - L.w * 0.5) > L.w * 0.34 ? 12 : 0;
            const th = 36 + Math.floor(rng() * 28) + edgeBoost;

            // Rich mix of Japanese building archetypes: warm stucco shop-apartments, mint-tiled flats, brick, glass
            const arch = idx % 4;
            const isMixed = arch === 0 || arch === 1 || arch === 2;
            const ramp = arch === 0 ? R.warmWall : arch === 1 ? R.concrete : arch === 2 ? R.warmWall : R.glass;
            const body = arch === 0 ? 4 : arch === 1 ? 4 : arch === 2 ? 3 : 3;
            const awning = isMixed && idx % 2 === 0 ? (idx % 4 === 0 ? 'red' : 'gold') : null;
            const fasciaColor = isMixed && idx % 2 === 0
              ? (idx % 4 === 0 ? R.towerRed[2] : R.warmWall[2])
              : (arch === 1 ? R.stripe[1] : null);
            const railingColor = arch === 1 ? R.foliage[4] : null; // crisp lime-green Japanese balcony rail!

            paintTower(L, {
              x: cx,
              baseY: baseY + 24,
              w: tw,
              h: th,
              z: z + (idx % 2) * 0.004,
              ramp,
              body,
              sideShare: 0.25,
              pattern: arch === 1 ? 'panels' : 'courses',
              cell: 6,
              detail: 0.88,
              seed: seed + 740 + idx * 23,
              roofStyle: isMixed ? (idx % 3 === 0 ? 'mixed' : 'penthouse') : 'flat',
              mixedUse: isMixed,
              balcony: !isMixed,
              tank: idx % 3 === 2,
              awning,
              fasciaColor,
              railingColor,
              banner: bannerCycle[idx % bannerCycle.length],
              billboard: bbCycle[idx % bbCycle.length],
              windowScale: 'med',
              litShare: litShare * 0.92,
              windowEmis: winEmis,
              R,
            });
            if (idx % 4 === 1) {
              steamVentsBg1.push({ x: cx + Math.round(tw * 0.6), y: baseY + 24 - th - 2 });
            }
            cx += tw + 1;
            idx++;
          }
        }

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 36, soft: 5 });
        bakeRim(L, { dir: ENV.sun.dir, color: rimCol, plane: true, width: 2, flank: 6, amount: 0.6 * rimScale, minThick: 8 });
      },
    },

    // 6. PLAY PLANE (surface): Pulled-back concrete rail viaduct, piers, catenary masts, signal
    {
      name: 'viaduct',
      paint(ctx) {
        const P = ctx.layers.surface;
        mastXs = [];

        const backWallH = 6;
        const backWallRect = shapeRect(0, RAIL_Y - backWallH + 2, P.w, backWallH);
        paintSurface(
          P,
          backWallRect,
          formBevel(backWallRect, { width: 1, profile: 'bevel' }),
          {
            ramp: R.concrete,
            body: 3,
            pattern: patternOf('panels', { cell: 10, relief: 1, seed: seed + 1001 }),
            occ: 0,
          },
          { z: Z.PROP + 0.02, origin: [0, RAIL_Y - backWallH] },
        );

        P.brush({ z: Z.SURFACE + 0.01, occ: 0, nx: 0, ny: -0.9 });
        P.rect(0, RAIL_Y, P.w, 2, R.steel[2]);
        P.rect(0, RAIL_Y - 1, P.w, 1, R.steel[4]);

        const deckH = 14;
        const deckBot = VIADUCT_TOP + 2 + deckH;
        const deckRect = shapeRect(0, VIADUCT_TOP + 2, P.w, deckH);
        paintSurface(
          P,
          deckRect,
          formBevel(deckRect, { width: 2, profile: 'bevel' }),
          {
            ramp: R.concrete,
            body: 3,
            pattern: patternOf('panels', { cell: 14, relief: 2, seed: seed + 1010 }),
            occ: 255,
          },
          { z: Z.SURFACE, origin: [0, VIADUCT_TOP] },
        );

        const lipRect = shapeRect(0, VIADUCT_TOP + 1, P.w, 3);
        paintSurface(
          P,
          lipRect,
          formBevel(lipRect, { width: 1, profile: 'bevel' }),
          { ramp: R.concrete, body: 4, occ: OCC_CAST },
          { z: Z.FRONT + 0.04, origin: [0, VIADUCT_TOP] },
        );

        P.brush({ z: Z.SURFACE - 0.005, occ: 255, nx: 0, ny: 0.85 });
        P.rect(0, VIADUCT_TOP + 4, P.w, 2, R.concrete[1]);
        P.brush({ z: Z.SURFACE - 0.006, occ: 255, nx: 0, ny: 0.75 });
        P.rect(0, deckBot - 2, P.w, 2, R.steel[1]);
        for (let gx = 8; gx < P.w; gx += 26) {
          P.brush({ z: Z.SURFACE - 0.007, occ: 255, nx: -0.5, ny: 0 });
          P.rect(gx, VIADUCT_TOP + 6, 2, deckH - 6, R.concrete[1]);
          P.brush({ z: Z.SURFACE - 0.007, occ: 255, nx: 0.65, ny: -0.2 });
          P.rect(gx + 2, VIADUCT_TOP + 6, 1, deckH - 6, R.concrete[4]);
        }

        for (let px = 38; px < P.w; px += 108) {
          paintSurface(
            P,
            shapeRect(px, deckBot, 18, P.h - deckBot),
            formPlane({ origin: [px, deckBot], yaw: -18, pitch: 0 }),
            { ramp: R.concrete, body: 2, pattern: patternOf('courses', { cell: 8, seed: seed + 1040 }), occ: 0 },
            { z: Z.PROP, origin: [px, deckBot] },
          );
          paintSurface(
            P,
            shapeRect(px, deckBot, 6, P.h - deckBot),
            formPlane({ origin: [px, deckBot], yaw: 58, pitch: 0 }),
            { ramp: R.concrete, body: 1, occ: 0 },
            { z: Z.PROP + 0.002 },
          );
          P.brush({ z: Z.PROP - 0.002, occ: 0, nx: 0.3, ny: 0.5 });
          P.rect(px - 5, deckBot, 28, 3, R.concrete[1]);
        }

        const mastSpacing = 104;
        const mastH = 44;
        const mastTop = RAIL_Y - mastH;
        const firstMast = Math.round(WORLD_W / 2) % mastSpacing;
        for (let mx = firstMast - mastSpacing; mx < P.w + mastSpacing; mx += mastSpacing) {
          if (mx < 4 || mx > P.w - 8) continue;
          mastXs.push(mx);
          P.brush({ z: Z.FRONT + 0.01, occ: 0, nx: -0.6, ny: -0.1 });
          P.rect(mx, mastTop, 2, mastH + 5, R.steel[1]);
          P.brush({ z: Z.FRONT + 0.01, occ: 0, nx: 0.65, ny: -0.25 });
          P.rect(mx + 2, mastTop, 1, mastH + 5, R.steel[3]);
          P.rect(mx - 1, VIADUCT_TOP - 1, 5, 3, R.steel[2]);
          P.brush({ z: Z.FRONT + 0.02, occ: 0, nx: 0.1, ny: -0.75 });
          P.rect(mx - 12, mastTop + 5, 15, 2, R.steel[3]);
          P.rect(mx - 8, mastTop + 12, 10, 1, R.steel[2]);
          P.line(mx - 10, mastTop + 6, mx + 1, mastTop + 15, R.steel[2], 1);
          P.rect(mx - 9, mastTop + 7, 2, 2, R.train[4]);
        }

        const sigX = Math.round(WORLD_W / 2 + 96);
        const sigTop = RAIL_Y - 28;
        signalPos = [sigX, sigTop + 2];
        P.brush({ z: Z.FRONT + 0.02, occ: 0, nx: 0.4, ny: -0.2 });
        P.rect(sigX, sigTop, 2, 30, R.steel[2]);
        P.rect(sigX - 2, sigTop - 1, 5, 9, R.steel[0]);
        P.rect(sigX - 1, sigTop, 3, 7, R.steel[1]);

        bakeOcclusion(P, { radius: 3, strength: 0.55 });
      },
    },

    // 7. FOREGROUND PLANE (fore, z 0.19, parallax 1.10): Crisp dark steel safety railing
    {
      name: 'fore',
      paint(ctx) {
        const F = ctx.layers.fore;
        const z = stack.layers.find((l) => l.name === 'fore').z;
        const [, railBotY] = atLayer('fore', 0, 0);
        const railH = 26;
        const topY = Math.max(0, railBotY - railH);

        const baseBeamY = topY + 13;
        paintSurface(
          F,
          shapeRect(0, baseBeamY, F.w, F.h - baseBeamY),
          formBevel(shapeRect(0, baseBeamY, F.w, F.h - baseBeamY), { width: 2, profile: 'bevel' }),
          { ramp: R.steel, body: 1, occ: 0 },
          { z, origin: [0, baseBeamY] },
        );
        F.brush({ z: z - 0.002, occ: 0, nx: 0.25, ny: -0.9 });
        F.rect(0, baseBeamY, F.w, 2, R.steel[3]);

        F.brush({ z: z - 0.003, occ: 0, nx: 0.2, ny: -0.85 });
        F.rect(0, topY, F.w, 2, R.steel[3]);
        F.brush({ z: z - 0.002, occ: 0, nx: 0, ny: 0.5 });
        F.rect(0, topY + 2, F.w, 1, R.steel[0]);
        F.brush({ z: z - 0.002, occ: 0, nx: 0.2, ny: -0.7 });
        F.rect(0, topY + 7, F.w, 2, R.steel[2]);

        for (let px = 4; px < F.w; px += 9) {
          const isPost = (px % 54 === 4);
          const pw = isPost ? 4 : 2;
          F.brush({ z: z - 0.001, occ: 0, nx: -0.5, ny: 0 });
          F.rect(px, topY + 1, Math.max(1, pw - 1), 13, R.steel[0]);
          F.brush({ z: z - 0.001, occ: 0, nx: 0.6, ny: -0.2 });
          F.rect(px + pw - 1, topY + 1, 1, 13, R.steel[2]);
          if (isPost) F.rect(px - 1, topY - 1, pw + 2, 2, R.steel[3]);
        }
      },
    },
  ];

  const steamParticles = loopParticles({ count: 20, life: 4, T: LOOP_T, seed: seed + 55 });

  const ST_TRAIN_BODY = makeStyle({ z: Z.ACTOR, occ: OCC_CAST, emis: 0, shade: 'flat' });
  const ST_TRAIN_ROOF = makeStyle({ z: Z.ACTOR - 0.004, occ: OCC_CAST, emis: 0, shade: 'bevel' });
  const ST_TRAIN_LIT  = makeStyle({ z: Z.ACTOR - 0.006, occ: 0, emis: mood.activity.trainInteriorEmis, shade: 'flat' });
  const ST_TRAIN_LAMP = makeStyle({ z: Z.ACTOR - 0.008, occ: 0, emis: 118, shade: 'flat' });
  const ST_WIRE       = makeStyle({ z: Z.FRONT + 0.03, occ: 0, emis: 0, shade: 'flat' });
  const ST_SIGNAL     = makeStyle({ z: Z.FRONT + 0.01, occ: 0, emis: mood.activity.signalEmis, shade: 'flat' });

  let lastTrainBox = { x: 0, y: RAIL_Y - 15, w: 238, h: 15 };
  /** @type {any} */ let life = null;
  /** @type {any[]} */ let warps = [];
  /** @type {any} */ let fullBaked = null;
  const drawFlags = { train: true, wires: true, ambient: true, trainXOverride: /** @type {number | null} */ (null) };

  /**
   * Clone a baked layer keeping only pixels whose depth byte passes `pred(zb)`.
   * @param {any} layer @param {string} name @param {(zb: number) => boolean} pred
   */
  function filterBakedLayerByZ(layer, name, pred) {
    const n = layer.width * layer.height;
    const albedo = new Uint8Array(layer.albedo);
    const aux = new Uint8Array(layer.aux);
    const mat = layer.mat ? new Uint8Array(layer.mat) : undefined;
    const ao = layer.ao ? new Uint8Array(layer.ao) : undefined;
    for (let i = 0; i < n; i++) {
      const zb = aux[i * 4];
      if (!zb || !pred(zb)) {
        albedo[i * 4] = 0; albedo[i * 4 + 1] = 0; albedo[i * 4 + 2] = 0; albedo[i * 4 + 3] = 0;
        aux[i * 4] = 0; aux[i * 4 + 1] = 0; aux[i * 4 + 2] = 128; aux[i * 4 + 3] = 128;
        if (mat) mat[i] = 0;
        if (ao) ao[i] = 255;
      }
    }
    return { ...layer, name, albedo, aux, ...(mat ? { mat } : {}), ...(ao ? { ao } : {}) };
  }

  function drawCommuterTrain(r, t) {
    const carCount = 5;
    const carW = 46;
    const carGap = 2;
    const totalW = carCount * carW + (carCount - 1) * carGap;
    const carH = 15;

    const span = WORLD_W + totalW + 180;
    const u = cycle(t + 4.2, LOOP_T, 1);
    const headX = drawFlags.trainXOverride !== null
      ? drawFlags.trainXOverride
      : Math.round(-totalW - 60 + u * span);
    const baseY = RAIL_Y;
    const topY = baseY - carH;
    lastTrainBox = { x: headX, y: topY, w: totalW, h: carH };

    const b = r.batch;
    const tr = R.train;
    const st = R.stripe;
    const wd = R.windowDk;
    const sl = R.steel;

    for (let c = 0; c < carCount; c++) {
      const cx = headX + c * (carW + carGap);
      if (cx + carW < -20 || cx > WORLD_W + 20) continue;
      const isRear = c === 0;
      const isFront = c === carCount - 1;

      b.style(ST_TRAIN_BODY);
      b.rect(cx + 2, baseY - 2, carW - 4, 2, sl[0]);
      b.rect(cx + 6, baseY - 2, 8, 2, sl[1]);
      b.rect(cx + carW - 14, baseY - 2, 8, 2, sl[1]);

      b.rect(cx, topY + 2, carW, carH - 4, tr[3]);
      b.rect(cx + 1, topY + 2, carW - 2, 1, tr[4]);
      b.rect(cx, baseY - 4, carW, 2, tr[2]);

      b.rect(cx, topY + 9, carW, 2, st[1]);
      b.rect(cx, topY + 9, carW, 1, st[2]);
      b.rect(cx, topY + 3, carW, 1, st[2]);

      b.style(ST_TRAIN_ROOF);
      b.rect(cx + 1, topY, carW - 2, 2, tr[4]);
      b.rect(cx + 10, topY - 2, 10, 2, tr[3]);
      b.rect(cx + 27, topY - 2, 9, 2, tr[3]);

      if (c === 1 || c === 3) {
        const px = cx + 22;
        b.style(ST_WIRE);
        b.line(px - 2, topY - 1, px + 1, topY - 5, 1, sl[2]);
        b.line(px + 1, topY - 5, px - 2, topY - 9, 1, sl[3]);
        b.rect(px - 4, topY - 10, 7, 1, sl[4]);
      }

      b.style(ST_TRAIN_BODY);
      const winY = topY + 4;
      const trainLitCol = R.windowLit ? R.windowLit[0] : tr[3];
      for (const dx of [9, 21, 33]) {
        b.rect(cx + dx, topY + 3, 1, carH - 6, tr[1]);
        b.rect(cx + dx + 4, topY + 3, 1, carH - 6, tr[1]);
        b.rect(cx + dx + 1, winY, 3, 4, wd[0]);
        if (mood.activity.trainInteriorEmis > 0) {
          b.style(ST_TRAIN_LIT);
          b.rect(cx + dx + 1, winY + 1, 3, 2, trainLitCol);
          b.style(ST_TRAIN_BODY);
        } else {
          b.rect(cx + dx + 1, winY, 3, 1, wd[2]);
        }
      }
      for (const [wx, ww] of [[3, 5], [15, 5], [27, 5], [39, 4]]) {
        if ((isFront && wx > 37) || (isRear && wx < 4)) continue;
        b.rect(cx + wx, winY, ww, 4, wd[0]);
        b.rect(cx + wx, winY, ww, 1, wd[3]);
        if (mood.activity.trainInteriorEmis > 0) {
          b.style(ST_TRAIN_LIT);
          b.rect(cx + wx + 1, winY + 1, Math.max(2, ww - 2), 2, trainLitCol);
          b.style(ST_TRAIN_BODY);
        } else {
          b.rect(cx + wx + 1, winY + 1, Math.max(2, ww - 2), 1, wd[2]);
        }
      }

      if (!isFront) b.rect(cx + carW, topY + 2, carGap, carH - 5, sl[0]);

      if (isFront) {
        b.rect(cx + carW - 5, topY + 3, 5, 6, wd[0]);
        b.rect(cx + carW - 4, topY + 4, 3, 3, wd[2]);
        b.style(ST_TRAIN_LAMP);
        b.rect(cx + carW - 2, baseY - 5, 2, 2, R.signal[3]);
        if (mood.activity.trainHeadlightIntensity > 0) {
          r.addLight({
            x: cx + carW + 10,
            y: baseY - 3,
            color: hexToLinear(R.signal[3]),
            intensity: mood.activity.trainHeadlightIntensity,
            radius: 40,
            kind: 'point',
            soft: true,
          });
        }
      }

      if (isRear) {
        b.style(ST_TRAIN_BODY);
        b.rect(cx, topY + 3, 4, 6, wd[0]);
        b.style(ST_TRAIN_LAMP);
        b.rect(cx, baseY - 5, 2, 2, R.signal[0]);
      }
    }
  }

  function drawCatenaryWires(r, t) {
    const b = r.batch;
    b.style(ST_WIRE);
    const contactY = RAIL_Y - 25;
    const topWireY = RAIL_Y - 38;
    b.rect(0, contactY, WORLD_W, 1, R.steel[1]);
    for (let i = 0; i < mastXs.length - 1; i++) {
      const x0 = mastXs[i] - 8;
      const x1 = mastXs[i + 1] - 8;
      const sway = Math.round(loopWind(x0, t, LOOP_T, 1.0));
      const steps = 8;
      let px = x0, py = topWireY;
      for (let s = 1; s <= steps; s++) {
        const f = s / steps;
        const nx = Math.round(x0 + (x1 - x0) * f);
        const sag = Math.round(Math.sin(f * Math.PI) * (7 + sway * 0.5));
        const ny = topWireY + sag;
        b.line(px, py, nx, ny, 1, R.steel[2]);
        if (s % 2 === 0 && s < steps) b.line(nx, ny, nx, contactY, 1, R.steel[1]);
        px = nx;
        py = ny;
      }
    }
  }

  function drawAmbientMovers(r, t) {
    const camX = r.camera.x;
    const camY = r.camera.y;

    const layerToWorld = (/** @type {string} */ name, /** @type {number} */ lx, /** @type {number} */ ly) => {
      const def = stack.layers.find((l) => l.name === name);
      const p = def ? def.parallax : 1;
      return [Math.round(lx + camX * (1 - p)), Math.round(ly + camY * (1 - p))];
    };

    const skyP = stack.layers.find((l) => l.name === 'sky');
    const skySpan = W + 160;
    const birdU = cycle(t + 1.5, LOOP_T, 1);
    const flockBaseLx = Math.round(baseCamX * skyP.parallax - 60 + birdU * skySpan);
    const flockBaseLy = Math.round(baseCamY * skyP.parallax + Math.max(18, H * 0.16));
    const wingUp = Math.floor(cycle(t, LOOP_T, 24) * 2) === 0;
    const birdOffsets = [[0, 0], [-9, 3], [-17, -3], [-24, 5], [-31, 1]];
    for (let i = 0; i < birdOffsets.length; i++) {
      const [bx, by] = birdOffsets[i];
      const bob = ((i + (wingUp ? 1 : 0)) % 2 === 0) ? 0 : 1;
      const [wx, wy] = layerToWorld('sky', flockBaseLx + bx, flockBaseLy + by + bob);
      r.fx.rect(wx, wy, 2, 2, R.steel[2], 0.80);
      r.fx.rect(wx - 2, wy - (wingUp ? 1 : 0), 2, 1, R.steel[3], 0.72);
      r.fx.rect(wx + 2, wy - (wingUp ? 1 : 0), 2, 1, R.steel[3], 0.72);
    }

    for (const bc of beacons) {
      const on = pulse(t, LOOP_T, bc.freq, bc.phase, 0.38);
      if (on > 0.1) {
        const [wx, wy] = layerToWorld(bc.layer, bc.x, bc.y);
        r.fx.rect(wx - 1, wy - 1, 2, 2, R.signal[0], 0.92);
        r.fx.rect(wx - 2, wy - 1, 4, 2, R.signal[0], 0.28);
      }
    }

    for (const g of glintsBg3) {
      const tw = pulse(t, LOOP_T, 2, g.phase, 0.22);
      if (tw > 0.1) {
        const [wx, wy] = layerToWorld('bg3', g.x, g.y);
        r.fx.rect(wx, wy, 2, 2, R.cloud[6], 0.72);
      }
    }

    const bg2P = stack.layers.find((l) => l.name === 'bg2');
    const farSpan = W + 260;
    const farU = cycle(t + 2.0, LOOP_T, 1);
    const farLx = Math.round(baseCamX * bg2P.parallax + W + 90 - farU * farSpan);
    const [fwx, fwy] = layerToWorld('bg2', farLx, farBridgeY - 3);
    r.fx.rect(fwx, fwy, 36, 3, R.train[4], 0.85);
    r.fx.rect(fwx, fwy + 2, 36, 1, R.stripe[2], 0.78);
    r.fx.rect(fwx + 11, fwy, 1, 3, R.steel[2], 0.70);
    r.fx.rect(fwx + 23, fwy, 1, 3, R.steel[2], 0.70);

    for (let v = 0; v < steamVentsBg1.length; v++) {
      const vent = steamVentsBg1[v];
      steamParticles.each(t, (i, age, r1, r2) => {
        if (i % steamVentsBg1.length !== v) return;
        const driftX = Math.round(age * 8 + Math.sin((age + r2) * 6.283) * 1.4);
        const riseY = Math.round(age * 14);
        const [wx, wy] = layerToWorld('bg1', vent.x + driftX, vent.y - riseY);
        const sz = age > 0.45 ? 3 : 2;
        const a = Math.max(0, (1 - age) * 0.50);
        if (a > 0.08) r.fx.rect(wx, wy, sz, sz, R.cloud[5], a);
      });
    }

    const sigAmber = pulse(t + 1.0, LOOP_T, 1, 0.78, 0.20) > 0.2;
    const b = r.batch;
    b.style(ST_SIGNAL);
    b.rect(signalPos[0], signalPos[1] + (sigAmber ? 0 : 3), 2, 2, sigAmber ? R.signal[1] : R.signal[2]);
  }

  /** @param {any} app */
  const factory = (app) => {
    const cam = { x: baseCamX, y: baseCamY };

    const scene = {
      camera: cam,
      enter() {
        for (const w of warps) w.remove();
        warps = [];

        const baked = bakeScene({
          layers: stack.layers,
          stages,
          view: [W, H],
          size: [WORLD_W, WORLD_H],
          seed,
        });
        fullBaked = baked;
        app.renderer.setEnvironment(ENV);
        app.renderer.preloadPalette(paletteName);
        app.setLayers(baked);

        const wind = createWind({ x: 8, gust: 12, seed, loop: LOOP_T });
        life = createLife({ wind, events: app.events, view: [W, H], seed, loop: LOOP_T, layers: stack });
        const air = life.add(createField('wind', { amp: 2 }));
        const treesLayer = baked.buffers.trees;
        const treesPlane = stack.planes.find((p) => p.name === 'trees');
        if (treesLayer) {
          for (const tb of treeBoxes) {
            warps.push(life.add(createWarp({
              layer: treesLayer,
              name: 'trees',
              plane: treesPlane,
              x: tb.x,
              y: tb.y,
              w: tb.w,
              h: tb.h,
              field: air,
              pin: 'bottom',
              amp: 2,
            })));
          }
        }
        life.update(0, cam);
      },
      exit() {
        for (const w of warps) w.remove();
        warps = [];
      },
      update(/** @type {number} */ dt) {
        cam.x = baseCamX;
        cam.y = baseCamY;
        if (life) life.update(dt, cam);
      },
      time(/** @type {number} */ t) {
        cam.x = baseCamX;
        cam.y = baseCamY;
        if (life) {
          life.reset();
          const mod = ((t % LOOP_T) + LOOP_T) % LOOP_T;
          const tt = Math.abs(mod - LOOP_T) < 1e-5 ? 0 : mod;
          const n = Math.round(tt / STEP);
          for (let i = 0; i < n; i++) life.update(STEP, cam);
          life.update(0, cam);
        }
      },
      render(/** @type {any} */ r) {
        const mod = ((r.time % LOOP_T) + LOOP_T) % LOOP_T;
        const t = Math.abs(mod - LOOP_T) < 1e-5 ? 0 : mod;
        if (life && drawFlags.ambient) {
          life.draw(r.batch, 0, r.camera);
          life.draw(r.batch, 1);
          life.drawFx(r.fx);
          life.lights(r);
        }
        if (drawFlags.train) drawCommuterTrain(r, t);
        if (drawFlags.wires) drawCatenaryWires(r, t);
        if (drawFlags.ambient) drawAmbientMovers(r, t);
      },
      isolateForExport(id) {
        if (!fullBaked) throw new Error('scene not baked yet');
        const byName = Object.fromEntries(fullBaked.layers.map((/** @type {any} */ l) => [l.name, l]));
        const frontCutZb = zToByte(Z.FRONT + 0.045);
        drawFlags.train = false;
        drawFlags.wires = false;
        drawFlags.ambient = false;
        drawFlags.trainXOverride = null;

        if (id === 'all') {
          drawFlags.train = true;
          drawFlags.wires = true;
          drawFlags.ambient = true;
          app.setLayers(fullBaked.layers);
          return;
        }
        if (id === 'train') {
          const emptyPlay = filterBakedLayerByZ(byName.surface, 'surface', () => false);
          drawFlags.train = true;
          drawFlags.trainXOverride = 120;
          app.setLayers([emptyPlay]);
          return;
        }
        if (id === 'viaduct_back') {
          const back = filterBakedLayerByZ(byName.surface, 'surface', (zb) => zb > frontCutZb);
          app.setLayers([back]);
          return;
        }
        if (id === 'viaduct_front') {
          const front = filterBakedLayerByZ(byName.surface, 'surface', (zb) => zb <= frontCutZb);
          app.setLayers([front]);
          return;
        }
        const one = byName[id];
        if (!one) throw new Error(`unknown export layer: ${id}`);
        app.setLayers([one]);
      },
      exportMetadata() {
        const layerParallax = Object.fromEntries(stack.layers.map((/** @type {any} */ l) => [l.name, l.parallax]));
        return {
          moodId: mood.id,
          moodLabel: mood.label,
          loopT: LOOP_T,
          world: [WORLD_W, WORLD_H],
          skyZenith: mood.skyZenith || '#12629e',
          skyDeepRgb: mood.skyDeepRgb || [8, 55, 114],
          celestial: mood.celestial || { stars: false, moon: false, birds: true, cloudPuffs: true },
          activity: {
            trainHeadlightGlow: mood.activity.trainHeadlightGlow ?? 0,
            distantTrainLit: Boolean(mood.activity.distantTrainLit),
            nightTwinkle: Boolean(mood.activity.nightTwinkle),
            steamAlpha: mood.activity.steamAlpha ?? 0.50,
          },
          ui: mood.ui,
          parallax: layerParallax,
          railY: RAIL_Y,
          farBridgeY,
          mastXs,
          signalPos,
          beacons,
          glintsBg3,
          steamVentsBg1,
          treeBoxes,
          starTwinkles,
          colors: {
            signal: R.signal,
            cloud: R.cloud,
            steel: R.steel,
            train: R.train,
            stripe: R.stripe,
            windowLit: R.windowLit || [0xffda78, 0xff9e44, 0xfff0c4, 0x84dcff],
          },
        };
      },
      inspect: () => ({
        mood: mood.id,
        world: [WORLD_W, WORLD_H],
        view: [W, H],
        loop: LOOP_T,
        planes: stack.planes.length,
        beacons: beacons.length,
        trees: treeBoxes.length,
        life: life ? { ...life.stats } : null,
      }),
      boxes: () => [
        { name: 'commuter_train', x: lastTrainBox.x, y: lastTrainBox.y, w: lastTrainBox.w, h: lastTrainBox.h },
      ],
    };
    return scene;
  };

  return { factory, stack, mood, ENV, WORLD_W, WORLD_H, baseCamX, baseCamY };
}
