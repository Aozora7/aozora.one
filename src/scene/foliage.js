// @ts-check
/**
 * Grounded Japanese pocket-park trees, shrubs, and `trees` layer stage for offline pixelcore baking.
 */
import { makeRng, valueNoise, castKeyShade } from '../../engine/pixelcore.js';

/**
 * Coordinated pocket-park / green-avenue groves sitting on the dedicated `trees` layer
 * between `bg2` and `bg1`. `bg1` opens street/park clearings (`clearW`) around these slots.
 */
export const TREE_SPECS = [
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

/**
 * Paint a grounded, high-contrast clustered Japanese urban tree rooted down to `groundY`.
 * @param {any} pb @param {number} cx @param {number} crownBaseY @param {number} groundY
 * @param {number} w @param {number} h @param {number} z @param {any} R @param {number} seed
 */
export function paintClusterTree(pb, cx, crownBaseY, groundY, w, h, z, R, seed) {
  const rng = makeRng(seed);
  const fol = R.foliage;
  const crownBot = crownBaseY;
  const crownTop = crownBaseY - h;
  const trunkTop = crownBot - Math.max(4, Math.round(h * 0.22));
  const trunkW = w >= 42 ? 5 : 4;
  const trunkLeft = cx - (trunkW >> 1);

  for (let ty = trunkTop; ty <= groundY; ty++) {
    const flare = ty >= groundY - 5 ? 1 : 0;
    const lx = trunkLeft - flare;
    const tw = trunkW + flare * 2;
    pb.brush({ z: z + 0.002, occ: 0, nx: -0.45, ny: 0 });
    pb.rect(lx, ty, Math.max(2, tw - 1), 1, R.warmWall[0]);
    pb.brush({ z: z + 0.002, occ: 0, nx: 0.45, ny: -0.2 });
    pb.rect(lx + tw - 1, ty, 1, 1, R.warmWall[1]);
  }
  pb.brush({ z: z + 0.001, occ: 0, nx: -0.3, ny: -0.2 });
  pb.line(cx - 1, trunkTop + 6, cx - Math.round(w * 0.16), trunkTop - 1, R.warmWall[0], 2);
  pb.line(cx + 1, trunkTop + 5, cx + Math.round(w * 0.16), trunkTop - 2, R.warmWall[1], 1);

  /** @type {Array<{ x: number, y: number, rx: number, ry: number, tier: number }>} */
  const bunches = [];
  const count = Math.max(7, Math.round((w * h) / 68));
  for (let i = 0; i < count; i++) {
    const u = (i / (count - 1)) * 2 - 1;
    const arch = 1 - u * u * 0.65;
    const bx = cx + Math.round(u * (w * 0.42) + (rng() - 0.5) * 6);
    const by = Math.round(crownBot - arch * (crownBot - crownTop) * (0.35 + rng() * 0.65));
    const rx = Math.max(4, Math.round(w * (0.16 + rng() * 0.10)));
    const ry = Math.max(3, Math.round(h * (0.16 + rng() * 0.11)));
    const tier = (crownBot - by) / Math.max(1, crownBot - crownTop);
    bunches.push({ x: bx, y: by, rx, ry, tier });
  }
  bunches.push({ x: cx, y: crownTop + Math.round(h * 0.28), rx: Math.round(w * 0.28), ry: Math.round(h * 0.24), tier: 0.92 });
  bunches.push({ x: cx - Math.round(w * 0.28), y: crownBot - Math.round(h * 0.22), rx: Math.round(w * 0.24), ry: Math.round(h * 0.22), tier: 0.35 });
  bunches.push({ x: cx + Math.round(w * 0.28), y: crownBot - Math.round(h * 0.26), rx: Math.round(w * 0.24), ry: Math.round(h * 0.22), tier: 0.55 });

  const x0 = Math.max(0, Math.floor(cx - w * 0.6) & ~1);
  const x1 = Math.min(pb.w - 2, Math.ceil(cx + w * 0.6));
  const y0 = Math.max(0, Math.floor(crownTop - 4) & ~1);
  const y1 = Math.min(pb.h - 2, Math.ceil(crownBot + 4));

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

      const litScore = bestTier * 0.65 + (bestDx * 0.32 - bestDy * 0.45) + (valueNoise(x * 0.16, y * 0.16, seed + 55) - 0.5) * 0.35;
      let toneIdx, nx, ny;
      if (litScore < 0.18 || (best < 0.22 && bestDy > 0.2)) {
        toneIdx = 0; nx = -0.45; ny = 0.65;
      } else if (litScore < 0.40) {
        toneIdx = 1; nx = -0.35; ny = 0.3;
      } else if (litScore < 0.64) {
        toneIdx = 2; nx = 0.05; ny = -0.15;
      } else if (litScore < 0.86) {
        toneIdx = 3; nx = 0.35; ny = -0.45;
      } else {
        toneIdx = 4; nx = 0.55; ny = -0.65;
      }
      pb.brush({ z, occ: 0, emis: 0, nx, ny });
      pb.rect(x, y, 2, 2, fol[toneIdx]);
    }
  }
}

