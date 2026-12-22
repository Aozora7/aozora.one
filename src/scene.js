// @ts-check
/**
 * Multi-layer procedural Tokyo daytime cityscape ("aozora") with seamless 12 s loop.
 *
 * Composed strictly from pixelcore's 6 families:
 *   PLANES   sky (1.0) · bg3 (0.92) · bg2 (0.80) · bg1 (0.68) · surface/play (0.30-0.56) · fore (0.19)
 *   SHAPES   varied tower silhouettes, tapered lattice spire, scalloped clouds, viaduct, parapet
 *   FORMS    turned dual-face formPlane buildings, formBevel roofs/girders, formRound tanks, cloud relief
 *   MATERIAL panel curtain walls, concrete courses, foliage clumps, brushed metal train, gloss/emissive
 *   LIGHT    daylight keyLight + cloud shadow cookie + baked far key shade & rim + subtle train nose pool
 *   MOTION   12 s closed-form seamless loop on every plane (clouds/birds, beacons, far train, foliage/steam,
 *            foreground commuter train & catenary sway) + optional smooth whole-px mouse parallax
 */
import {
  setFrame, bakeScene, layerStack, registerPalette, rampFrom, makeRng, valueNoise,
  shapeRect, shapePoly, shapeEdge, formFlat, formPlane, formRound, formBevel, formRelief,
  patternOf, paintSurface, skyGradient, cloudField, Plate, bakeRim, bakeOcclusion,
  castKeyShade, createWind, createLife, createField, createWarp,
  Z, OCC_CAST, makeStyle, hexToLinear, cycle, wave, pulse, loopParticles, loopWind,
  withUrlEnv,
} from '../engine/pixelcore.js';
import { getMood, buildMoodEnv, buildMoodPalette } from './moods.js';

export const LOOP_T = 12;

/**
 * Compute panoramic world dimensions and base camera anchor for any internal viewport [W, H].
 * Anchors the viaduct & skyline cleanly to the bottom while expanding sky upward for portrait
 * viewports and expanding skyline horizontally for ultrawide viewports.
 * @param {number} W @param {number} H
 */
export function computeWorldMetrics(W, H) {
  const WORLD_W = Math.max(W + 80, 760);
  const WORLD_H = Math.max(H + 28, 340);
  const baseCamX = Math.round((WORLD_W - W) / 2);
  const baseCamY = Math.max(0, WORLD_H - H - 8);
  return { WORLD_W, WORLD_H, baseCamX, baseCamY };
}

/**
 * Helper to paint a two-sided 3D skyscraper / Tokyo building using dual turned formPlane faces
 * so the key light models lit vs shaded sides cleanly (no flat cutouts).
 * @param {any} pb
 * @param {{ x: number, baseY: number, w: number, h: number, z: number, ramp: number[], body: number,
 *   sideShare?: number, pattern?: 'panels'|'courses'|'none', cell?: number, detail?: number,
 *   gloss?: number, seed: number, roofStyle?: 'flat'|'setback'|'slant'|'spire'|'penthouse',
 *   balcony?: boolean, tank?: boolean, signColor?: number|null, shade?: boolean }} o
 */
function paintTower(pb, o) {
  const { x, baseY, w, h, z, ramp, body, seed } = o;
  const topY = baseY - h;
  const sideShare = o.sideShare ?? 0.30;
  const sideW = Math.max(3, Math.round(w * sideShare));
  const frontW = Math.max(4, w - sideW);
  const detail = o.detail ?? 1;
  const cell = o.cell ?? 6;
  const patKind = o.pattern ?? 'panels';
  const pat = detail >= 0.45 && patKind !== 'none'
    ? patternOf(patKind, { cell, jitter: 0.05, relief: detail > 0.7 ? 2 : 1, seed })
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

  // Left side (shaded, facing away from upper-right key)
  const leftShape = shapeRect(x, topY, sideW, h);
  paintSurface(
    pb,
    leftShape,
    formPlane({ origin: [x, topY], yaw: 58, pitch: 0 }),
    { ...matBase, body: Math.max(1, body - 1) },
    { z: z + 0.004, origin: [x, topY] },
  );

  // Right front face (lit, facing toward upper-right key)
  const frontX = x + sideW;
  const frontShape = shapeRect(frontX, topY, frontW, h);
  paintSurface(
    pb,
    frontShape,
    formPlane({ origin: [frontX, topY], yaw: -24, pitch: 0 }),
    matBase,
    { z, origin: [frontX, topY] },
  );

  // Crisp roof cornice / parapet bevel
  const capH = Math.max(2, Math.min(4, Math.round(h * 0.04)));
  const capShape = shapeRect(x, topY, w, capH);
  paintSurface(
    pb,
    capShape,
    formBevel(capShape, { width: 2, profile: 'bevel' }),
    { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
    { z: z - 0.004, origin: [x, topY] },
  );

  // Crisp window bands on front face (unlit albedo dark glass strips; sun light models them naturally)
  if (detail >= 0.55 && frontW >= 10 && h >= 18) {
    const winStepY = detail > 0.75 ? 6 : 5;
    const winStepX = detail > 0.75 ? 5 : 4;
    const winH = detail > 0.75 ? 3 : 2;
    const winW = detail > 0.75 ? 3 : 2;
    const rng = makeRng(seed + 101);
    pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.25, ny: -0.25 });
    for (let wy = topY + capH + 3; wy < baseY - 6; wy += winStepY) {
      if (o.balcony) {
        // Recessed horizontal Tokyo apartment balcony band
        pb.rect(frontX + 2, wy, Math.max(2, frontW - 4), 2, ramp[Math.max(0, body - 2)]);
        pb.rect(frontX + 2, wy + 2, Math.max(2, frontW - 4), 1, ramp[Math.min(ramp.length - 1, body + 1)]);
      } else {
        for (let wx = frontX + 2; wx < x + w - winW - 1; wx += winStepX) {
          const r = rng();
          const tone = r < 0.14
            ? ramp[Math.min(ramp.length - 1, body + 2)] // bright sky reflection pane
            : ramp[Math.max(0, body - 2)];               // dark recessed glass pane
          pb.rect(wx, wy, winW, winH, tone);
        }
      }
    }
    // Subtle dark window slits on shaded left flank
    if (sideW >= 7) {
      pb.brush({ z: z + 0.003, occ: 0, emis: 0, nx: -0.7, ny: 0 });
      for (let wy = topY + capH + 3; wy < baseY - 6; wy += winStepY) {
        pb.rect(x + 2, wy, Math.max(2, sideW - 4), Math.max(1, winH - 1), ramp[Math.max(0, body - 3)]);
      }
    }
  }

  // Roof silhouettes & rooftop structures (avoid flat box monotony)
  const roof = o.roofStyle ?? 'flat';
  if (roof === 'setback' && w >= 16) {
    const sw = Math.round(w * 0.62);
    const sh = Math.max(10, Math.round(h * 0.22));
    const sx = x + Math.round((w - sw) * 0.52);
    paintTower(pb, {
      x: sx, baseY: topY + 1, w: sw, h: sh, z: z - 0.002, ramp, body: Math.min(ramp.length - 1, body),
      sideShare: 0.32, pattern: patKind, cell, detail, gloss: o.gloss, seed: seed + 17, roofStyle: 'penthouse',
    });
  } else if (roof === 'spire' && w >= 14) {
    const sw = Math.round(w * 0.56);
    const sh = Math.max(12, Math.round(h * 0.24));
    const sx = x + Math.round((w - sw) * 0.5);
    paintTower(pb, {
      x: sx, baseY: topY + 1, w: sw, h: sh, z: z - 0.002, ramp, body,
      sideShare: 0.32, pattern: patKind, cell, detail, gloss: o.gloss, seed: seed + 23, roofStyle: 'flat',
    });
    // Tapered crown + needle antenna
    const cw = Math.max(6, Math.round(sw * 0.45));
    const ch = Math.max(8, Math.round(sh * 0.55));
    const cx = sx + Math.round((sw - cw) * 0.5);
    paintSurface(
      pb,
      shapeRect(cx, topY - sh - ch + 1, cw, ch),
      formRound({ of: 'cylinder', box: [cx, topY - sh - ch + 1, cw, ch] }),
      { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
      { z: z - 0.003 },
    );
    pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: 0.3, ny: -0.6 });
    const antX = cx + (cw >> 1);
    pb.rect(antX, topY - sh - ch - 14, 2, 15, ramp[Math.min(ramp.length - 1, body + 1)]);
  } else if (roof === 'slant' && w >= 14) {
    const slantH = Math.max(6, Math.round(w * 0.34));
    const poly = shapePoly([[x, topY + 1], [x + w, topY + 1], [x + w, topY - slantH]]);
    paintSurface(
      pb,
      poly,
      formPlane({ origin: [x, topY - slantH], yaw: -18, pitch: 28 }),
      { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
      { z: z - 0.003 },
    );
  } else if (roof === 'penthouse' && w >= 14) {
    const pw = Math.max(6, Math.round(w * 0.38));
    const ph = Math.max(5, Math.round(w * 0.22));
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
      shapeRect(px, topY - ph + 1, Math.max(2, Math.round(pw * 0.35)), ph),
      formPlane({ origin: [px, topY - ph], yaw: 58, pitch: 0 }),
      { ramp, body: Math.max(1, body - 1), occ: 0 },
      { z: z - 0.001 },
    );
  }

  // Rooftop cylindrical water tank on near/mid buildings
  if (o.tank && w >= 18) {
    const tw = 7, th = 6;
    const tx = x + Math.round(w * 0.2);
    const ty = topY - th - 2;
    pb.brush({ z: z - 0.002, occ: 0, nx: 0, ny: 0 });
    pb.rect(tx + 1, topY - 3, 2, 3, ramp[1]);
    pb.rect(tx + tw - 3, topY - 3, 2, 3, ramp[1]);
    paintSurface(
      pb,
      shapeRect(tx, ty, tw, th),
      formRound({ of: 'cylinder', box: [tx, ty, tw, th], bands: 3 }),
      { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
      { z: z - 0.003 },
    );
  }

  // Optional clean vertical accent signboard on near blocks (no unreadable text)
  if (o.signColor && frontW >= 14 && h >= 28) {
    const sw = 4, sh = Math.min(18, Math.round(h * 0.4));
    const sx = x + w - sw - 2, sy = topY + capH + 5;
    pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: 0.35, ny: -0.2 });
    pb.rect(sx, sy, sw, sh, o.signColor);
    pb.rect(sx + 1, sy + 2, sw - 2, sh - 4, ramp[ramp.length - 1]);
  }
}

