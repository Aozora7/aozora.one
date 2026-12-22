// @ts-check
/**
 * Multi-layer procedural Tokyo daytime cityscape ("aozora") with seamless 12 s loop.
 *
 * Pulled-back panoramic vantage point with 7 depth planes (4 dense receding building layers):
 *   sky     (z 1.00, p 0.05)  Banded azure sky + layered cumulus cloud shelves + gliding birds
 *   bg4     (z 0.93, p 0.25)  Farthest misty horizon mega-towers + slender red/white Tokyo Tower spire
 *   bg3     (z 0.84, p 0.44)  Dense far-mid glass & concrete skyscraper skyline + rooftop cranes/beacons
 *   bg2     (z 0.75, p 0.56)  Dense mid-city office & commercial blocks + distant elevated shuttle line
 *   bg1     (z 0.66, p 0.75)  Near Japanese apartment rooftops, tanks, vents & wind-swayed urban trees
 *   surface (z 0.30-0.56, p1) Pulled-back concrete viaduct, slender catenary masts, 5-car commuter train
 *   fore    (z 0.19, p 1.10)  Crisp dark steel overpass safety balustrade & foreground utility pole
 */
import {
  setFrame, bakeScene, layerStack, registerPalette, rampFrom, makeRng, valueNoise,
  shapeRect, shapePoly, shapeEdge, formPlane, formRound, formBevel, formRelief,
  patternOf, paintSurface, skyGradient, cloudField, Plate, bakeRim, bakeOcclusion,
  castKeyShade, createWind, createLife, createField, createWarp, STEP, zToByte,
  Z, OCC_CAST, makeStyle, hexToLinear, cycle, pulse, loopParticles, loopWind,
  withUrlEnv,
} from '../engine/pixelcore.js';
import { getMood, buildMoodEnv, buildMoodPalette } from './moods.js';

export const LOOP_T = 12;

/**
 * Compute panoramic world dimensions and base camera anchor for any internal viewport [W, H].
 * Anchors the viaduct & skyline to the bottom while expanding sky upward on portrait
 * viewports and expanding skyline horizontally on ultrawide viewports.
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
 * Paint a two-sided 3D Tokyo skyscraper or mid-rise using dual turned formPlane faces
 * so the key light models lit vs shaded sides cleanly at every distance scale.
 * @param {any} pb
 * @param {{ x: number, baseY: number, w: number, h: number, z: number, ramp: number[], body: number,
 *   sideShare?: number, pattern?: 'panels'|'courses'|'none', cell?: number, detail?: number,
 *   gloss?: number, seed: number, roofStyle?: 'flat'|'setback'|'slant'|'spire'|'penthouse',
 *   balcony?: boolean, tank?: boolean, antenna?: boolean, signColor?: number|null,
 *   windowScale?: 'tiny'|'small'|'med' }} o
 */
