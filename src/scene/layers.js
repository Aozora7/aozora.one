// @ts-check
/**
 * Cityscape depth-plane bake stages (`bg4`, `bg3`, `bg2`, `bg1`, `viaduct`, `fore`)
 * for offline pixelcore baking.
 */
import {
  valueNoise, shapeRect, formPlane, formBevel, patternOf, paintSurface,
  bakeRim, bakeOcclusion, castKeyShade, Z, OCC_CAST,
} from '../../engine/pixelcore.js';
import { paintTower, paintTokyoSpire } from './architecture.js';
import { TREE_SPECS } from './foliage.js';

/**
 * Resolve a plane's depth `z` from `stack.planes`, failing loudly if missing.
 * @param {any} stack @param {string} name
 */
export function getPlaneZ(stack, name) {
  const plane = stack.planes.find((/** @type {any} */ p) => p.name === name);
  if (!plane) throw new Error(`Missing plane in layerStack: ${name}`);
  return plane.z;
}

/**
 * Resolve a layer's depth `z` from `stack.layers`, failing loudly if missing.
 * @param {any} stack @param {string} name
 */
export function getLayerZ(stack, name) {
  const layer = stack.layers.find((/** @type {any} */ l) => l.name === name);
  if (!layer) throw new Error(`Missing layer in layerStack: ${name}`);
  return layer.z;
}

/** Create the `bg4` farthest horizon mega-towers + Tokyo Tower spire stage. */
export function createBg4Stage({ stack, mood, R, env, seed, atLayer, litShare, winEmis, rimCol, rimScale, state }) {
  const z = getPlaneZ(stack, 'bg4');

  return {
    name: 'bg4',
    paint(ctx) {
      const L = ctx.layers.bg4;
      const rng = ctx.fork('bg4_horizon');
      state.beacons = [];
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
          state.beacons.push({ x: gx + Math.round(g.w * 0.12), y: baseY + 26 - g.h - 10, layer: 'bg4', phase: (i * 0.23) % 1, freq: 4 });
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
      state.beacons.push({ x: tipX, y: tipY - 1, layer: 'bg4', phase: 0, freq: 6 });

      L.brush({ z: z + 0.015, occ: 0, nx: 0, ny: 0.2 });
      L.rect(0, baseY + 18, L.w, L.h - (baseY + 18), R.glass[2]);

      castKeyShade(L, { dir: env.sun.dir, maxDist: 22, soft: 4 });
      bakeRim(L, { dir: env.sun.dir, color: rimCol, plane: true, width: 1, flank: 2, amount: 0.32 * rimScale, minThick: 6 });
    },
  };
}

/** Create the `bg3` dense far-mid skyscraper stage. */
export function createBg3Stage({ stack, R, env, seed, atLayer, litShare, winEmis, rimCol, rimScale, state }) {
  const z = getPlaneZ(stack, 'bg3');

  return {
    name: 'bg3',
    paint(ctx) {
      const L = ctx.layers.bg3;
      const rng = ctx.fork('bg3_midskyline');
      const [, baseY] = atLayer('bg3', 0, 40);
      state.glintsBg3 = [];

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
          state.glintsBg3.push({
            x: x + Math.round(t.w * 0.66),
            y: baseY + 26 - Math.round(t.h * 0.62),
            phase: (i * 0.17) % 1,
          });
        }
        if (t.ant) {
          state.beacons.push({ x: x + Math.round(t.w * 0.62), y: baseY + 26 - t.h - 10, layer: 'bg3', phase: 0.5, freq: 6 });
        }
      });

      const [craneX] = atLayer('bg3', 158, 0);
      const craneBaseY = baseY + 26 - 124;
      L.brush({ z: z - 0.005, occ: 0, nx: 0.4, ny: -0.4 });
      L.rect(craneX + 3, craneBaseY - 15, 2, 15, R.steel[2]);
      L.line(craneX - 6, craneBaseY - 12, craneX + 20, craneBaseY - 19, R.steel[3], 1);

      L.brush({ z: z + 0.015, occ: 0, nx: 0, ny: 0.25 });
      L.rect(0, baseY + 20, L.w, L.h - (baseY + 20), R.steel[1]);

      castKeyShade(L, { dir: env.sun.dir, maxDist: 28, soft: 4 });
      bakeRim(L, { dir: env.sun.dir, color: rimCol, plane: true, width: 1, flank: 3, amount: 0.40 * rimScale, minThick: 7 });
    },
  };
}