/**
 * Paint a tapered Tokyo-Tower-inspired red-and-white lattice communications tower on bg3.
 * Returns the tip coordinate [tipX, tipY] in bg3 layer px for the blinking aviation beacon.
 * @param {any} pb @param {number} cx @param {number} baseY @param {number} h @param {number} z @param {any} R
 */
function paintTokyoSpire(pb, cx, baseY, h, z, R) {
  const topY = baseY - h;
  const red = R.towerRed;
  const white = R.train;

  // Sweep tower rows from base to antenna tip with authentic Eiffel/Tokyo Tower concave curve
  pb.brush({ z, occ: 0, emis: 0 });
  for (let row = 0; row < h; row++) {
    const u = row / h; // 0 at top tip, 1 at base
    const y = topY + row;
    let halfW;
    if (u < 0.22) {
      halfW = 1; // antenna spire
    } else {
      const t = (u - 0.22) / 0.78;
      halfW = Math.max(2, Math.round(2 + 16 * Math.pow(t, 1.85)));
    }

    // Alternating international orange-red & crisp white bands (5 classic bands)
    const band = Math.floor(u * 7);
    const isRed = band % 2 === 1;
    const ramp = isRed ? red : white;
    const litTone = ramp[Math.min(ramp.length - 1, isRed ? 3 : 4)];
    const midTone = ramp[Math.min(ramp.length - 1, isRed ? 2 : 3)];
    const shadeTone = ramp[Math.max(0, isRed ? 1 : 2)];

    if (u < 0.22) {
      pb.brush({ z, occ: 0, nx: 0.4, ny: -0.4 });
      pb.rect(cx - 1, y, 2, 1, litTone);
    } else {
      // Left shaded strut, right sunlit strut, plus diagonal lattice cross-bracing
      const legW = Math.max(2, Math.round(halfW * 0.28));
      pb.brush({ z, occ: 0, nx: -0.65, ny: -0.2 });
      pb.rect(cx - halfW, y, legW, 1, shadeTone);
      pb.brush({ z, occ: 0, nx: 0.65, ny: -0.35 });
      pb.rect(cx + halfW - legW, y, legW, 1, litTone);

      // Open arch near base vs criss-cross truss higher up
      if (u < 0.86) {
        const phase = (row % 6);
        const span = Math.max(0, halfW - legW);
        if (phase === 0 || phase === 3) {
          pb.brush({ z: z + 0.002, occ: 0, nx: 0.1, ny: -0.2 });
          pb.rect(cx - span, y, span * 2, 1, midTone);
        } else if (span >= 3) {
          // X-bracing diagonal bars (2 px thick clusters so no lone-px speckle)
          const dx = Math.round((phase / 6) * span);
          pb.brush({ z: z + 0.002, occ: 0, nx: 0.2, ny: -0.2 });
          pb.rect(cx - dx - 1, y, 2, 1, midTone);
          pb.rect(cx + dx - 1, y, 2, 1, litTone);
        }
      }
    }
  }

  // Upper observation deck (~36% from top) & Main observation deck (~58% from top)
  const deck1Y = topY + Math.round(h * 0.35);
  const deck2Y = topY + Math.round(h * 0.56);
  for (const [dy, dw, dh] of [[deck1Y, 10, 5], [deck2Y, 18, 7]]) {
    paintSurface(
      pb,
      shapeRect(cx - (dw >> 1), dy, dw, dh),
      formBevel(shapeRect(cx - (dw >> 1), dy, dw, dh), { width: 2, profile: 'bevel' }),
      { ramp: white, body: 3, occ: 0 },
      { z: z - 0.003 },
    );
    // Dark observation window ribbon
    pb.brush({ z: z - 0.004, occ: 0, nx: 0.3, ny: -0.2 });
    pb.rect(cx - (dw >> 1) + 2, dy + 2, dw - 4, Math.max(2, dh - 4), R.windowDk[1]);
  }

  return [cx, topY];
}

/**
 * Create the complete pixelcore scene definition for any viewport [W, H] and mood id.
 * @param {{ W: number, H: number, moodId?: string, seed?: number, interactive?: boolean }} opts
 */
