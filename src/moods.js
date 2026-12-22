// @ts-check
/**
 * Modular mood & lighting definitions.
 *
 * Designed so the bright daytime ("aozora") scene is the baseline, while making
 * it straightforward to swap or interpolate moods dynamically later (e.g. by
 * visitor local time, weather, or a UI toggle via `?mood=day`).
 */
import {
  rampFrom, buildPalette, paletteBudget, litRamp, mixRamps, airRamps,
  hexToLinear, keyLight, mergeEnv, periodicEnv,
} from '../engine/pixelcore.js';

/** @typedef {'day' | 'dusk' | 'night'} MoodId */

/**
 * Core mood configurations.
 * Each mood owns:
 *  - sky: painted gradient stops (top -> horizon) + cumulus cloud ramp
 *  - ramps: architectural, foliage, train, rail, and accent ramps (all unlit mid-tone albedos)
 *  - light: key azimuth/elevation/color/intensity, fill near/far, daylight haze, cloud cookie
 *  - activity: window glow share, beacon strength, headlight intensity (ready for dusk/night)
 *  - ui: matching pixel-art card theme tokens synced to the scene palette
 */
export const MOODS = {
  day: {
    id: /** @type {const} */ ('day'),
    label: 'Clear Day',
    skyStops: [0x103c86, 0x164ea2, 0x1f64be, 0x2f7fd4, 0x4ca0e6, 0x76bef0, 0xacdcf6, 0xdcf0fc],
    skyBandCount: 12,
    ramps: {
      cloud:    rampFrom([0x6e92bc, 0x94b4d8, 0xbad2ea, 0xdceaf6, 0xf2f7fc, 0xfdfeff], 7),
      glass:    rampFrom([0x243854, 0x3a5476, 0x56769c, 0x7c9ec0, 0xa8c4dc, 0xd6e8f4], 7),
      concrete: rampFrom([0x323a46, 0x505a68, 0x727c88, 0x98a0a8, 0xc0c4c6, 0xe4e6e4], 7),
      warmWall: rampFrom([0x4a3836, 0x725850, 0x9a7c6e, 0xc0a290, 0xe2c8b6], 6),
      towerRed: rampFrom([0x642220, 0xa2362e, 0xd85042, 0xf47a66], 5),
      foliage:  rampFrom([0x1a3830, 0x2c5c46, 0x44865a, 0x6aae6e, 0x9cd088], 6),
      steel:    rampFrom([0x101622, 0x1c2638, 0x304058, 0x4c6280, 0x728cac, 0xa0b8d0], 7),
      train:    rampFrom([0x3c4858, 0x647284, 0x92a2b4, 0xc2d0dc, 0xe8f0f6], 6),
      stripe:   rampFrom([0x124482, 0x1e6ec4, 0x449ee8, 0x84ccf6], 4),
      windowDk: rampFrom([0x182436, 0x2a3e58, 0x4c6e92, 0x86b2d6], 4),
      signal:   [0xff4a42, 0xffaa44, 0x48e88c, 0xfff2cc],
    },
    haze: {
      preset: /** @type {const} */ ('day'),
      color: 0xbce0f6,
      floor: { near: 0.08, far: 0.48 },
    },
    light: {
      azimuth: 46,
      elevation: 54,
      behind: false,
      sunColor: [1.0, 0.96, 0.89],
      sunIntensity: 1.42,
      ambientNear: [0.16, 0.19, 0.24],
      ambientFar: [0.27, 0.32, 0.40],
      giSky: [0.11, 0.15, 0.21],
      fogNear: hexToLinear(0x88b4dc),
      fogFar: hexToLinear(0xbcdcf4),
      cloudCookie: { kind: 'cloud', contrast: 0.26, scale: 220, speed: 5, far: 0.50 },
      litClamp: 1.0,
      bloom: { threshold: 0.96, intensity: 0.9, radius: 7, halo: 0 },
      grade: { exposure: 1.0, contrast: 1.02, saturation: 1.05 },
    },
    activity: {
      litWindowShare: 0.04,
      trainHeadlightIntensity: 0,
      trainInteriorEmis: 0,
      beaconEmis: 118,
      signalEmis: 110,
    },
    ui: {
      bg: 'rgba(16, 28, 46, 0.93)',
      bgSolid: '#142238',
      panelInner: '#1c314e',
      borderOuter: '#0c1524',
      borderHi: '#86c6f4',
      borderLo: '#2b4d78',
      text: '#f2f7fc',
      textMuted: '#a8cbe8',
      accent: '#4ea8f0',
      accentHi: '#a4dcff',
      accentWarm: '#f06854',
      btnBg: '#1b304e',
      btnHover: '#264670',
      btnPress: '#132238',
      shadow: 'rgba(8, 16, 30, 0.55)',
    },
  },
};

/**
 * Resolve a mood by id (falls back to 'day').
 * @param {string | null | undefined} id
 */
export function getMood(id) {
  if (id && id in MOODS) return MOODS[/** @type {keyof typeof MOODS} */ (id)];
  return MOODS.day;
}

/**
 * Build the pixelcore LightEnv from a mood and layerStack, snapped to a seamless loop T.
 * @param {typeof MOODS.day} mood
 * @param {any} stack
 * @param {number} loopT
 */