function paintTower(pb, o) {
  const { x, baseY, w, h, z, ramp, body, seed } = o;
  const topY = baseY - h;
  const sideShare = o.sideShare ?? 0.28;
  const sideW = Math.max(2, Math.round(w * sideShare));
  const frontW = Math.max(3, w - sideW);
  const detail = o.detail ?? 1;
  const cell = o.cell ?? 5;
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

  // Left side (shaded, turned away from upper-right key)
  paintSurface(
    pb,
    shapeRect(x, topY, sideW, h),
    formPlane({ origin: [x, topY], yaw: 58, pitch: 0 }),
    { ...matBase, body: Math.max(1, body - 1) },
    { z: z + 0.003, origin: [x, topY] },
  );

  // Right front face (sunlit, facing upper-right key)
  const frontX = x + sideW;
  paintSurface(
    pb,
    shapeRect(frontX, topY, frontW, h),
    formPlane({ origin: [frontX, topY], yaw: -24, pitch: 0 }),
    matBase,
    { z, origin: [frontX, topY] },
  );

  // Crisp roof parapet cap
  const capH = detail > 0.65 ? 2 : 1;
  const capShape = shapeRect(x, topY, w, capH);
  paintSurface(
    pb,
    capShape,
    formBevel(capShape, { width: 1, profile: 'bevel' }),
    { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
    { z: z - 0.003, origin: [x, topY] },
  );

  // Scale-appropriate crisp pixel window grids (pulled-back vantage point -> fine architectural density!)
  const wScale = o.windowScale ?? (detail > 0.78 ? 'med' : detail > 0.52 ? 'small' : 'tiny');
  if (frontW >= 7 && h >= 14 && detail >= 0.36) {
    const stepY = wScale === 'med' ? 5 : wScale === 'small' ? 4 : 4;
    const stepX = wScale === 'med' ? 4 : wScale === 'small' ? 3 : 3;
    const winH  = wScale === 'med' ? 2 : 2;
    const winW  = wScale === 'med' ? 2 : 2;
    const rng = makeRng(seed + 101);

    pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
    for (let wy = topY + capH + 2; wy < baseY - 5; wy += stepY) {
      if (o.balcony && wScale === 'med') {
        pb.rect(frontX + 2, wy, Math.max(2, frontW - 4), 2, ramp[Math.max(0, body - 2)]);
        pb.rect(frontX + 2, wy + 2, Math.max(2, frontW - 4), 1, ramp[Math.min(ramp.length - 1, body + 1)]);
      } else if (wScale === 'tiny') {
        // Subtle horizontal curtain-wall floor bands on very far towers (2 px tall clusters, zero 1 px speckle)
        if (rng() > 0.28) {
          const litBand = rng() < 0.16;
          pb.rect(
            frontX + 1,
            wy,
            Math.max(2, frontW - 2),
            2,
            litBand ? ramp[Math.min(ramp.length - 1, body + 2)] : ramp[Math.max(0, body - 1)],
          );
        }
      } else {
        for (let wx = frontX + 1; wx < x + w - winW; wx += stepX) {
          const r = rng();
          if (r < 0.12) continue; // subtle architectural column rhythm
          const tone = r < 0.24
            ? ramp[Math.min(ramp.length - 1, body + 2)] // sunlit sky-reflection pane
            : ramp[Math.max(0, body - 2)];               // dark recessed glass pane
          pb.rect(wx, wy, winW, winH, tone);
        }
      }
    }

    // Subtle shaded window slits on left flank
    if (sideW >= 5 && wScale !== 'tiny') {
      pb.brush({ z: z + 0.002, occ: 0, emis: 0, nx: -0.7, ny: 0 });
      for (let wy = topY + capH + 2; wy < baseY - 5; wy += stepY) {
        pb.rect(x + 1, wy, Math.max(2, sideW - 2), 1, ramp[Math.max(0, body - 3)]);
      }
    }
  }

  // Varied Tokyo skyscraper crowns & rooftops
  const roof = o.roofStyle ?? 'flat';
  if (roof === 'setback' && w >= 14) {
    const sw = Math.round(w * 0.62);
    const sh = Math.max(8, Math.round(h * 0.20));
    const sx = x + Math.round((w - sw) * 0.52);
    paintTower(pb, {
      x: sx, baseY: topY + 1, w: sw, h: sh, z: z - 0.002, ramp, body,
      sideShare: 0.30, pattern: patKind, cell, detail, gloss: o.gloss,
      seed: seed + 17, roofStyle: 'penthouse', windowScale: wScale,
    });
  } else if (roof === 'spire' && w >= 12) {
    const sw = Math.round(w * 0.56);
    const sh = Math.max(10, Math.round(h * 0.22));
    const sx = x + Math.round((w - sw) * 0.5);
    paintTower(pb, {
      x: sx, baseY: topY + 1, w: sw, h: sh, z: z - 0.002, ramp, body,
      sideShare: 0.30, pattern: patKind, cell, detail, gloss: o.gloss,
      seed: seed + 23, roofStyle: 'flat', windowScale: wScale,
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
  }

  // Slender rooftop antenna mast on selected skyscrapers
  if (o.antenna && w >= 10) {
    const ax = x + Math.round(w * 0.62);
    const ah = 8 + (seed % 7);
    pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: 0.3, ny: -0.5 });
    pb.rect(ax, topY - ah, 2, ah + 1, ramp[Math.min(ramp.length - 1, body + 1)]);
  }

  // Rooftop cylindrical water tank on near/mid buildings
  if (o.tank && w >= 16) {
    const tw = 6, th = 5;
    const tx = x + Math.round(w * 0.2);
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

  // Clean vertical facade signboard on near blocks
  if (o.signColor && frontW >= 12 && h >= 22) {
    const sw = 3, sh = Math.min(14, Math.round(h * 0.38));
    const sx = x + w - sw - 2, sy = topY + capH + 4;
    pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: 0.35, ny: -0.2 });
    pb.rect(sx, sy, sw, sh, o.signColor);
    pb.rect(sx + 1, sy + 2, 1, Math.max(2, sh - 4), ramp[ramp.length - 1]);
  }
}

/**
 * Paint a tapered Tokyo-Tower-inspired red-and-white lattice communications spire on bg4.
 * Returns tip coordinate [tipX, tipY] in bg4 layer px for the blinking aviation beacon.
 * @param {any} pb @param {number} cx @param {number} baseY @param {number} h @param {number} z @param {any} R
 */
function paintTokyoSpire(pb, cx, baseY, h, z, R) {
  const topY = baseY - h;
  const red = R.towerRed;
  const white = R.train;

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

    if (u < 0.24) {
      pb.brush({ z, occ: 0, nx: 0.4, ny: -0.4 });
      pb.rect(cx - 1, y, 2, 1, litTone);
    } else {
      const legW = Math.max(2, Math.round(halfW * 0.28));
      pb.brush({ z, occ: 0, nx: -0.65, ny: -0.2 });
      pb.rect(cx - halfW, y, legW, 1, shadeTone);
      pb.brush({ z, occ: 0, nx: 0.65, ny: -0.35 });
      pb.rect(cx + halfW - legW, y, legW, 1, litTone);

      if (u < 0.86) {
        const phase = row % 5;
        const span = Math.max(0, halfW - legW);
        if (phase === 0 || phase === 2) {
          pb.brush({ z: z + 0.002, occ: 0, nx: 0.1, ny: -0.2 });
          pb.rect(cx - span, y, span * 2, 1, midTone);
        } else if (span >= 3) {
          const dx = Math.round((phase / 5) * span);
          pb.brush({ z: z + 0.002, occ: 0, nx: 0.2, ny: -0.2 });
          pb.rect(cx - dx - 1, y, 2, 1, midTone);
          pb.rect(cx + dx - 1, y, 2, 1, litTone);
        }
      }
    }
  }

  // Two observation decks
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
    pb.brush({ z: z - 0.004, occ: 0, nx: 0.3, ny: -0.2 });
    pb.rect(cx - (dw >> 1) + 2, dy + 2, dw - 4, Math.max(2, dh - 4), R.windowDk[1]);
  }

  return [cx, topY];
}

/**
 * Create the complete 7-plane pulled-back pixelcore Tokyo cityscape for any viewport [W, H] and mood.
 * @param {{ W: number, H: number, moodId?: string, seed?: number, interactive?: boolean }} opts
 */