export function createCityScene({ W, H, moodId = 'day', seed = 7, interactive = true }) {
  setFrame(W, H);
  const mood = getMood(moodId);
  const { WORLD_W, WORLD_H, baseCamX, baseCamY } = computeWorldMetrics(W, H);

  const stack = layerStack({
    planes: [
      { name: 'bg1', z: 0.68, parallax: 0.75, detail: 0.84, floor: 0.10, color: mood.haze.color },
      { name: 'bg2', z: 0.80, parallax: 0.50, detail: 0.64, floor: 0.26, color: mood.haze.color },
      { name: 'bg3', z: 0.92, parallax: 0.25, detail: 0.42, floor: 0.42, color: mood.haze.color },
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

  // Anchor vertical geometry relative to bottom of viewport so 21:9, 16:9, and 9:16 all frame cleanly
  const GROUND_Y = WORLD_H - 10;          // bottom anchor in world px
  const RAIL_Y = GROUND_Y - 54;           // top of rail tracks where commuter train wheels sit
  const VIADUCT_TOP = RAIL_Y - 1;
  const VIADUCT_BOT = GROUND_Y - 22;

  /** Map canonical offsets (dx from horizontal center, dyFromBottom upward from bottom edge) to layer px. */
  const atLayer = (/** @type {string} */ layerName, /** @type {number} */ dxFromCenter, /** @type {number} */ dyFromBottom) => {
    const def = stack.layers.find((l) => l.name === layerName);
    const p = def ? def.parallax : 1;
    const sx = W / 2 + dxFromCenter;
    const sy = H - dyFromBottom;
    return [Math.round(baseCamX * p + sx), Math.round(baseCamY * p + sy)];
  };

  /** @type {{ x: number, y: number, phase: number, freq: number }[]} */
  let beaconsBg3 = [];
  /** @type {{ x: number, y: number, phase: number }[]} */
  let glintsBg2 = [];
  /** @type {{ x: number, y: number, w: number, h: number }[]} */
  let treeBoxesBg1 = [];
  /** @type {{ x: number, y: number }[]} */
  let steamVentsBg1 = [];
  /** @type {number[]} */
  let mastXs = [];
  let signalPos = [0, 0];
  let farBridgeY = 0;

  const stages = [
    // 1. SKY: vivid aozora banded gradient + towering Makoto Shinkai cumulus clouds
    {
      name: 'sky',
      paint(ctx) {
        const L = ctx.layers.sky;
        const [, horizonY] = atLayer('sky', 0, 56);
        const skyH = Math.min(L.h, Math.max(120, horizonY + 18));

        // Banded azure sky with subtle warm sunlit glow upper-right
        skyGradient(L, 0, 0, L.w, L.h, skyRamp, {
          seam: 6,
          warp: 4,
          warpFreq: 0.005,
          curve: 1.15,
          seed: seed + 11,
          glow: { x: L.w * 0.78, y: Math.max(24, horizonY - 170), r: Math.max(110, skyH * 0.62), steps: 2 },
        });

        // Sculpted summer cumulus cloud banks across the full sky width (zero vertical clipping!)
        const P = new Plate(L.w, L.h);
        const lightToward = [0.85, -0.65]; // pointing toward upper-right sun

        // Dramatic billowing upper-mid cumulus towers spanning continuously across the sky
        cloudField(P, {
          top: Math.max(8, horizonY - 205),
          bottom: Math.min(L.h - 4, horizonY - 8),
          cover: 0.45,
          cell: [82, 46],
          light: lightToward,
          belly: 6,
          soft: 0.64,
          tones: { shade: 1, body: 2, lit: 3, rim: 4 },
          seed: seed + 109,
        });
        // Softer lower horizon cumulus shelf glowing near the skyline
        cloudField(P, {
          top: Math.max(12, horizonY - 96),
          bottom: Math.min(L.h - 4, horizonY + 10),
          cover: 0.48,
          cell: [96, 26],
          light: lightToward,
          belly: 4,
          soft: 0.62,
          tones: { shade: 1, body: 2, lit: 3, rim: 4 },
          seed: seed + 61,
        });

        // Flush cloud plate onto sky buffer (index 1..4 -> cool blue shade to crisp sunlit white rim)
        P.flush(L, [R.cloud[0], R.cloud[1], R.cloud[3], R.cloud[5], R.cloud[6]]);
      },
    },

    // 2. BG3: distant hazy Tokyo horizon skyline + iconic red-and-white lattice tower
    {
      name: 'bg3',
      paint(ctx) {
        const L = ctx.layers.bg3;
        const z = stack.planes.find((p) => p.name === 'bg3').z;
        const rng = ctx.fork('bg3_towers');
        beaconsBg3 = [];

        const [, baseY] = atLayer('bg3', 0, 56);

        // Soft distant mountain/horizon ridge peeking behind far skyline
        for (let x = 0; x < L.w; x++) {
          const ridge = Math.round(14 + 10 * valueNoise(x * 0.012, 0.3, seed + 5));
          L.brush({ z: z + 0.012, occ: 0, nx: 0.2, ny: -0.7 });
          L.rect(x, baseY - ridge, 1, L.h - (baseY - ridge), R.glass[3]);
        }

        // Dense distant skyline silhouettes across full layer width (varied heights, setbacks, spires)
        let cursor = -10;
        let idx = 0;
        while (cursor < L.w + 16) {
          const tw = 12 + Math.floor(rng() * 20);
          const th = 36 + Math.floor(rng() * 58);
          const isGlass = rng() > 0.35;
          const roofPick = rng();
          const roofStyle = roofPick < 0.25 ? 'setback' : roofPick < 0.4 ? 'slant' : roofPick < 0.55 ? 'penthouse' : 'flat';
          paintTower(L, {
            x: cursor,
            baseY: baseY + 26,
            w: tw,
            h: th,
            z: z + (idx % 2) * 0.003,
            ramp: isGlass ? R.glass : R.concrete,
            body: isGlass ? 3 : 4,
            sideShare: 0.30,
            pattern: 'panels',
            cell: 6,
            detail: 0.42,
            seed: seed + 200 + idx * 13,
            roofStyle,
          });
          if (th > 76 && idx % 2 === 0) {
            beaconsBg3.push({ x: cursor + (tw >> 1), y: baseY + 26 - th - 4, phase: (idx * 0.27) % 1, freq: 4 });
          }
          cursor += tw - 2 + Math.floor(rng() * 6);
          idx++;
        }

        // Signature Tokyo-Tower-inspired red-and-white lattice spire at dx = +78 (visible on desktop & portrait!)
        const [spireX, spireBaseY] = atLayer('bg3', 78, 52);
        const [tipX, tipY] = paintTokyoSpire(L, spireX, spireBaseY + 26, 148, z - 0.008, R);
        beaconsBg3.push({ x: tipX, y: tipY - 1, phase: 0, freq: 6 });

        // Solid city ground foundation below horizon so sky never peeks under the viaduct
        L.brush({ z: z + 0.015, occ: 0, nx: 0, ny: 0.2 });
        L.rect(0, baseY + 18, L.w, L.h - (baseY + 18), R.glass[1]);

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 28, soft: 4 });
        bakeRim(L, { dir: ENV.sun.dir, color: 0xe6f2ff, plane: true, width: 1, flank: 4, amount: 0.45, minThick: 6 });
      },
    },

    // 3. BG2: mid-ground Shinjuku-inspired glass & concrete skyscrapers + distant commuter bridge
    {
      name: 'bg2',
      paint(ctx) {
        const L = ctx.layers.bg2;
        const z = stack.planes.find((p) => p.name === 'bg2').z;
        const [, baseY] = atLayer('bg2', 0, 48);
        glintsBg2 = [];

        // Hero landmarks placed by offset from center dx so composition stays balanced on every aspect ratio
        /** @type {Array<{ dx: number, w: number, h: number, ramp: number[], body: number, roof: any, gloss?: number, tank?: boolean }>} */
        const heroTowers = [
          // Left panoramic wing (visible on ultrawide & 16:9)
          { dx: -320, w: 36, h: 126, ramp: R.glass, body: 3, roof: 'setback', gloss: 0.55 },
          { dx: -272, w: 28, h: 98, ramp: R.concrete, body: 3, roof: 'penthouse' },
          { dx: -228, w: 42, h: 146, ramp: R.glass, body: 2, roof: 'slant', gloss: 0.6 },
          { dx: -178, w: 30, h: 112, ramp: R.warmWall, body: 3, roof: 'penthouse', tank: true },
          // Hero left-of-center Shinjuku setback spire (inspired by NTT DoCoMo Yoyogi)
          { dx: -132, w: 34, h: 138, ramp: R.concrete, body: 4, roof: 'spire', gloss: 0.4 },
          { dx: -86, w: 32, h: 104, ramp: R.glass, body: 3, roof: 'setback', gloss: 0.6 },
          // Center vista valley: lower mid-rises so sky, clouds, and bg3 Tokyo Tower breathe!
          { dx: -44, w: 26, h: 72, ramp: R.concrete, body: 3, roof: 'penthouse' },
          { dx: 18, w: 28, h: 78, ramp: R.glass, body: 3, roof: 'flat', gloss: 0.5 },
          // Right-of-center framing towers (leaving clean gap around Tokyo Tower at dx +78!)
          { dx: 126, w: 36, h: 124, ramp: R.glass, body: 2, roof: 'slant', gloss: 0.65 },
          { dx: 172, w: 30, h: 148, ramp: R.concrete, body: 3, roof: 'setback', gloss: 0.4 },
          { dx: 214, w: 40, h: 116, ramp: R.glass, body: 3, roof: 'penthouse', gloss: 0.6 },
          // Right panoramic wing (visible on ultrawide)
          { dx: 266, w: 34, h: 134, ramp: R.warmWall, body: 3, roof: 'setback' },
          { dx: 314, w: 42, h: 150, ramp: R.glass, body: 2, roof: 'spire', gloss: 0.6 },
        ];

        heroTowers.forEach((t, i) => {
          const [tx] = atLayer('bg2', t.dx, 0);
          const x = tx - (t.w >> 1);
          paintTower(L, {
            x,
            baseY: baseY + 28,
            w: t.w,
            h: t.h,
            z: z + (i % 3) * 0.004 - 0.004,
            ramp: t.ramp,
            body: t.body,
            sideShare: 0.30,
            pattern: 'panels',
            cell: 6,
            detail: 0.66,
            gloss: t.gloss,
            seed: seed + 400 + i * 19,
            roofStyle: t.roof,
            tank: t.tank,
          });
          // Register crisp glass glint coordinates on sunlit right faces
          if (t.gloss && t.gloss >= 0.5) {
            glintsBg2.push({
              x: x + Math.round(t.w * 0.68),
              y: baseY + 28 - Math.round(t.h * 0.62),
              phase: (i * 0.19) % 1,
            });
          }
        });

        // Subtle rooftop construction crane silhouette on the right-mid tower (Tokyo skyline hallmark)
        const [craneX] = atLayer('bg2', 172, 0);
        const craneBaseY = baseY + 28 - 148;
        L.brush({ z: z - 0.005, occ: 0, nx: 0.4, ny: -0.4 });
        L.rect(craneX + 4, craneBaseY - 18, 2, 18, R.steel[2]);
        L.line(craneX - 8, craneBaseY - 14, craneX + 24, craneBaseY - 22, R.steel[3], 1);
        L.line(craneX + 5, craneBaseY - 18, craneX + 22, craneBaseY - 21, R.steel[2], 1);

        // Distant elevated highway/monorail beam across bg2 for subtle mid-plane commuter motion
        farBridgeY = baseY - 22;
        paintSurface(
          L,
          shapeRect(0, farBridgeY, L.w, 5),
          formBevel(shapeRect(0, farBridgeY, L.w, 5), { width: 2, profile: 'bevel' }),
          { ramp: R.concrete, body: 3, occ: 0 },
          { z: z - 0.012 },
        );

        // Shaded lower city base below viaduct level
        L.brush({ z: z + 0.014, occ: 0, nx: 0, ny: 0.25 });
        L.rect(0, baseY + 24, L.w, L.h - (baseY + 24), R.steel[1]);

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 36, soft: 5 });
        bakeRim(L, { dir: ENV.sun.dir, color: 0xfff4dc, plane: true, width: 2, flank: 6, amount: 0.55, minThick: 8 });
      },
    },

    // 4. BG1: closer Tokyo apartment/commercial blocks + urban green tree belt + rooftop vents
    {
      name: 'bg1',
      paint(ctx) {
        const L = ctx.layers.bg1;
        const z = stack.planes.find((p) => p.name === 'bg1').z;
        const [, baseY] = atLayer('bg1', 0, 44);
        treeBoxesBg1 = [];
        steamVentsBg1 = [];

        /** @type {Array<{ dx: number, w: number, h: number, ramp: number[], body: number, balcony?: boolean, tank?: boolean, sign?: number|null, roof?: any, vent?: boolean }>} */
        const nearBlocks = [
          { dx: -340, w: 54, h: 86, ramp: R.concrete, body: 3, balcony: true, tank: true, roof: 'penthouse' },
          { dx: -278, w: 46, h: 72, ramp: R.warmWall, body: 3, balcony: true, sign: R.stripe[2] },
          { dx: -214, w: 56, h: 92, ramp: R.concrete, body: 2, balcony: false, tank: true, roof: 'penthouse', vent: true },
          { dx: -156, w: 48, h: 68, ramp: R.warmWall, body: 3, balcony: true, sign: R.towerRed[2] },
          { dx: -102, w: 44, h: 58, ramp: R.concrete, body: 3, balcony: true, tank: true },
          { dx: -32,  w: 52, h: 54, ramp: R.warmWall, body: 2, balcony: true, roof: 'penthouse', vent: true },
          { dx: 34,   w: 48, h: 62, ramp: R.concrete, body: 3, balcony: true, tank: true },
          { dx: 108,  w: 54, h: 76, ramp: R.concrete, body: 2, balcony: false, sign: R.stripe[1], roof: 'penthouse' },
          { dx: 170,  w: 48, h: 66, ramp: R.warmWall, body: 3, balcony: true, tank: true, vent: true },
          { dx: 232,  w: 56, h: 88, ramp: R.concrete, body: 3, balcony: true, roof: 'penthouse' },
          { dx: 298,  w: 52, h: 78, ramp: R.glass, body: 3, balcony: false, sign: R.towerRed[2] },
          { dx: 356,  w: 54, h: 84, ramp: R.concrete, body: 2, balcony: true, tank: true },
        ];

        nearBlocks.forEach((b, i) => {
          const [bx] = atLayer('bg1', b.dx, 0);
          const x = bx - (b.w >> 1);
          paintTower(L, {
            x,
            baseY: baseY + 26,
            w: b.w,
            h: b.h,
            z: z + (i % 2) * 0.005,
            ramp: b.ramp,
            body: b.body,
            sideShare: 0.28,
            pattern: b.balcony ? 'courses' : 'panels',
            cell: 7,
            detail: 0.85,
            seed: seed + 700 + i * 29,
            roofStyle: b.roof ?? 'flat',
            balcony: b.balcony,
            tank: b.tank,
            signColor: b.sign ?? null,
          });
          if (b.vent) {
            steamVentsBg1.push({ x: x + Math.round(b.w * 0.62), y: baseY + 26 - b.h - 3 });
          }
        });

        // Organic emerald Tokyo park / street-tree canopy pockets (varied clusters with architectural gaps)
        const treeSpecs = [
          { dx: -252, w: 38, h: 24 },
          { dx: -146, w: 28, h: 18 },
          { dx: -66,  w: 44, h: 28 },
          { dx: 12,   w: 24, h: 16 },
          { dx: 76,   w: 36, h: 23 },
          { dx: 158,  w: 42, h: 26 },
          { dx: 266,  w: 32, h: 20 },
        ];
        treeSpecs.forEach((ts, i) => {
          const [tx] = atLayer('bg1', ts.dx, 0);
          const tw = ts.w;
          const th = ts.h;
          const x0 = tx - (tw >> 1);
          const y0 = baseY - 19 - th;
          const crown = shapeEdge(shapeRect(x0, y0, tw, th), { kind: 'scallop', amp: 5, cell: 8, seed: seed + 900 + i * 7 });
          paintSurface(
            L,
            crown,
            formRelief({ shape: crown, round: 6, bulge: 4, bumps: [[0.08, 3], [0.18, 1.5]], seed: seed + 910 + i }),
            {
              ramp: R.foliage,
              body: 3,
              pattern: patternOf('clumps', { cell: 6, seed: seed + 920 + i }),
              detail: 0.85,
              occ: 0,
            },
            { z: z - 0.016, origin: [x0, y0] },
          );
          if (x0 >= 2 && x0 + tw < L.w - 2 && y0 >= 2 && y0 + th < L.h - 2) {
            treeBoxesBg1.push({ x: x0, y: y0, w: tw, h: th });
          }
        });

        // Deep shaded street foundation below viaduct level so no sky gap ever shows behind fore railing
        L.brush({ z: z + 0.016, occ: 0, nx: 0, ny: 0.3 });
        L.rect(0, baseY + 20, L.w, L.h - (baseY + 20), R.steel[0]);

        castKeyShade(L, { dir: ENV.sun.dir, maxDist: 40, soft: 5 });
        bakeRim(L, { dir: ENV.sun.dir, color: 0xfff6e2, plane: true, width: 2, flank: 7, amount: 0.6, minThick: 8 });
      },
    },

    // 5. PLAY PLANE (surface): Elevated concrete commuter rail viaduct, piers, catenary masts, signal
    {
      name: 'viaduct',
      paint(ctx) {
        const P = ctx.layers.surface;
        mastXs = [];

        // 5a. Back acoustic concrete barrier behind the train (Z.PROP, occ 0 so it never blocks key)
        const backWallH = 7;
        const backWallRect = shapeRect(0, RAIL_Y - backWallH + 2, P.w, backWallH);
        paintSurface(
          P,
          backWallRect,
          formBevel(backWallRect, { width: 2, profile: 'bevel' }),
          {
            ramp: R.concrete,
            body: 3,
            pattern: patternOf('panels', { cell: 12, relief: 1, seed: seed + 1001 }),
            occ: 0,
          },
          { z: Z.PROP + 0.02, origin: [0, RAIL_Y - backWallH] },
        );

        // 5b. Steel rail line + sleepers (Z.SURFACE + 0.01)
        P.brush({ z: Z.SURFACE + 0.01, occ: 0, nx: 0, ny: -0.9 });
        P.rect(0, RAIL_Y, P.w, 2, R.steel[2]);
        P.rect(0, RAIL_Y - 1, P.w, 1, R.steel[4]);

        // 5c. Main concrete viaduct deck & recessed structural girder fascia (Z.SURFACE, occ: 255 slab!)
        const deckH = 19;
        const deckBot = VIADUCT_TOP + 2 + deckH;
        const deckRect = shapeRect(0, VIADUCT_TOP + 2, P.w, deckH);
        paintSurface(
          P,
          deckRect,
          formBevel(deckRect, { width: 3, profile: 'bevel' }),
          {
            ramp: R.concrete,
            body: 3,
            pattern: patternOf('panels', { cell: 18, relief: 2, seed: seed + 1010 }),
            occ: 255,
          },
          { z: Z.SURFACE, origin: [0, VIADUCT_TOP] },
        );

        // Upper concrete lip catching bright midday sun (Z.FRONT + 0.04, slightly in front of train wheels!)
        const lipRect = shapeRect(0, VIADUCT_TOP + 1, P.w, 4);
        paintSurface(
          P,
          lipRect,
          formBevel(lipRect, { width: 1, profile: 'bevel' }),
          { ramp: R.concrete, body: 4, occ: OCC_CAST },
          { z: Z.FRONT + 0.04, origin: [0, VIADUCT_TOP] },
        );

        // Deep cast-shadow soffit ledge beneath the cantilevered deck lip
        P.brush({ z: Z.SURFACE - 0.005, occ: 255, nx: 0, ny: 0.85 });
        P.rect(0, VIADUCT_TOP + 5, P.w, 3, R.concrete[1]);
        // Steel I-beam underside flange & recessed girder ribs with sunlit right edges
        P.brush({ z: Z.SURFACE - 0.006, occ: 255, nx: 0, ny: 0.75 });
        P.rect(0, deckBot - 3, P.w, 3, R.steel[1]);
        for (let gx = 10; gx < P.w; gx += 32) {
          P.brush({ z: Z.SURFACE - 0.007, occ: 255, nx: -0.5, ny: 0 });
          P.rect(gx, VIADUCT_TOP + 8, 2, deckH - 9, R.concrete[1]);
          P.brush({ z: Z.SURFACE - 0.007, occ: 255, nx: 0.65, ny: -0.2 });
          P.rect(gx + 2, VIADUCT_TOP + 8, 2, deckH - 9, R.concrete[4]);
        }

        // Heavy concrete viaduct support piers & shadowed steel cross-trusses beneath deck (Z.PROP)
        for (let px = 42; px < P.w; px += 124) {
          const pierRect = shapeRect(px, deckBot, 24, P.h - deckBot);
          paintSurface(
            P,
            pierRect,
            formPlane({ origin: [px, deckBot], yaw: -18, pitch: 0 }),
            { ramp: R.concrete, body: 2, pattern: patternOf('courses', { cell: 10, seed: seed + 1040 }), occ: 0 },
            { z: Z.PROP, origin: [px, deckBot] },
          );
          paintSurface(
            P,
            shapeRect(px, deckBot, 8, P.h - deckBot),
            formPlane({ origin: [px, deckBot], yaw: 58, pitch: 0 }),
            { ramp: R.concrete, body: 1, occ: 0 },
            { z: Z.PROP + 0.002 },
          );
          // Angled haunch bracket under deck on both sides of pier
          P.brush({ z: Z.PROP - 0.002, occ: 0, nx: 0.3, ny: 0.5 });
          P.rect(px - 6, deckBot, 36, 4, R.concrete[1]);
        }

        // 5d. Overhead steel catenary masts (Z.FRONT, in FRONT of the train so train passes behind them!)
        const mastSpacing = 124;
        const mastH = 54;
        const mastTop = RAIL_Y - mastH;
        const firstMast = Math.round(WORLD_W / 2) % mastSpacing;
        for (let mx = firstMast - mastSpacing; mx < P.w + mastSpacing; mx += mastSpacing) {
          if (mx < 4 || mx > P.w - 8) continue;
          mastXs.push(mx);
          // Vertical H-beam steel pole (left shaded edge + right sunlit edge)
          P.brush({ z: Z.FRONT + 0.01, occ: 0, nx: -0.6, ny: -0.1 });
          P.rect(mx, mastTop, 2, mastH + 6, R.steel[1]);
          P.brush({ z: Z.FRONT + 0.01, occ: 0, nx: 0.65, ny: -0.25 });
          P.rect(mx + 2, mastTop, 2, mastH + 6, R.steel[3]);
          // Base flange plate bolted to viaduct lip
          P.rect(mx - 1, VIADUCT_TOP - 1, 6, 4, R.steel[2]);
          // Horizontal steel cantilever cross-arm & diagonal truss brace
          P.brush({ z: Z.FRONT + 0.02, occ: 0, nx: 0.1, ny: -0.75 });
          P.rect(mx - 14, mastTop + 6, 18, 2, R.steel[3]);
          P.rect(mx - 10, mastTop + 14, 12, 2, R.steel[2]);
          P.line(mx - 12, mastTop + 7, mx + 1, mastTop + 18, R.steel[2], 1);
          // Small ceramic insulator block
          P.rect(mx - 11, mastTop + 8, 3, 2, R.train[4]);
        }

        // 5e. Trackside railway signal pole (placed right of center)
        const sigX = Math.round(WORLD_W / 2 + 104);
        const sigTop = RAIL_Y - 34;
        signalPos = [sigX, sigTop + 3];
        P.brush({ z: Z.FRONT + 0.02, occ: 0, nx: 0.4, ny: -0.2 });
        P.rect(sigX, sigTop, 2, 36, R.steel[2]);
        P.rect(sigX - 2, sigTop - 1, 6, 11, R.steel[0]);
        P.rect(sigX - 1, sigTop, 4, 9, R.steel[1]);

        bakeOcclusion(P, { radius: 4, strength: 0.55 });
      },
    },

    // 6. FOREGROUND PLANE (fore, z 0.19, parallax 1.10): Crisp dark steel overpass safety balustrade
    {
      name: 'fore',
      paint(ctx) {
        const F = ctx.layers.fore;
        const z = stack.layers.find((l) => l.name === 'fore').z;
        const [, railBotY] = atLayer('fore', 0, 0);
        const railH = 26;
        const topY = Math.max(0, railBotY - railH);

        // Lower solid steel parapet beam along the very bottom (holds darkest dark in 3 structured tones)
        const baseBeamY = topY + 15;
        paintSurface(
          F,
          shapeRect(0, baseBeamY, F.w, F.h - baseBeamY),
          formBevel(shapeRect(0, baseBeamY, F.w, F.h - baseBeamY), { width: 2, profile: 'bevel' }),
          { ramp: R.steel, body: 1, occ: 0 },
          { z, origin: [0, baseBeamY] },
        );
        // Sunlit top bevel highlight on parapet girder
        F.brush({ z: z - 0.002, occ: 0, nx: 0.25, ny: -0.9 });
        F.rect(0, baseBeamY, F.w, 2, R.steel[3]);

        // Horizontal safety handrails (upper + mid rail)
        F.brush({ z: z - 0.003, occ: 0, nx: 0.2, ny: -0.85 });
        F.rect(0, topY, F.w, 2, R.steel[3]);
        F.brush({ z: z - 0.002, occ: 0, nx: 0, ny: 0.5 });
        F.rect(0, topY + 2, F.w, 1, R.steel[0]);
        F.brush({ z: z - 0.002, occ: 0, nx: 0.2, ny: -0.7 });
        F.rect(0, topY + 8, F.w, 2, R.steel[2]);

        // Rhythmic steel balustrade pickets & heavier stanchion posts
        for (let px = 4; px < F.w; px += 10) {
          const isPost = (px % 50 === 4);
          const pw = isPost ? 4 : 2;
          F.brush({ z: z - 0.001, occ: 0, nx: -0.5, ny: 0 });
          F.rect(px, topY + 1, Math.max(1, pw - 1), 15, R.steel[0]);
          F.brush({ z: z - 0.001, occ: 0, nx: 0.6, ny: -0.2 });
          F.rect(px + pw - 1, topY + 1, 1, 15, R.steel[2]);
          if (isPost) {
            F.rect(px - 1, topY - 1, pw + 2, 2, R.steel[3]);
          }
        }
      },
    },
  ];

  // Shared closed-form loop particles (rooftop vent steam wisps, life = 3s divides T = 12s)
  const steamParticles = loopParticles({ count: 14, life: 3, T: LOOP_T, seed: seed + 55 });

  // Styles for per-frame drawn living elements (whole px, full 2D light participation)
  const ST_TRAIN_BODY = makeStyle({ z: Z.ACTOR, occ: OCC_CAST, emis: 0, shade: 'flat' });
  const ST_TRAIN_ROOF = makeStyle({ z: Z.ACTOR - 0.004, occ: OCC_CAST, emis: 0, shade: 'bevel' });
  const ST_TRAIN_LIT  = makeStyle({ z: Z.ACTOR - 0.006, occ: 0, emis: mood.activity.trainInteriorEmis, shade: 'flat' });
  const ST_TRAIN_LAMP = makeStyle({ z: Z.ACTOR - 0.008, occ: 0, emis: 120, shade: 'flat' });
  const ST_WIRE       = makeStyle({ z: Z.FRONT + 0.03, occ: 0, emis: 0, shade: 'flat' });
  const ST_SIGNAL     = makeStyle({ z: Z.FRONT + 0.01, occ: 0, emis: mood.activity.signalEmis, shade: 'flat' });

  /**
   * Draw the 4-car sleek Japanese commuter train (silver aluminum + aozora sky-blue livery)
   * at whole-px world coordinates, fully 2D-lit by the sun & cloud shadows.
   * @param {any} r @param {number} t
   */
  function drawCommuterTrain(r, t) {
    const carCount = 4;
    const carW = 54;
    const carGap = 3;
    const totalW = carCount * carW + (carCount - 1) * carGap; // 225 px
    const carH = 19;

    // Seamless closed-form crossing across the full panoramic track; phase-shifted so t=0 frames the train prominently
    const span = WORLD_W + totalW + 180;
    const u = cycle(t + 4.4, LOOP_T, 1);
    const headX = Math.round(-totalW - 60 + u * span);
    const baseY = RAIL_Y;
    const topY = baseY - carH;

    const b = r.batch;
    const tr = R.train;
    const st = R.stripe;
    const wd = R.windowDk;
    const sl = R.steel;

    // Draw each car (0 = rear cab, 3 = front lead cab moving left -> right)
    for (let c = 0; c < carCount; c++) {
      const cx = headX + c * (carW + carGap);
      if (cx + carW < -20 || cx > WORLD_W + 20) continue;
      const isRear = c === 0;
      const isFront = c === carCount - 1;

      // Dark underbody bogies / trucks & mechanical skirt
      b.style(ST_TRAIN_BODY);
      b.rect(cx + 3, baseY - 3, carW - 6, 3, sl[0]);
      b.rect(cx + 7, baseY - 2, 10, 2, sl[1]);
      b.rect(cx + carW - 17, baseY - 2, 10, 2, sl[1]);

      // Main silver-aluminum body shell
      b.rect(cx, topY + 3, carW, carH - 6, tr[3]);
      // Sunlit upper fascia highlight & lower metallic shadow edge
      b.rect(cx + 1, topY + 2, carW - 2, 2, tr[4]);
      b.rect(cx, baseY - 5, carW, 2, tr[2]);

      // Iconic aozora sky-blue horizontal livery stripe along the waist + thin bright accent line
      b.rect(cx, topY + 11, carW, 3, st[1]);
      b.rect(cx, topY + 11, carW, 1, st[2]);
      b.rect(cx, topY + 4, carW, 1, st[2]);

      // Rounded sunlit brushed-metal roof + HVAC air-conditioning pods
      b.style(ST_TRAIN_ROOF);
      b.rect(cx + 1, topY, carW - 2, 3, tr[4]);
      b.rect(cx + 12, topY - 2, 12, 2, tr[3]);
      b.rect(cx + 32, topY - 2, 10, 2, tr[3]);

      // Raised diamond pantograph on middle cars contacting the overhead wire
      if (c === 1 || c === 2) {
        const px = cx + 26;
        b.style(ST_WIRE);
        b.line(px - 3, topY - 1, px + 1, topY - 6, 1, sl[2]);
        b.line(px + 1, topY - 6, px - 2, topY - 11, 1, sl[3]);
        b.rect(px - 5, topY - 12, 8, 1, sl[4]);
      }

      // Crisp passenger doors & dark tinted glass windows with sky reflections
      b.style(ST_TRAIN_BODY);
      const winY = topY + 5;
      // 3 passenger sliding doors per car (recessed vertical seams)
      for (const dx of [10, 25, 40]) {
        b.rect(cx + dx, topY + 4, 1, carH - 8, tr[1]);
        b.rect(cx + dx + 5, topY + 4, 1, carH - 8, tr[1]);
        // Door window pane
        b.rect(cx + dx + 1, winY, 4, 5, wd[0]);
        b.rect(cx + dx + 2, winY + 1, 2, 2, wd[2]);
      }
      // Wide panoramic side windows between doors
      for (const [wx, ww] of [[3, 6], [17, 7], [32, 7], [47, 5]]) {
        if ((isFront && wx > 44) || (isRear && wx < 5)) continue;
        b.rect(cx + wx, winY, ww, 5, wd[0]);
        // Sunlit sky reflection band along top of tinted glass
        b.rect(cx + wx, winY, ww, 1, wd[3]);
        // Subtle interior cabin glow (active mainly at dusk/night, crisp tinted reflection in bright day)
        if (mood.activity.trainInteriorEmis > 0) {
          b.style(ST_TRAIN_LIT);
          b.rect(cx + wx + 1, winY + 2, Math.max(2, ww - 2), 2, tr[3]);
          b.style(ST_TRAIN_BODY);
        } else {
          b.rect(cx + wx + 1, winY + 1, Math.max(2, ww - 3), 2, wd[2]);
        }
      }

      // Coupling gangway between adjacent cars
      if (!isFront) {
        b.rect(cx + carW, topY + 3, carGap, carH - 7, sl[0]);
        b.rect(cx + carW + 1, topY + 4, 1, carH - 9, sl[1]);
      }

      // Front lead cab nose (angled windshield + warm cream headlights + blue destination band)
      if (isFront) {
        b.rect(cx + carW - 6, topY + 4, 6, 7, wd[0]);
        b.rect(cx + carW - 5, topY + 5, 4, 4, wd[2]);
        b.style(ST_TRAIN_LAMP);
        b.rect(cx + carW - 2, baseY - 6, 2, 2, R.signal[3]); // warm cream headlight
        // Subtle soft headlight pool kissing the concrete viaduct ahead of the train
        if (mood.activity.trainHeadlightIntensity > 0) {
          r.addLight({
            x: cx + carW + 12,
            y: baseY - 4,
            color: hexToLinear(R.signal[3]),
            intensity: mood.activity.trainHeadlightIntensity,
            radius: 44,
            kind: 'point',
            soft: true,
          });
        }
      }

      // Rear cab nose (ruby red tail lights)
      if (isRear) {
        b.style(ST_TRAIN_BODY);
        b.rect(cx, topY + 4, 5, 7, wd[0]);
        b.style(ST_TRAIN_LAMP);
        b.rect(cx, baseY - 6, 2, 2, R.signal[0]); // red tail light
      }
    }
  }

  /**
   * Draw swaying overhead catenary contact wire + sagging messenger wire between viaduct masts.
   * @param {any} r @param {number} t
   */
  function drawCatenaryWires(r, t) {
    const b = r.batch;
    b.style(ST_WIRE);
    const contactY = RAIL_Y - 31;
    const topWireY = RAIL_Y - 47;
    // Continuous level contact wire
    b.rect(0, contactY, WORLD_W, 1, R.steel[1]);
    // Sagging catenary messenger wire between masts with gentle 1 px wind sway
    for (let i = 0; i < mastXs.length - 1; i++) {
      const x0 = mastXs[i] - 10;
      const x1 = mastXs[i + 1] - 10;
      const sway = Math.round(loopWind(x0, t, LOOP_T, 1.2));
      const steps = 8;
      let px = x0, py = topWireY;
      for (let s = 1; s <= steps; s++) {
        const f = s / steps;
        const nx = Math.round(x0 + (x1 - x0) * f);
        const sag = Math.round(Math.sin(f * Math.PI) * (9 + sway * 0.5));
        const ny = topWireY + sag;
        b.line(px, py, nx, ny, 1, R.steel[2]);
        // Vertical dropper wires every 2 segments
        if (s % 2 === 0 && s < steps) {
          b.line(nx, ny, nx, contactY, 1, R.steel[1]);
        }
        px = nx;
        py = ny;
      }
    }
  }

  /**
   * Draw ambient living touches on background & sky planes (strictly rigid in layer/parallax space,
   * pure closed-form functions of r.time with integer cycles per LOOP_T).
   * @param {any} r @param {number} t
   */
  function drawAmbientMovers(r, t) {
    const camX = r.camera.x;
    const camY = r.camera.y;

    /** Convert a layer-px point on plane `name` to world px for `r.fx` / `r.batch` drawing. */
    const layerToWorld = (/** @type {string} */ name, /** @type {number} */ lx, /** @type {number} */ ly) => {
      const def = stack.layers.find((l) => l.name === name);
      const p = def ? def.parallax : 1;
      return [Math.round(lx + camX * (1 - p)), Math.round(ly + camY * (1 - p))];
    };

    // 1. SKY plane: gentle drifting high cirrus wisps + tiny distant 5-bird flock gliding across open sky
    const skyP = stack.layers.find((l) => l.name === 'sky');
    const skySpan = W + 160;
    const birdU = cycle(t + 1.5, LOOP_T, 1);
    const flockBaseLx = Math.round(baseCamX * skyP.parallax - 60 + birdU * skySpan);
    const flockBaseLy = Math.round(baseCamY * skyP.parallax + Math.max(18, H * 0.16));
    const wingUp = Math.floor(cycle(t, LOOP_T, 24) * 2) === 0; // crisp 2 Hz flap (even hold!)
    const birdOffsets = [[0, 0], [-10, 4], [-18, -3], [-25, 6], [-33, 1]];
    for (let i = 0; i < birdOffsets.length; i++) {
      const [bx, by] = birdOffsets[i];
      const bob = ((i + (wingUp ? 1 : 0)) % 2 === 0) ? 0 : 1;
      const [wx, wy] = layerToWorld('sky', flockBaseLx + bx, flockBaseLy + by + bob);
      // 3-px crisp silhouette bird in muted deep sky-blue (reads cleanly against bright clouds/sky)
      r.fx.rect(wx, wy, 2, 1, R.steel[2], 0.82);
      r.fx.rect(wx - 1, wy - (wingUp ? 1 : 0), 1, 1, R.steel[3], 0.72);
      r.fx.rect(wx + 2, wy - (wingUp ? 1 : 0), 1, 1, R.steel[3], 0.72);
    }

    // Subtle slow-drifting high sunlit cirrus streaks on sky plane (tapered wisps, seamless 12 s wrap)
    for (let i = 0; i < 3; i++) {
      const cu = cycle(t + i * (LOOP_T / 3), LOOP_T, 1);
      const clx = Math.round(baseCamX * skyP.parallax - 70 + cu * (W + 150));
      const cly = Math.round(baseCamY * skyP.parallax + 14 + i * 14);
      const [wx, wy] = layerToWorld('sky', clx, cly);
      const cw = 36 + (i % 2) * 20;
      r.fx.rect(wx, wy, cw, 1, R.cloud[6], 0.34);
      r.fx.rect(wx + 8, wy - 1, Math.round(cw * 0.52), 2, R.cloud[6], 0.28);
      r.fx.rect(wx + 16, wy - 2, Math.round(cw * 0.24), 1, R.cloud[6], 0.22);
      r.fx.rect(wx + 10, wy + 1, Math.round(cw * 0.60), 1, R.cloud[4], 0.20);
    }

    // 2. BG3 plane: blinking red aviation beacons on Tokyo Tower tip & tall far spires
    for (const bc of beaconsBg3) {
      const on = pulse(t, LOOP_T, bc.freq, bc.phase, 0.38);
      if (on > 0.1) {
        const [wx, wy] = layerToWorld('bg3', bc.x, bc.y);
        r.fx.rect(wx - 1, wy - 1, 2, 2, R.signal[0], 0.95);
        r.fx.rect(wx - 2, wy - 1, 4, 2, R.signal[0], 0.32);
      }
    }

    // 3. BG2 plane: distant mid-ground commuter train gliding right-to-left + crisp glass sun glints
    const bg2P = stack.layers.find((l) => l.name === 'bg2');
    const farSpan = W + 260;
    const farU = cycle(t + 2.0, LOOP_T, 1);
    const farLx = Math.round(baseCamX * bg2P.parallax + W + 90 - farU * farSpan);
    const [fwx, fwy] = layerToWorld('bg2', farLx, farBridgeY - 4);
    r.fx.rect(fwx, fwy, 42, 3, R.train[4], 0.85);
    r.fx.rect(fwx, fwy + 2, 42, 1, R.stripe[2], 0.8);
    r.fx.rect(fwx + 13, fwy, 1, 3, R.steel[2], 0.7);
    r.fx.rect(fwx + 27, fwy, 1, 3, R.steel[2], 0.7);

    for (const g of glintsBg2) {
      const tw = pulse(t, LOOP_T, 2, g.phase, 0.22);
      if (tw > 0.1) {
        const [wx, wy] = layerToWorld('bg2', g.x, g.y);
        r.fx.rect(wx, wy, 2, 2, R.cloud[6], 0.78);
      }
    }

    // 4. BG1 plane: calm rising white rooftop vent steam puffs (closed-form loopParticles)
    for (let v = 0; v < steamVentsBg1.length; v++) {
      const vent = steamVentsBg1[v];
      steamParticles.each(t, (i, age, r1, r2) => {
        if (i % steamVentsBg1.length !== v) return;
        const driftX = Math.round(age * 9 + Math.sin((age + r2) * 6.283) * 1.5);
        const riseY = Math.round(age * 16);
        const [wx, wy] = layerToWorld('bg1', vent.x + driftX, vent.y - riseY);
        const sz = age > 0.45 ? 3 : 2;
        const a = Math.max(0, (1 - age) * 0.55);
        if (a > 0.08) r.fx.rect(wx, wy, sz, sz, R.cloud[5], a);
      });
    }

    // 5. PLAY plane: railway trackside signal aspect (steady emerald, brief amber cycle)
    const sigAmber = pulse(t + 1.0, LOOP_T, 1, 0.78, 0.20) > 0.2;
    const b = r.batch;
    b.style(ST_SIGNAL);
    b.rect(signalPos[0], signalPos[1] + (sigAmber ? 0 : 4), 2, 2, sigAmber ? R.signal[1] : R.signal[2]);
  }

  /** @type {any} */ let life = null;
  /** @type {any[]} */ let warps = [];

  // Interactive whole-px mouse parallax target (inactive during headless capture/seek)
  const pointerState = { nx: 0, ny: 0, curX: 0, curY: 0 };

  /** @param {any} app */
  const factory = (app) => {
    const cam = {
      x: baseCamX,
      y: baseCamY,
    };

    const scene = {
      camera: cam,
      /** Update normalized mouse parallax target in [-1, 1]. @param {number} nx @param {number} ny */
      setPointer(nx, ny) {
        pointerState.nx = Math.max(-1, Math.min(1, nx));
        pointerState.ny = Math.max(-1, Math.min(1, ny));
      },
      enter() {
        // Clean up any prior warps before re-baking
        for (const w of warps) w.remove();
        warps = [];

        const baked = bakeScene({
          layers: stack.layers,
          stages,
          view: [W, H],
          size: [WORLD_W, WORLD_H],
          seed,
        });
        app.renderer.setEnvironment(ENV);
        app.renderer.preloadPalette(paletteName);
        app.setLayers(baked);

        // Shared closed-form wind & bg1 foliage warps
        const wind = createWind({ x: 8, gust: 12, seed, loop: LOOP_T });
        life = createLife({ wind, events: app.events, view: [W, H], seed, loop: LOOP_T, layers: stack });
        const air = life.add(createField('wind', { amp: 2 }));
        const bg1Layer = baked.buffers.bg1;
        const bg1Plane = stack.planes.find((p) => p.name === 'bg1');
        if (bg1Layer) {
          for (const tb of treeBoxesBg1) {
            const wp = life.add(createWarp({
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
            }));
            warps.push(wp);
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
          // Smoothly ease toward mouse offset, snapped to whole px to prevent sub-pixel shimmer!
          const maxDx = Math.min(14, Math.floor((WORLD_W - W) / 2) - 4);
          const maxDy = Math.min(5, Math.max(0, baseCamY));
          const targetX = pointerState.nx * maxDx;
          const targetY = pointerState.ny * maxDy;
          pointerState.curX += (targetX - pointerState.curX) * 0.08;
          pointerState.curY += (targetY - pointerState.curY) * 0.08;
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
          // Closed-form wind/warp jumps cleanly to time t in one step
          life.update(t % LOOP_T, cam);
        }
      },
      render(/** @type {any} */ r) {
        const t = r.time;
        if (life) {
          life.draw(r.batch, 0, r.camera);
          life.draw(r.batch, 1);
          life.drawFx(r.fx);
          life.lights(r);
        }
        drawCommuterTrain(r, t);
        drawCatenaryWires(r, t);
        drawAmbientMovers(r, t);
      },
      inspect: () => ({
        mood: mood.id,
        world: [WORLD_W, WORLD_H],
        view: [W, H],
        loop: LOOP_T,
        beacons: beaconsBg3.length,
        trees: treeBoxesBg1.length,
        life: life ? { ...life.stats } : null,
      }),
      boxes: () => [],
    };
    return scene;
  };

  return { factory, stack, mood, ENV, WORLD_W, WORLD_H, baseCamX, baseCamY };
}
