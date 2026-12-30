// @ts-check
/**
 * Multi-layer procedural Tokyo cityscape ("aozora") with seamless 16 s loop (offline baking).
 *
 * Orchestrates the 8-layer depth stack across all four moods (`dawn`, `day`, `dusk`, `night`):
 *   sky     (z 1.00)       Mood-tuned banded sky + stars/moon + clouds (`./scene/sky.js`)
 *   bg4     (z 0.92)       Farthest misty horizon mega-towers + Tokyo Tower spire
 *   bg3     (z 0.86)       Dense far-mid glass & warm concrete skyscrapers + crane & beacons
 *   bg2     (z 0.80)       Mixed-use mid-city towers, billboards & distant shuttle bridge
 *   trees   (z 0.74)       Grounded pocket-park trees & street hedges (`./scene/foliage.js`)
 *   bg1     (z 0.68)       Near mixed-use Japanese neighborhood blocks with awnings & banners
 *   surface (z 0.30-0.56)  Elevated concrete rail viaduct, catenary masts & 5-car train
 *   fore    (z 0.19)       Dark steel overpass safety balustrade
 */
import {
  setFrame, bakeScene, layerStack, registerPalette, rampFrom,
  createWind, createLife, createField, createWarp, STEP, zToByte, Z, withUrlEnv,
} from '../engine/pixelcore.js';
import { getMood, buildMoodEnv, buildMoodPalette } from './moods.js';
import { createSkyStage } from './scene/sky.js';
import { createTreesStage } from './scene/foliage.js';
import {
  getPlaneZ, createBg4Stage, createBg3Stage, createBg2Stage,
  createBg1Stage, createViaductStage, createForeStage,
} from './scene/layers.js';
import { createSceneMovers, filterBakedLayerByZ } from './scene/movers.js';

export const LOOP_T = 16;

/** Ordered layer IDs emitted by `scripts/export-layers.mjs` via `isolateForExport`. */
export const EXPORT_LAYER_IDS = Object.freeze([
  'sky', 'bg4', 'bg3', 'bg2', 'trees', 'bg1', 'viaduct_back', 'viaduct_front', 'train', 'fore',
]);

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

/** Wrap time `t` cleanly onto `[0, LOOP_T)` snapping floating-point loop-end jitter to `0`. */
function wrapLoopTime(t) {
  const mod = ((t % LOOP_T) + LOOP_T) % LOOP_T;
  return Math.abs(mod - LOOP_T) < 1e-5 ? 0 : mod;
}

/**
 * Create the complete multi-plane pixelcore Tokyo cityscape for any viewport [W, H] and mood.
 * @param {{ W: number, H: number, moodId?: string, seed?: number, panoramic?: boolean }} opts
 */
export function createCityScene({ W, H, moodId = 'day', seed = 7, panoramic = false }) {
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

  /** @type {(layerName: string, dxFromCenter: number, dyFromBottom: number) => [number, number]} */
  const atLayer = (layerName, dxFromCenter, dyFromBottom) => {
    const def = stack.layers.find((/** @type {any} */ l) => l.name === layerName);
    const p = def ? def.parallax : 1;
    const sx = W / 2 + dxFromCenter;
    const sy = H - dyFromBottom;
    return [Math.round(baseCamX * p + sx), Math.round(baseCamY * p + sy)];
  };

  /** Mutable bake metadata populated by the scene stages and exported to `manifest.json`. */
  const state = {
    /** @type {{ x: number, y: number, layer: 'bg4'|'bg3', phase: number, freq: number }[]} */
    beacons: [],
    /** @type {{ x: number, y: number, phase: number }[]} */
    glintsBg3: [],
    /** @type {{ x: number, y: number, w: number, h: number }[]} */
    treeBoxes: [],
    /** @type {{ x: number, y: number }[]} */
    steamVentsBg1: [],
    /** @type {{ x: number, y: number, phase: number, bright: boolean }[]} */
    starTwinkles: [],
    /** @type {number[]} */
    mastXs: [],
    signalPos: [0, 0],
    farBridgeY: 0,
  };

  const sharedStageOpts = {
    stack,
    mood,
    R,
    env: ENV,
    seed,
    atLayer,
    litShare: mood.activity.litWindowShare ?? 0,
    winEmis: mood.activity.windowEmis ?? 0,
    rimCol: mood.rimColor ?? 0xfff8dc,
    rimScale: mood.rimScale ?? 1.0,
    state,
  };

  const stages = [
    createSkyStage({ mood, R, skyRamp, seed, atLayer, state }),
    createBg4Stage(sharedStageOpts),
    createBg3Stage(sharedStageOpts),
    createBg2Stage(sharedStageOpts),
    createTreesStage({
      z: getPlaneZ(stack, 'trees'),
      R,
      env: ENV,
      seed,
      viaductTop: VIADUCT_TOP,
      atLayer,
      state,
    }),
    createBg1Stage(sharedStageOpts),
    createViaductStage({ R, seed, worldW: WORLD_W, railY: RAIL_Y, viaductTop: VIADUCT_TOP, state }),
    createForeStage({ stack, R, atLayer }),
  ];

  const drawFlags = {
    train: true,
    wires: true,
    ambient: true,
    trainXOverride: /** @type {number | null} */ (null),
  };

  const movers = createSceneMovers({
    stack,
    mood,
    R,
    viewW: W,
    viewH: H,
    worldW: WORLD_W,
    baseCamX,
    baseCamY,
    railY: RAIL_Y,
    loopT: LOOP_T,
    seed,
    state,
    drawFlags,
  });

  /** @type {any} */ let life = null;
  /** @type {any[]} */ let warps = [];
  /** @type {any} */ let fullBaked = null;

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
        const treesPlane = stack.planes.find((/** @type {any} */ p) => p.name === 'trees');
        if (treesLayer) {
          for (const tb of state.treeBoxes) {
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
          const tt = wrapLoopTime(t);
          const n = Math.round(tt / STEP);
          for (let i = 0; i < n; i++) life.update(STEP, cam);
          life.update(0, cam);
        }
      },
      render(/** @type {any} */ r) {
        const t = wrapLoopTime(r.time);
        if (life && drawFlags.ambient) {
          life.draw(r.batch, 0, r.camera);
          life.draw(r.batch, 1);
          life.drawFx(r.fx);
          life.lights(r);
        }
        if (drawFlags.train) movers.drawCommuterTrain(r, t);
        if (drawFlags.wires) movers.drawCatenaryWires(r, t);
        if (drawFlags.ambient) movers.drawAmbientMovers(r, t);
      },
      isolateForExport(/** @type {string} */ id) {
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
          farBridgeY: state.farBridgeY,
          mastXs: state.mastXs,
          signalPos: state.signalPos,
          beacons: state.beacons,
          glintsBg3: state.glintsBg3,
          steamVentsBg1: state.steamVentsBg1,
          treeBoxes: state.treeBoxes,
          starTwinkles: state.starTwinkles,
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
        beacons: state.beacons.length,
        trees: state.treeBoxes.length,
        life: life ? { ...life.stats } : null,
      }),
      boxes: () => [
        { name: 'commuter_train', ...movers.getLastTrainBox() },
      ],
    };
    return scene;
  };

  return { factory, stack, mood, ENV, WORLD_W, WORLD_H, baseCamX, baseCamY };
}