/** Create the `bg2` mid-city blocks & distant shuttle bridge stage. */
export function createBg2Stage({ stack, R, env, seed, atLayer, litShare, winEmis, rimCol, rimScale, state }) {
  const z = getPlaneZ(stack, 'bg2');

  return {
    name: 'bg2',
    paint(ctx) {
      const L = ctx.layers.bg2;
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

      state.farBridgeY = baseY - 24;
      paintSurface(
        L,
        shapeRect(0, state.farBridgeY, L.w, 4),
        formBevel(shapeRect(0, state.farBridgeY, L.w, 4), { width: 1, profile: 'bevel' }),
        { ramp: R.concrete, body: 3, occ: 0 },
        { z: z - 0.012 },
      );

      L.brush({ z: z + 0.014, occ: 0, nx: 0, ny: 0.25 });
      L.rect(0, baseY + 20, L.w, L.h - (baseY + 20), R.steel[1]);

      castKeyShade(L, { dir: env.sun.dir, maxDist: 32, soft: 5 });
      bakeRim(L, { dir: env.sun.dir, color: rimCol, plane: true, width: 2, flank: 5, amount: 0.58 * rimScale, minThick: 7 });
    },
  };
}

/** Create the `bg1` near mixed-use neighborhood blocks framing pocket-park clearings. */
export function createBg1Stage({ stack, R, env, seed, atLayer, litShare, winEmis, rimCol, rimScale, state }) {
  const z = getPlaneZ(stack, 'bg1');

  return {
    name: 'bg1',
    paint(ctx) {
      const L = ctx.layers.bg1;
      const rng = ctx.fork('bg1_nearblocks');
      const [, baseY] = atLayer('bg1', 0, 34);
      state.steamVentsBg1 = [];

      /** @type {Array<'red'|'blue'|'green'|'gold'|null>} */
      const bannerCycle = ['red', null, 'blue', 'red', null, 'gold', 'green', null, 'red'];
      /** @type {Array<'red'|'blue'|'gold'|null>} */
      const bbCycle = [null, 'red', null, null, 'gold', null, 'blue', null];

      const clearings = TREE_SPECS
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

          const arch = idx % 4;
          const isMixed = arch === 0 || arch === 1 || arch === 2;
          const ramp = arch === 0 ? R.warmWall : arch === 1 ? R.concrete : arch === 2 ? R.warmWall : R.glass;
          const body = arch === 0 ? 4 : arch === 1 ? 4 : arch === 2 ? 3 : 3;
          const awning = isMixed && idx % 2 === 0 ? (idx % 4 === 0 ? 'red' : 'gold') : null;
          const fasciaColor = isMixed && idx % 2 === 0
            ? (idx % 4 === 0 ? R.towerRed[2] : R.warmWall[2])
            : (arch === 1 ? R.stripe[1] : null);
          const railingColor = arch === 1 ? R.foliage[4] : null;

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
            state.steamVentsBg1.push({ x: cx + Math.round(tw * 0.6), y: baseY + 24 - th - 2 });
          }
          cx += tw + 1;
          idx++;
        }
      }

      castKeyShade(L, { dir: env.sun.dir, maxDist: 36, soft: 5 });
      bakeRim(L, { dir: env.sun.dir, color: rimCol, plane: true, width: 2, flank: 6, amount: 0.6 * rimScale, minThick: 8 });
    },
  };
}