export function buildMoodEnv(mood, stack, loopT) {
  const L = mood.light;
  const keyPatch = keyLight({
    azimuth: L.azimuth,
    elevation: L.elevation,
    behind: L.behind,
    color: L.sunColor,
    intensity: L.sunIntensity,
  });

  const base = stack.apply({
    palette: `mood_${mood.id}`,
    sky: {
      top: hexToLinear(mood.skyStops[0]),
      bottom: hexToLinear(mood.skyStops[mood.skyStops.length - 1]),
    },
    ambient: { near: L.ambientNear, far: L.ambientFar },
    gi: { sky: L.giSky, skyBelow: 0.14, emissiveGain: 1.5 },
    fog: {
      near: L.fogNear,
      far: L.fogFar,
      start: 0.56,
      density: 0.78,
      hue: 0.42,
      form: 0.65,
      keepShade: 0.55,
    },
    sun: {
      ...keyPatch.sun,
      wrap: 0.75,
      face: 0.52,
      cookie: L.cloudCookie,
      farShadow: 0.62,
      farShadowAir: 0.35,
      cast: {
        ...(keyPatch.sun.cast ?? {}),
        floor: 0.24,
        floorFar: 0.52,
      },
    },
    rim: { plane: true, gain: 0.85, minThick: 10 },
    shafts: {
      mode: 'parallel',
      dir: keyPatch.sun.dir,
      color: L.sunColor,
      intensity: 0.14,
      levels: 2,
      sky: 0,
      glowWeight: 0,
      ...stack.between('bg1', 'bg3'),
    },
    lights: { dither: 0.02, wobble: 0.25 },
    bloom: L.bloom,
    litClamp: L.litClamp,
    grade: L.grade,
  });

  return periodicEnv(mergeEnv(base, {}), loopT);
}

/**
 * Build and register-ready palette colors for a mood, including sunlit, shaded,
 * fogged far-plane, and air/sky in-between ramps, guaranteed <= 256 colors.
 * @param {typeof MOODS.day} mood
 * @param {any} env
 * @param {any} stack
 */
export function buildMoodPalette(mood, env, stack) {
  const R = mood.ramps;
  const skyRamp = rampFrom(mood.skyStops, mood.skyBandCount);
  const sunMax = env.sun.color.map((/** @type {number} */ c) => c * env.sun.intensity * 1.55);
  const near = env.ambient.near;
  const farAmb = env.ambient.far;
  const o = { steps: 5, from: 0, to: 1, litClamp: env.litClamp };

  /** @param {number[]} r @param {number} b @param {number} [n] */
  const slice = (r, b, n = 2) => r.slice(Math.max(0, b - n), Math.min(r.length, b + n + 1));

  // Far-plane fogged ramps so bg1..bg4 keep hue and crisp stepped haze separation
  const pBg2 = stack.planes.find((/** @type {any} */ p) => p.name === 'bg2');
  const pBg3 = stack.planes.find((/** @type {any} */ p) => p.name === 'bg3');
  const pBg4 = stack.planes.find((/** @type {any} */ p) => p.name === 'bg4');
  const fog2 = pBg2 ? pBg2.haze : 0.22;
  const fog3 = pBg3 ? pBg3.haze : 0.38;
  const fog4 = pBg4 ? pBg4.haze : 0.54;

  const spec = {
    ramps: [
      skyRamp,
      R.cloud,
      R.glass,
      R.concrete,
      R.warmWall,
      R.towerRed,
      R.foliage,
      R.steel,
      R.train,
      R.stripe,
      R.windowDk,
      R.signal,
      // Play / near lit ramps under sun key
      ...mixRamps(
        [slice(R.concrete, 3), slice(R.glass, 3), slice(R.train, 3), slice(R.steel, 2), slice(R.foliage, 2), slice(R.warmWall, 2)],
        [sunMax],
        { ...o, steps: 5, fill: near },
      ),
      // Sunlit white clouds and bright sunlit concrete
      litRamp(R.cloud, sunMax, { ...o, steps: 5, fill: farAmb }),
      // Mid-ground (bg2) fogged ramps
      litRamp(slice(R.glass, 3), sunMax, { ...o, steps: 5, fill: farAmb, fog: env.fog.far, fogAmount: fog2 }),
      litRamp(slice(R.concrete, 3), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog2 }),
      // Far-mid (bg3) fogged ramps
      litRamp(slice(R.glass, 3), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog3 }),
      litRamp(slice(R.concrete, 3), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog3 }),
      // Farthest skyline (bg4) + red spire in atmospheric mist
      litRamp(slice(R.glass, 3), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog4 }),
      litRamp(slice(R.towerRed, 2), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog4 }),
      // Air in-betweens over sky and far bands
      ...airRamps(skyRamp, env, { fogAt: [0.75, 0.84, 0.93] }),
    ],
  };

  const budget = paletteBudget(spec);
  if (budget.count > 256) {
    // Trim cleanly if a future mood overflows
    return buildPalette({ colors: budget.colors.slice(0, 256) });
  }
  return buildPalette(spec);
}

/**
 * Apply the active mood's UI color tokens onto the document root CSS variables.
 * @param {typeof MOODS.day} mood
 */
export function applyMoodCss(mood) {
  if (typeof document === 'undefined' || !document.documentElement?.style?.setProperty) return;
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(mood.ui)) {
    const cssVar = `--ui-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
    root.setProperty(cssVar, v);
  }
}