export function createCityScene({ W, H, moodId = 'day', seed = 7, interactive = true, panoramic = false }) {
  setFrame(W, H);
  const mood = getMood(moodId);
  const metrics = panoramic
    ? { WORLD_W: W, WORLD_H: H, baseCamX: 0, baseCamY: 0 }
    : computeWorldMetrics(W, H);
  const { WORLD_W, WORLD_H, baseCamX, baseCamY } = metrics;

  // 4 distinct receding background city layers (bg1 -> bg4) + sky + play + fore = 7 depth planes!
  const stack = layerStack({
    planes: 4,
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

  // Pulled-back vantage point: sleeker viaduct & railing closer to the bottom (~18% of 270p),
  // opening up a vast multi-layered Tokyo metropolis and big bright azure sky!
  const GROUND_Y = WORLD_H - 10;
  const RAIL_Y = GROUND_Y - 40;
  const VIADUCT_TOP = RAIL_Y - 1;

  /** Map canonical offsets (dx from horizontal center, dyFromBottom upward from bottom edge) to layer px. */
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
  let treeBoxesBg1 = [];
  /** @type {{ x: number, y: number }[]} */
  let steamVentsBg1 = [];
  /** @type {number[]} */
  let mastXs = [];
  let signalPos = [0, 0];
  let farBridgeY = 0;

  const stages = [
    // 1. SKY: vivid aozora banded gradient + airy layered cumulus shelves (like pixel-art-city + Shinkai)
    {
      name: 'sky',
      paint(ctx) {
        const L = ctx.layers.sky;
        const [, horizonY] = atLayer('sky', 0, 44);
        const skyH = Math.min(L.h, Math.max(120, horizonY + 18));

        skyGradient(L, 0, 0, L.w, L.h, skyRamp, {
          seam: 2,
          warp: 5,
          warpFreq: 0.0055,
          curve: 1.05,
          seed: seed + 11,
          glow: { x: L.w * 0.72, y: Math.max(24, horizonY - 120), r: Math.max(120, skyH * 0.68), steps: 2 },
        });

        const P = new Plate(L.w, L.h);
        const lightToward = [0.85, -0.65];

        // Delicate high-altitude cirrus veil near the top of the sky (breaks flat upper blue band calmly)
        cloudField(P, {
          top: 2,
          bottom: Math.min(L.h - 4, Math.max(48, horizonY - 165)),
          cover: 0.24,
          cell: [110, 16],
          light: lightToward,
          belly: 2,
          soft: 0.78,
          tones: { shade: 1, body: 2, lit: 3, rim: 4 },
          seed: seed + 199,
        });

        // Upper-sky layered cumulus ribbons (horizontal, atmospheric, framing the top calmly)
        cloudField(P, {
          top: Math.max(4, horizonY - 218),
          bottom: Math.min(L.h - 4, horizonY - 122),
          cover: 0.34,
          cell: [98, 28],
          light: lightToward,
          belly: 4,
          soft: 0.72,
          tones: { shade: 1, body: 2, lit: 3, rim: 4 },
          seed: seed + 123,
        });
        // Billowing mid-horizon cumulus towers rising behind the distant skyline
        cloudField(P, {
          top: Math.max(10, horizonY - 134),
          bottom: Math.min(L.h - 4, horizonY - 18),
          cover: 0.44,
          cell: [74, 34],
          light: lightToward,
          belly: 5,
          soft: 0.64,
          tones: { shade: 1, body: 2, lit: 3, rim: 4 },
          seed: seed + 109,
        });
        // Soft sunlit horizon mist clouds hugging the far skyline
        cloudField(P, {
          top: Math.max(14, horizonY - 68),
          bottom: Math.min(L.h - 4, horizonY + 12),
          cover: 0.46,
          cell: [108, 18],
          light: lightToward,
          belly: 3,
          soft: 0.68,
          tones: { shade: 1, body: 2, lit: 3, rim: 4 },
          seed: seed + 61,
        });

        P.flush(L, [R.cloud[0], R.cloud[1], R.cloud[3], R.cloud[5], R.cloud[6]]);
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

        // Soft distant mountain range peeking along the horizon
        for (let x = 0; x < L.w; x++) {
          const ridge = Math.round(16 + 11 * valueNoise(x * 0.011, 0.3, seed + 5));
          L.brush({ z: z + 0.012, occ: 0, nx: 0.2, ny: -0.7 });
          L.rect(x, baseY - ridge, 1, L.h - (baseY - ridge), R.glass[3]);
        }

        // Tall, wide distant horizon towers receding into daylight mist (like the huge back blocks in pixel-art-city!)
        /** @type {Array<{ dx: number, w: number, h: number, roof: any, ramp?: number[], body?: number, ant?: boolean }>} */
        const horizonGiants = [
          { dx: -255, w: 38, h: 118, roof: 'flat', ant: true },
          { dx: -195, w: 28, h: 136, roof: 'setback', ant: true },
          { dx: -142, w: 34, h: 102, roof: 'penthouse' },
          { dx: -82,  w: 26, h: 126, roof: 'flat', ant: true },
          { dx: -24,  w: 22, h: 98,  roof: 'slant' },
          { dx: 30,   w: 24, h: 90,  roof: 'penthouse' },
          { dx: 138,  w: 44, h: 132, roof: 'flat', ant: true },
          { dx: 196,  w: 32, h: 112, roof: 'setback' },
          { dx: 252,  w: 36, h: 128, roof: 'flat', ant: true },
        ];
        horizonGiants.forEach((g, i) => {
          const [gx] = atLayer('bg4', g.dx, 0);
          paintTower(L, {
            x: gx - (g.w >> 1),
            baseY: baseY + 26,
            w: g.w,
            h: g.h,
            z: z + (i % 2) * 0.002,
            ramp: R.glass,
            body: 3,
            sideShare: 0.26,
            pattern: 'panels',
            cell: 5,
            detail: 0.38,
            seed: seed + 150 + i * 11,
            roofStyle: g.roof,
            antenna: g.ant,
            windowScale: 'tiny',
          });
          if (g.ant) {
            beacons.push({ x: gx + Math.round(g.w * 0.12), y: baseY + 26 - g.h - 10, layer: 'bg4', phase: (i * 0.23) % 1, freq: 4 });
          }
        });

        // Dense low-to-mid continuous far horizon city belt connecting all distant towers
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
          });
          cx += tw - 1 + Math.floor(rng() * 3);
          idx++;
        }

        // Slender Tokyo-Tower-inspired lattice spire rising gracefully right-of-center (dx = +82)
        const [spireX, spireBaseY] = atLayer('bg4', 82, 42);
        const [tipX, tipY] = paintTokyoSpire(L, spireX, spireBaseY + 24, 134, z - 0.006, R);
        beacons.push({ x: tipX, y: tipY - 1, layer: 'bg4', phase: 0, freq: 6 });

        L.brush({ z: z + 0.015, occ: 0, nx: 0, ny: 0.2 });
        L.rect(0, baseY + 18, L.w, L.h - (baseY + 18), R.glass[2]);

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 22, soft: 4 });
        bakeRim(L, { dir: ENV.sun.dir, color: 0xeaf4ff, plane: true, width: 1, flank: 3, amount: 0.42, minThick: 6 });
      },
    },

    // 3. BG3: dense far-mid Shinjuku-style glass & concrete skyscrapers
    {
      name: 'bg3',
      paint(ctx) {
        const L = ctx.layers.bg3;
        const z = stack.planes.find((p) => p.name === 'bg3').z;
        const rng = ctx.fork('bg3_midskyline');
        const [, baseY] = atLayer('bg3', 0, 40);
        glintsBg3 = [];

        // Landmark hero skyline towers (finer scale so vantage point feels grand and panoramic!)
        /** @type {Array<{ dx: number, w: number, h: number, ramp: number[], body: number, roof: any, gloss?: number, ant?: boolean }>} */
        const bg3Heroes = [
          { dx: -320, w: 28, h: 108, ramp: R.glass, body: 3, roof: 'setback', gloss: 0.55 },
          { dx: -278, w: 22, h: 90,  ramp: R.concrete, body: 3, roof: 'penthouse' },
          { dx: -232, w: 30, h: 122, ramp: R.glass, body: 2, roof: 'slant', gloss: 0.6 },
          { dx: -176, w: 26, h: 118, ramp: R.concrete, body: 4, roof: 'spire', gloss: 0.4 },
          { dx: -136, w: 24, h: 94,  ramp: R.glass, body: 3, roof: 'setback', gloss: 0.55 },
          { dx: -96,  w: 22, h: 86,  ramp: R.warmWall, body: 3, roof: 'penthouse' },
          { dx: -52,  w: 20, h: 74,  ramp: R.glass, body: 3, roof: 'flat', gloss: 0.5 },
          { dx: -10,  w: 18, h: 66,  ramp: R.concrete, body: 3, roof: 'penthouse' },
          { dx: 36,   w: 20, h: 72,  ramp: R.glass, body: 3, roof: 'slant', gloss: 0.5 },
          { dx: 116,  w: 26, h: 102, ramp: R.glass, body: 2, roof: 'slant', gloss: 0.6 },
          { dx: 158,  w: 24, h: 124, ramp: R.concrete, body: 3, roof: 'setback', gloss: 0.4, ant: true },
          { dx: 198,  w: 30, h: 98,  ramp: R.glass, body: 3, roof: 'penthouse', gloss: 0.55 },
          { dx: 248,  w: 26, h: 112, ramp: R.warmWall, body: 3, roof: 'setback' },
          { dx: 294,  w: 30, h: 120, ramp: R.glass, body: 2, roof: 'spire', gloss: 0.6 },
        ];

        // Fill dense secondary bg3 skyline between heroes so there are no empty gaps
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
            ramp: idx % 3 === 0 ? R.concrete : R.glass,
            body: 3,
            sideShare: 0.28,
            pattern: 'panels',
            cell: 5,
            detail: 0.50,
            seed: seed + 340 + idx * 13,
            roofStyle: idx % 3 === 0 ? 'penthouse' : 'flat',
            windowScale: 'small',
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
            windowScale: 'small',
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

        // Subtle rooftop construction crane on the right-mid tower
        const [craneX] = atLayer('bg3', 158, 0);
        const craneBaseY = baseY + 26 - 124;
        L.brush({ z: z - 0.005, occ: 0, nx: 0.4, ny: -0.4 });
        L.rect(craneX + 3, craneBaseY - 15, 2, 15, R.steel[2]);
        L.line(craneX - 6, craneBaseY - 12, craneX + 20, craneBaseY - 19, R.steel[3], 1);

        L.brush({ z: z + 0.015, occ: 0, nx: 0, ny: 0.25 });
        L.rect(0, baseY + 20, L.w, L.h - (baseY + 20), R.steel[1]);

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 28, soft: 4 });
        bakeRim(L, { dir: ENV.sun.dir, color: 0xf4f8ff, plane: true, width: 1, flank: 5, amount: 0.5, minThick: 7 });
      },
    },

    // 4. BG2: dense mid-city commercial & apartment towers + distant elevated commuter shuttle bridge
    {
      name: 'bg2',
      paint(ctx) {
        const L = ctx.layers.bg2;
        const z = stack.planes.find((p) => p.name === 'bg2').z;
        const rng = ctx.fork('bg2_midcity');
        const [, baseY] = atLayer('bg2', 0, 38);

        // Continuous dense belt of varied mid-rise Japanese office & residential blocks (strong 9-11% depth band!)
        let cx = -14;
        let idx = 0;
        while (cx < L.w + 18) {
          const tw = 18 + Math.floor(rng() * 18);
          // Dip gently around center so Tokyo Tower & bg3/bg4 skyline shine through cleanly
          const distFromCenter = Math.abs(cx - L.w * 0.5) / (L.w * 0.5);
          const heightBias = Math.round(18 * Math.min(1, distFromCenter * 1.25));
          const th = 48 + Math.floor(rng() * 38) + heightBias;
          const rampPick = idx % 5 === 0 ? R.warmWall : idx % 2 === 0 ? R.concrete : R.glass;
          const roofPick = rng();
          const roofStyle = roofPick < 0.25 ? 'penthouse' : roofPick < 0.4 ? 'slant' : roofPick < 0.52 ? 'setback' : 'flat';
          paintTower(L, {
            x: cx,
            baseY: baseY + 26,
            w: tw,
            h: th,
            z: z + (idx % 3) * 0.003 - 0.003,
            ramp: rampPick,
            body: rampPick === R.glass ? 3 : 3,
            sideShare: 0.28,
            pattern: 'panels',
            cell: 5,
            detail: 0.68,
            gloss: rampPick === R.glass ? 0.5 : 0,
            seed: seed + 560 + idx * 17,
            roofStyle,
            tank: idx % 4 === 1,
            windowScale: 'small',
          });
          cx += tw - 2 + Math.floor(rng() * 5);
          idx++;
        }

        // Distant elevated monorail/commuter bridge running across bg2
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
        bakeRim(L, { dir: ENV.sun.dir, color: 0xfff5e0, plane: true, width: 2, flank: 5, amount: 0.55, minThick: 7 });
      },
    },

    // 5. BG1: closer Tokyo apartment rooftops, water tanks, vents & organic urban tree pockets
    {
      name: 'bg1',
      paint(ctx) {
        const L = ctx.layers.bg1;
        const z = stack.planes.find((p) => p.name === 'bg1').z;
        const rng = ctx.fork('bg1_nearblocks');
        const [, baseY] = atLayer('bg1', 0, 34);
        treeBoxesBg1 = [];
        steamVentsBg1 = [];

        // Dense carpet of near Japanese mid-rise rooftops (visible ~8-10% depth band behind viaduct)
        let cx = -16;
        let idx = 0;
        while (cx < L.w + 20) {
          const tw = 24 + Math.floor(rng() * 24);
          const edgeBoost = Math.abs(cx + tw * 0.5 - L.w * 0.5) > L.w * 0.34 ? 16 : 0;
          const th = 36 + Math.floor(rng() * 26) + edgeBoost;
          const isWarm = idx % 3 === 1;
          const isGlass = idx % 5 === 4;
          const ramp = isWarm ? R.warmWall : isGlass ? R.glass : R.concrete;
          const hasBalcony = !isGlass && idx % 2 === 0;
          paintTower(L, {
            x: cx,
            baseY: baseY + 24,
            w: tw,
            h: th,
            z: z + (idx % 2) * 0.004,
            ramp,
            body: isWarm ? 3 : 2,
            sideShare: 0.26,
            pattern: hasBalcony ? 'courses' : 'panels',
            cell: 6,
            detail: 0.86,
            seed: seed + 740 + idx * 23,
            roofStyle: idx % 3 === 0 ? 'penthouse' : 'flat',
            balcony: hasBalcony,
            tank: idx % 3 === 2,
            signColor: idx % 6 === 2 ? R.stripe[2] : idx % 6 === 5 ? R.towerRed[2] : null,
            windowScale: 'med',
          });
          if (idx % 4 === 1) {
            steamVentsBg1.push({ x: cx + Math.round(tw * 0.6), y: baseY + 24 - th - 2 });
          }
          cx += tw - 2 + Math.floor(rng() * 6);
          idx++;
        }

        // Organic sunlit emerald Tokyo park & street-tree canopies peeking between near blocks
        const treeSpecs = [
          { dx: -260, w: 30, h: 18 },
          { dx: -158, w: 26, h: 15 },
          { dx: -72,  w: 36, h: 21 },
          { dx: 18,   w: 24, h: 14 },
          { dx: 84,   w: 32, h: 19 },
          { dx: 168,  w: 34, h: 20 },
          { dx: 268,  w: 28, h: 16 },
        ];
        treeSpecs.forEach((ts, i) => {
          const [tx] = atLayer('bg1', ts.dx, 0);
          const x0 = tx - (ts.w >> 1);
          const y0 = baseY - 12 - ts.h;
          const crown = shapeEdge(shapeRect(x0, y0, ts.w, ts.h), { kind: 'scallop', amp: 4, cell: 7, seed: seed + 900 + i * 7 });
          paintSurface(
            L,
            crown,
            formRelief({ shape: crown, round: 5, bulge: 3, bumps: [[0.09, 2.8], [0.18, 1.4]], seed: seed + 910 + i }),
            {
              ramp: R.foliage,
              body: 3,
              pattern: patternOf('clumps', { cell: 5, seed: seed + 920 + i }),
              detail: 0.86,
              occ: 0,
            },
            { z: z - 0.015, origin: [x0, y0] },
          );
          if (x0 >= 2 && x0 + ts.w < L.w - 2 && y0 >= 2 && y0 + ts.h < L.h - 2) {
            treeBoxesBg1.push({ x: x0, y: y0, w: ts.w, h: ts.h });
          }
        });

        L.brush({ z: z + 0.016, occ: 0, nx: 0, ny: 0.3 });
        L.rect(0, baseY + 18, L.w, L.h - (baseY + 18), R.steel[0]);

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 36, soft: 5 });
        bakeRim(L, { dir: ENV.sun.dir, color: 0xfff6e2, plane: true, width: 2, flank: 6, amount: 0.58, minThick: 8 });
      },
    },

    // 6. PLAY PLANE (surface): Pulled-back concrete rail viaduct, piers, catenary masts, signal
    {
      name: 'viaduct',
      paint(ctx) {
        const P = ctx.layers.surface;
        mastXs = [];

        // Back acoustic barrier behind train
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

        // Steel rail tracks
        P.brush({ z: Z.SURFACE + 0.01, occ: 0, nx: 0, ny: -0.9 });
        P.rect(0, RAIL_Y, P.w, 2, R.steel[2]);
        P.rect(0, RAIL_Y - 1, P.w, 1, R.steel[4]);

        // Sleek pulled-back concrete viaduct girder deck (14 px tall, occ: 255)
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

        // Sunlit upper concrete deck lip
        const lipRect = shapeRect(0, VIADUCT_TOP + 1, P.w, 3);
        paintSurface(
          P,
          lipRect,
          formBevel(lipRect, { width: 1, profile: 'bevel' }),
          { ramp: R.concrete, body: 4, occ: OCC_CAST },
          { z: Z.FRONT + 0.04, origin: [0, VIADUCT_TOP] },
        );

        // Cast shadow soffit + steel underside flange + rhythmic girder ribs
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

        // Concrete support piers beneath deck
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

        // Slender overhead steel catenary masts (pulled-back proportions, in front of the train)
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
          // Cantilever steel arm + diagonal brace
          P.brush({ z: Z.FRONT + 0.02, occ: 0, nx: 0.1, ny: -0.75 });
          P.rect(mx - 12, mastTop + 5, 15, 2, R.steel[3]);
          P.rect(mx - 8, mastTop + 12, 10, 1, R.steel[2]);
          P.line(mx - 10, mastTop + 6, mx + 1, mastTop + 15, R.steel[2], 1);
          P.rect(mx - 9, mastTop + 7, 2, 2, R.train[4]);
        }

        // Trackside railway signal pole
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

    // 7. FOREGROUND PLANE (fore, z 0.19, parallax 1.10): Crisp dark steel safety railing + framing beam (~10% band)
    {
      name: 'fore',
      paint(ctx) {
        const F = ctx.layers.fore;
        const z = stack.layers.find((l) => l.name === 'fore').z;
        const [, railBotY] = atLayer('fore', 0, 0);
        const railH = 26;
        const topY = Math.max(0, railBotY - railH);

        // Lower steel beam along bottom edge (3 structured dark slate-navy tones)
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

        // Sleek upper + mid safety rails
        F.brush({ z: z - 0.003, occ: 0, nx: 0.2, ny: -0.85 });
        F.rect(0, topY, F.w, 2, R.steel[3]);
        F.brush({ z: z - 0.002, occ: 0, nx: 0, ny: 0.5 });
        F.rect(0, topY + 2, F.w, 1, R.steel[0]);
        F.brush({ z: z - 0.002, occ: 0, nx: 0.2, ny: -0.7 });
        F.rect(0, topY + 7, F.w, 2, R.steel[2]);

        // Fine vertical steel pickets & periodic heavier stanchion posts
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

  // Shared closed-form loop particles (rooftop vent steam wisps, life = 3s divides T = 12s)
  const steamParticles = loopParticles({ count: 16, life: 3, T: LOOP_T, seed: seed + 55 });

  // Styles for per-frame drawn living elements
  const ST_TRAIN_BODY = makeStyle({ z: Z.ACTOR, occ: OCC_CAST, emis: 0, shade: 'flat' });
  const ST_TRAIN_ROOF = makeStyle({ z: Z.ACTOR - 0.004, occ: OCC_CAST, emis: 0, shade: 'bevel' });
  const ST_TRAIN_LIT  = makeStyle({ z: Z.ACTOR - 0.006, occ: 0, emis: mood.activity.trainInteriorEmis, shade: 'flat' });
  const ST_TRAIN_LAMP = makeStyle({ z: Z.ACTOR - 0.008, occ: 0, emis: 118, shade: 'flat' });
  const ST_WIRE       = makeStyle({ z: Z.FRONT + 0.03, occ: 0, emis: 0, shade: 'flat' });
  const ST_SIGNAL     = makeStyle({ z: Z.FRONT + 0.01, occ: 0, emis: mood.activity.signalEmis, shade: 'flat' });

  /** Track last rendered train bounding box for pixelcore motion checks. */
  let lastTrainBox = { x: 0, y: RAIL_Y - 15, w: 238, h: 15 };

  /**
   * Draw the sleek 5-car Japanese commuter train (pulled-back scale: 15 px tall x 46 px/car)
   * at whole-px world coordinates, fully 2D-lit by sun & cloud shadows.
   * @param {any} r @param {number} t
   */
  function drawCommuterTrain(r, t) {
    const carCount = 5;
    const carW = 46;
    const carGap = 2;
    const totalW = carCount * carW + (carCount - 1) * carGap; // 238 px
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

      // Underbody bogies & skirt
      b.style(ST_TRAIN_BODY);
      b.rect(cx + 2, baseY - 2, carW - 4, 2, sl[0]);
      b.rect(cx + 6, baseY - 2, 8, 2, sl[1]);
      b.rect(cx + carW - 14, baseY - 2, 8, 2, sl[1]);

      // Brushed silver body shell
      b.rect(cx, topY + 2, carW, carH - 4, tr[3]);
      b.rect(cx + 1, topY + 2, carW - 2, 1, tr[4]);
      b.rect(cx, baseY - 4, carW, 2, tr[2]);

      // Aozora sky-blue livery stripe + crisp upper trim
      b.rect(cx, topY + 9, carW, 2, st[1]);
      b.rect(cx, topY + 9, carW, 1, st[2]);
      b.rect(cx, topY + 3, carW, 1, st[2]);

      // Rounded brushed-metal roof + HVAC units
      b.style(ST_TRAIN_ROOF);
      b.rect(cx + 1, topY, carW - 2, 2, tr[4]);
      b.rect(cx + 10, topY - 2, 10, 2, tr[3]);
      b.rect(cx + 27, topY - 2, 9, 2, tr[3]);

      // Diamond pantographs on cars 1 & 3 contacting overhead wire
      if (c === 1 || c === 3) {
        const px = cx + 22;
        b.style(ST_WIRE);
        b.line(px - 2, topY - 1, px + 1, topY - 5, 1, sl[2]);
        b.line(px + 1, topY - 5, px - 2, topY - 9, 1, sl[3]);
        b.rect(px - 4, topY - 10, 7, 1, sl[4]);
      }

      // Doors & dark reflective windows
      b.style(ST_TRAIN_BODY);
      const winY = topY + 4;
      for (const dx of [9, 21, 33]) {
        b.rect(cx + dx, topY + 3, 1, carH - 6, tr[1]);
        b.rect(cx + dx + 4, topY + 3, 1, carH - 6, tr[1]);
        b.rect(cx + dx + 1, winY, 3, 4, wd[0]);
        b.rect(cx + dx + 1, winY, 3, 1, wd[2]);
      }
      for (const [wx, ww] of [[3, 5], [15, 5], [27, 5], [39, 4]]) {
        if ((isFront && wx > 37) || (isRear && wx < 4)) continue;
        b.rect(cx + wx, winY, ww, 4, wd[0]);
        b.rect(cx + wx, winY, ww, 1, wd[3]);
        if (mood.activity.trainInteriorEmis > 0) {
          b.style(ST_TRAIN_LIT);
          b.rect(cx + wx + 1, winY + 1, Math.max(2, ww - 2), 2, tr[3]);
          b.style(ST_TRAIN_BODY);
        } else {
          b.rect(cx + wx + 1, winY + 1, Math.max(2, ww - 2), 1, wd[2]);
        }
      }

      // Coupling gangway
      if (!isFront) {
        b.rect(cx + carW, topY + 2, carGap, carH - 5, sl[0]);
      }

      // Front lead cab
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

      // Rear cab tail lights
      if (isRear) {
        b.style(ST_TRAIN_BODY);
        b.rect(cx, topY + 3, 4, 6, wd[0]);
        b.style(ST_TRAIN_LAMP);
        b.rect(cx, baseY - 5, 2, 2, R.signal[0]);
      }
    }
  }

  /**
   * Draw overhead contact wire + wind-swayed sagging catenary cable between masts.
   * @param {any} r @param {number} t
   */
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
        if (s % 2 === 0 && s < steps) {
          b.line(nx, ny, nx, contactY, 1, R.steel[1]);
        }
        px = nx;
        py = ny;
      }
    }
  }

  /**
   * Draw closed-form ambient motion across sky, bg4, bg3, bg2, bg1, and play planes.
   * @param {any} r @param {number} t
   */
  function drawAmbientMovers(r, t) {
    const camX = r.camera.x;
    const camY = r.camera.y;

    const layerToWorld = (/** @type {string} */ name, /** @type {number} */ lx, /** @type {number} */ ly) => {
      const def = stack.layers.find((l) => l.name === name);
      const p = def ? def.parallax : 1;
      return [Math.round(lx + camX * (1 - p)), Math.round(ly + camY * (1 - p))];
    };

    // 1. SKY: distant bird flock + subtle drifting sunlit high cirrus wisps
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
      // 2 px clusters so birds never read as lone-pixel specks
      r.fx.rect(wx, wy, 2, 2, R.steel[2], 0.80);
      r.fx.rect(wx - 2, wy - (wingUp ? 1 : 0), 2, 1, R.steel[3], 0.72);
      r.fx.rect(wx + 2, wy - (wingUp ? 1 : 0), 2, 1, R.steel[3], 0.72);
    }

    for (let i = 0; i < 3; i++) {
      const cu = cycle(t + i * (LOOP_T / 3), LOOP_T, 1);
      const clx = Math.round(baseCamX * skyP.parallax - 70 + cu * (W + 150));
      const cly = Math.round(baseCamY * skyP.parallax + 14 + i * 15);
      const [wx, wy] = layerToWorld('sky', clx, cly);
      const cw = 36 + (i % 2) * 20;
      r.fx.rect(wx, wy, cw, 1, R.cloud[6], 0.34);
      r.fx.rect(wx + 8, wy - 1, Math.round(cw * 0.50), 2, R.cloud[6], 0.28);
      r.fx.rect(wx + 10, wy + 1, Math.round(cw * 0.60), 1, R.cloud[4], 0.20);
    }

    // 2. BG4 & BG3: blinking red aviation beacons on Tokyo Tower & tall skyscrapers
    for (const bc of beacons) {
      const on = pulse(t, LOOP_T, bc.freq, bc.phase, 0.38);
      if (on > 0.1) {
        const [wx, wy] = layerToWorld(bc.layer, bc.x, bc.y);
        r.fx.rect(wx - 1, wy - 1, 2, 2, R.signal[0], 0.92);
        r.fx.rect(wx - 2, wy - 1, 4, 2, R.signal[0], 0.28);
      }
    }

    // 3. BG3: crisp sunlit glass pane glints
    for (const g of glintsBg3) {
      const tw = pulse(t, LOOP_T, 2, g.phase, 0.22);
      if (tw > 0.1) {
        const [wx, wy] = layerToWorld('bg3', g.x, g.y);
        r.fx.rect(wx, wy, 2, 2, R.cloud[6], 0.72);
      }
    }

    // 4. BG2: distant mid-ground commuter shuttle gliding right-to-left
    const bg2P = stack.layers.find((l) => l.name === 'bg2');
    const farSpan = W + 260;
    const farU = cycle(t + 2.0, LOOP_T, 1);
    const farLx = Math.round(baseCamX * bg2P.parallax + W + 90 - farU * farSpan);
    const [fwx, fwy] = layerToWorld('bg2', farLx, farBridgeY - 3);
    r.fx.rect(fwx, fwy, 36, 3, R.train[4], 0.85);
    r.fx.rect(fwx, fwy + 2, 36, 1, R.stripe[2], 0.78);
    r.fx.rect(fwx + 11, fwy, 1, 3, R.steel[2], 0.70);
    r.fx.rect(fwx + 23, fwy, 1, 3, R.steel[2], 0.70);

    // 5. BG1: rising rooftop exhaust steam wisps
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

    // 6. PLAY: railway signal aspect
    const sigAmber = pulse(t + 1.0, LOOP_T, 1, 0.78, 0.20) > 0.2;
    const b = r.batch;
    b.style(ST_SIGNAL);
    b.rect(signalPos[0], signalPos[1] + (sigAmber ? 0 : 3), 2, 2, sigAmber ? R.signal[1] : R.signal[2]);
  }

  /** @type {any} */ let life = null;
  /** @type {any[]} */ let warps = [];
  /** @type {any} */ let fullBaked = null;
  const pointerState = { nx: 0, ny: 0, curX: 0, curY: 0 };
  const drawFlags = { train: true, wires: true, ambient: true, trainXOverride: /** @type {number | null} */ (null) };

  /**
   * Clone a baked layer keeping only pixels whose depth byte passes `pred(zb)`.
   * Used by the offline layer exporter to split viaduct_back vs viaduct_front cleanly.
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

  /** @param {any} app */
  const factory = (app) => {
    const cam = { x: baseCamX, y: baseCamY };

    const scene = {
      camera: cam,
      /** @param {number} nx @param {number} ny */
      setPointer(nx, ny) {
        pointerState.nx = Math.max(-1, Math.min(1, nx));
        pointerState.ny = Math.max(-1, Math.min(1, ny));
      },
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
        const bg1Layer = baked.buffers.bg1;
        const bg1Plane = stack.planes.find((p) => p.name === 'bg1');
        if (bg1Layer) {
          for (const tb of treeBoxesBg1) {
            warps.push(life.add(createWarp({
              layer: bg1Layer,
              name: 'bg1',
              plane: bg1Plane,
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
        if (interactive && app.timeOverride === null) {
          const maxDx = Math.min(16, Math.floor((WORLD_W - W) / 2) - 4);
          const maxDy = Math.min(5, Math.max(0, baseCamY));
          pointerState.curX += (pointerState.nx * maxDx - pointerState.curX) * 0.08;
          pointerState.curY += (pointerState.ny * maxDy - pointerState.curY) * 0.08;
          cam.x = baseCamX + Math.round(pointerState.curX);
          cam.y = baseCamY + Math.round(pointerState.curY);
        } else {
          cam.x = baseCamX;
          cam.y = baseCamY;
        }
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
      /**
       * Isolate one named export layer on the active WebGL2 renderer so scripts/export-layers.mjs
       * can capture crisp pre-lit, palette-snapped PNGs in a single Chrome session.
       * @param {'all'|'sky'|'bg4'|'bg3'|'bg2'|'bg1'|'viaduct_back'|'viaduct_front'|'train'|'fore'} id
       */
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
      /** Return scene geometry & mood metadata needed by the lightweight 2D Canvas runtime. */
      exportMetadata() {
        const layerParallax = Object.fromEntries(stack.layers.map((/** @type {any} */ l) => [l.name, l.parallax]));
        return {
          moodId: mood.id,
          moodLabel: mood.label,
          loopT: LOOP_T,
          world: [WORLD_W, WORLD_H],
          skyZenith: `#${mood.skyStops[0].toString(16).padStart(6, '0')}`,
          ui: mood.ui,
          parallax: layerParallax,
          railY: RAIL_Y,
          farBridgeY,
          mastXs,
          signalPos,
          beacons,
          glintsBg3,
          steamVentsBg1,
          treeBoxesBg1,
          colors: {
            signal: R.signal,
            cloud: R.cloud,
            steel: R.steel,
            train: R.train,
            stripe: R.stripe,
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
        trees: treeBoxesBg1.length,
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