/**
 * Paint grounded park undergrowth / hedges around tree bases at street level.
 * @param {any} pb @param {number} cx @param {number} groundY @param {number} w @param {number} h
 * @param {number} z @param {any} R @param {number} seed
 */
export function paintParkShrub(pb, cx, groundY, w, h, z, R, seed) {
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
      const tier = Math.max(0, Math.min(1, (groundY - y) / Math.max(1, h)));
      const lit = tier * 0.65 + dx * 0.25 + (valueNoise(x * 0.2, y * 0.2, seed + 7) - 0.5) * 0.3;
      const toneIdx = lit < 0.26 ? 0 : lit < 0.52 ? 1 : lit < 0.78 ? 2 : 3;
      pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: dx * 0.4, ny: -0.35 });
      pb.rect(x, y, 2, 2, fol[toneIdx]);
    }
  }
}

/**
 * Create the `trees` bake stage (grounded pocket-park trees and hedges between bg2 and bg1).
 * @param {{
 *   z: number,
 *   R: any,
 *   env: any,
 *   seed: number,
 *   viaductTop: number,
 *   atLayer: (name: string, dx: number, dy: number) => [number, number],
 *   state: { treeBoxes: Array<{ x: number, y: number, w: number, h: number }> },
 * }} opts
 */
export function createTreesStage({ z, R, env, seed, viaductTop, atLayer, state }) {
  return {
    name: 'trees',
    paint(ctx) {
      const L = ctx.layers.trees;
      const [, baseY] = atLayer('trees', 0, 34);
      const groundY = Math.min(L.h - 2, baseY + 24);
      const crownBaseY = viaductTop + 10;
      state.treeBoxes = [];

      L.brush({ z: z + 0.014, occ: 0, nx: 0, ny: -0.5 });
      L.rect(0, groundY - 3, L.w, L.h - (groundY - 3), R.foliage[0]);

      TREE_SPECS.forEach((ts, i) => {
        const [tx] = atLayer('trees', ts.dx, 0);
        paintParkShrub(L, tx - Math.round(ts.w * 0.22), groundY - 1, Math.round(ts.w * 0.54), 20, z + 0.004, R, seed + 860 + i * 13);
        paintParkShrub(L, tx + Math.round(ts.w * 0.24), groundY - 1, Math.round(ts.w * 0.50), 18, z + 0.003, R, seed + 890 + i * 19);

        const treeCrownBase = crownBaseY - (i % 3) * 2;
        paintClusterTree(L, tx, treeCrownBase, groundY, ts.w, ts.h, z - 0.010, R, seed + 900 + i * 17);

        const x0 = tx - (ts.w >> 1) - 4;
        const y0 = treeCrownBase - ts.h - 4;
        if (x0 >= 2 && x0 + ts.w + 8 < L.w - 2 && y0 >= 2 && y0 + ts.h + 4 < L.h - 2) {
          state.treeBoxes.push({ x: x0, y: y0, w: ts.w + 8, h: ts.h + 4 });
        }
      });

      castKeyShade(L, { dir: env.sun.dir, maxDist: 24, soft: 4 });
    },
  };
}
