// @ts-check
/**
 * Modular mood & lighting definitions.
 *
 * Bright daytime ("aozora") baseline: vivid summer turquoise-cerulean sky,
 * warm sunlit cream-over-aqua cumulus clouds, high-contrast lime-to-emerald foliage,
 * mixed-use warm stucco / mint-tile / steel-teal architecture, and crisp crimson/gold sign accents.
 */
import {
  rampFrom, buildPalette, paletteBudget, litRamp, mixRamps, airRamps,
  hexToLinear, keyLight, mergeEnv, periodicEnv,
} from '../engine/pixelcore.js';

/** @typedef {'day' | 'dusk' | 'night'} MoodId */

export const MOODS = {
  day: {
    id: /** @type {const} */ ('day'),
    label: 'Clear Day',
    // Saturated Japanese summer anime sky: rich cerulean-teal zenith -> vivid aqua -> luminous warm mint horizon
    skyStops: [0x1c78ac, 0x2692c4, 0x38aed8, 0x56c8e4, 0x82dce8, 0xb8eeec, 0xe2faee],
    skyBandCount: 11,
    ramps: {
      // Clouds: crisp aqua shadow corners -> luminous warm sunlit cream-ivory across most of the cloud mass
      cloud:    rampFrom([0x68b4c8, 0x9cd6de, 0xc8ecea, 0xedf6dc, 0xf8f6d2, 0xfffee8], 7),
      // Glass towers: deep navy-teal shadows -> rich steel-blue bodies -> crisp sky highlights (strong contrast vs bright clouds)
      glass:    rampFrom([0x14263c, 0x203e5c, 0x305c80, 0x4a7ea2, 0x76aec8, 0xb2dce8], 7),
      // Concrete & Japanese mint-white tiled mixed-use walls (deeper shadows so silhouettes pop cleanly)
      concrete: rampFrom([0x1c2836, 0x344656, 0x546a78, 0x7e969e, 0xb2c8c8, 0xdeece6], 7),
      // Warm cream stucco & rich terracotta residential walls
      warmWall: rampFrom([0x3c2022, 0x6a3a32, 0x9e5c48, 0xc88a68, 0xe8be96, 0xfce6c2], 6),
      // Vivid crimson/vermilion for Tokyo Tower, banners, awnings, rooftop billboards
      towerRed: rampFrom([0x5a1820, 0x9e2628, 0xdc3e36, 0xf86850], 5),
      // Bold vibrant foliage: deep teal-indigo shadow pockets -> emerald -> sunlit lime-yellow crowns
      foliage:  rampFrom([0x123232, 0x1e5c40, 0x389642, 0x74c644, 0xb8e654, 0xe4f882], 6),
      // Crisp structural slate-indigo steel for viaduct, catenary masts, railing
      steel:    rampFrom([0x101828, 0x1e2c42, 0x324662, 0x4e6c8c, 0x789ab8, 0xacc8dc], 7),
      // Brushed sunlit silver-ivory commuter train body
      train:    rampFrom([0x364658, 0x5e7286, 0x8ea4b8, 0xc2d4e0, 0xecf4f8], 6),
      // Vivid aozora sky-blue livery stripe & street-sign accents
      stripe:   rampFrom([0x124c8c, 0x1e7cd4, 0x44b0f2, 0x8ce0ff], 4),
      // Crisp dark-tinted glass windows with bright aqua reflection
      windowDk: rampFrom([0x162438, 0x26405e, 0x46769e, 0x88cce4], 4),
      // Vivid sign accents: [crimson, golden-yellow, emerald, sunlit-cream, cobalt-sign]
      signal:   [0xeb443c, 0xf8c246, 0x44dc7c, 0xfff6d4, 0x2682dc],
    },
    haze: {
      preset: /** @type {const} */ ('day'),
      color: 0x78bed6,
      floor: { near: 0.04, far: 0.26 },
    },
    light: {
      azimuth: 46,
      elevation: 54,
      behind: false,
      sunColor: [1.0, 0.96, 0.85],
      sunIntensity: 1.46,
      ambientNear: [0.13, 0.16, 0.21],
      ambientFar: [0.22, 0.29, 0.36],
      giSky: [0.10, 0.14, 0.19],
      fogNear: hexToLinear(0x529ab8),
      fogFar: hexToLinear(0x7cc2d8),
      cloudCookie: { kind: 'cloud', contrast: 0.22, scale: 220, speed: 5, far: 0.36 },
      litClamp: 1.0,
      bloom: { threshold: 0.96, intensity: 0.85, radius: 7, halo: 0 },
      grade: { exposure: 1.0, contrast: 1.06, saturation: 1.14 },
    },
    activity: {
      litWindowShare: 0.04,
      trainHeadlightIntensity: 0,
      trainInteriorEmis: 0,
      beaconEmis: 118,
      signalEmis: 110,
    },
    ui: {
      bg: 'rgba(11, 20, 35, 0.94)',
      bgSolid: '#0b1423',
      panelInner: '#152842',
      borderOuter: '#091120',
      borderHi: '#7ad8e8',
      borderLo: '#275274',
      text: '#f2f9fc',
      textMuted: '#9cc8dc',
      accent: '#48bce6',
      accentHi: '#a4f0f8',
      accentWarm: '#eb443c',
      btnBg: '#162b46',
      btnHover: '#224468',
      btnPress: '#0e1d32',
      shadow: 'rgba(6, 13, 25, 0.58)',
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
      start: 0.60,
      density: 0.56,
      hue: 0.40,
      form: 0.72,
      keepShade: 0.65,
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
      intensity: 0.12,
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
 * Build register-ready palette colors for a mood (<= 256 colors), holding all sunlit,
 * shaded, fogged far-plane, and sky/cloud/foliage/sign tones.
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

  const pBg2 = stack.planes.find((/** @type {any} */ p) => p.name === 'bg2');
  const pBg3 = stack.planes.find((/** @type {any} */ p) => p.name === 'bg3');
  const pBg4 = stack.planes.find((/** @type {any} */ p) => p.name === 'bg4');
  const fog2 = pBg2 ? pBg2.haze : 0.22;
  const fog3 = pBg3 ? pBg3.haze : 0.36;
  const fog4 = pBg4 ? pBg4.haze : 0.50;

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
      // Play / near lit ramps under warm summer key
      ...mixRamps(
        [slice(R.concrete, 3), slice(R.glass, 3), slice(R.train, 3), slice(R.steel, 2), slice(R.foliage, 3), slice(R.warmWall, 3), slice(R.towerRed, 2)],
        [sunMax],
        { ...o, steps: 5, fill: near },
      ),
      litRamp(R.cloud, sunMax, { ...o, steps: 5, fill: farAmb }),
      litRamp(slice(R.glass, 3), sunMax, { ...o, steps: 5, fill: farAmb, fog: env.fog.far, fogAmount: fog2 }),
      litRamp(slice(R.concrete, 3), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog2 }),
      litRamp(slice(R.warmWall, 3), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog2 }),
      litRamp(slice(R.glass, 3), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog3 }),
      litRamp(slice(R.concrete, 3), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog3 }),
      litRamp(slice(R.glass, 3), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog4 }),
      litRamp(slice(R.towerRed, 2), sunMax, { ...o, steps: 4, fill: farAmb, fog: env.fog.far, fogAmount: fog4 }),
      ...airRamps(skyRamp, env, { fogAt: [0.75, 0.84, 0.93] }),
    ],
  };

  const budget = paletteBudget(spec);
  if (budget.count > 256) {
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