/** Create the `viaduct` play-plane concrete railway bridge, piers, catenary masts, and signal stage. */
export function createViaductStage({ R, seed, worldW, railY, viaductTop, state }) {
  return {
    name: 'viaduct',
    paint(ctx) {
      const P = ctx.layers.surface;
      state.mastXs = [];

      const backWallH = 6;
      const backWallRect = shapeRect(0, railY - backWallH + 2, P.w, backWallH);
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
        { z: Z.PROP + 0.02, origin: [0, railY - backWallH] },
      );

      P.brush({ z: Z.SURFACE + 0.01, occ: 0, nx: 0, ny: -0.9 });
      P.rect(0, railY, P.w, 2, R.steel[2]);
      P.rect(0, railY - 1, P.w, 1, R.steel[4]);

      const deckH = 14;
      const deckBot = viaductTop + 2 + deckH;
      const deckRect = shapeRect(0, viaductTop + 2, P.w, deckH);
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
        { z: Z.SURFACE, origin: [0, viaductTop] },
      );

      const lipRect = shapeRect(0, viaductTop + 1, P.w, 3);
      paintSurface(
        P,
        lipRect,
        formBevel(lipRect, { width: 1, profile: 'bevel' }),
        { ramp: R.concrete, body: 4, occ: OCC_CAST },
        { z: Z.FRONT + 0.04, origin: [0, viaductTop] },
      );

      P.brush({ z: Z.SURFACE - 0.005, occ: 255, nx: 0, ny: 0.85 });
      P.rect(0, viaductTop + 4, P.w, 2, R.concrete[1]);
      P.brush({ z: Z.SURFACE - 0.006, occ: 255, nx: 0, ny: 0.75 });
      P.rect(0, deckBot - 2, P.w, 2, R.steel[1]);
      for (let gx = 8; gx < P.w; gx += 26) {
        P.brush({ z: Z.SURFACE - 0.007, occ: 255, nx: -0.5, ny: 0 });
        P.rect(gx, viaductTop + 6, 2, deckH - 6, R.concrete[1]);
        P.brush({ z: Z.SURFACE - 0.007, occ: 255, nx: 0.65, ny: -0.2 });
        P.rect(gx + 2, viaductTop + 6, 1, deckH - 6, R.concrete[4]);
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
      const mastTop = railY - mastH;
      const firstMast = Math.round(worldW / 2) % mastSpacing;
      for (let mx = firstMast - mastSpacing; mx < P.w + mastSpacing; mx += mastSpacing) {
        if (mx < 4 || mx > P.w - 8) continue;
        state.mastXs.push(mx);
        P.brush({ z: Z.FRONT + 0.01, occ: 0, nx: -0.6, ny: -0.1 });
        P.rect(mx, mastTop, 2, mastH + 5, R.steel[1]);
        P.brush({ z: Z.FRONT + 0.01, occ: 0, nx: 0.65, ny: -0.25 });
        P.rect(mx + 2, mastTop, 1, mastH + 5, R.steel[3]);
        P.rect(mx - 1, viaductTop - 1, 5, 3, R.steel[2]);
        P.brush({ z: Z.FRONT + 0.02, occ: 0, nx: 0.1, ny: -0.75 });
        P.rect(mx - 12, mastTop + 5, 15, 2, R.steel[3]);
        P.rect(mx - 8, mastTop + 12, 10, 1, R.steel[2]);
        P.line(mx - 10, mastTop + 6, mx + 1, mastTop + 15, R.steel[2], 1);
        P.rect(mx - 9, mastTop + 7, 2, 2, R.train[4]);
      }

      const sigX = Math.round(worldW / 2 + 96);
      const sigTop = railY - 28;
      state.signalPos = [sigX, sigTop + 2];
      P.brush({ z: Z.FRONT + 0.02, occ: 0, nx: 0.4, ny: -0.2 });
      P.rect(sigX, sigTop, 2, 30, R.steel[2]);
      P.rect(sigX - 2, sigTop - 1, 5, 9, R.steel[0]);
      P.rect(sigX - 1, sigTop, 3, 7, R.steel[1]);

      bakeOcclusion(P, { radius: 3, strength: 0.55 });
    },
  };
}

/** Create the `fore` foreground steel overpass safety balustrade stage. */
export function createForeStage({ stack, R, atLayer }) {
  const z = getLayerZ(stack, 'fore');

  return {
    name: 'fore',
    paint(ctx) {
      const F = ctx.layers.fore;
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
  };
}
