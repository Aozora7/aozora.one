// @ts-check
/**
 * Modular time-of-day mood & lighting definitions (offline pixelcore WebGL2 baking).
 *
 * Four cohesive anime Tokyo atmospheres sharing the same panoramic geometry:
 *   dawn  — Early sakura-peach & periwinkle sunrise, rose-apricot clouds, cool slate shadows
 *   day   — Vivid summer "aozora" cerulean-turquoise sky, warm cream cumulus, crisp emerald foliage
 *   dusk  — Golden-hour "tasogare" twilight: deep indigo zenith -> blazing amber horizon, glowing windows
 *   night — Crisp midnight Tokyo: astral navy sky, moon & stars, sparkling city lights & lit Tokyo Tower
 */
import {
  rampFrom, buildPalette, paletteBudget, litRamp, mixRamps, airRamps,
  hexToLinear, keyLight, mergeEnv, periodicEnv,
} from '../engine/pixelcore.js';
import { MOOD_PRESETS } from './time.js';

/** @typedef {'dawn' | 'day' | 'dusk' | 'night'} MoodId */

export const MOODS = {
  dawn: {
    id: /** @type {const} */ ('dawn'),
    label: 'Early Dawn',
    zenithStops: [0x223160, 0x2c3f76, 0x38508c],
    skyZenith: MOOD_PRESETS.dawn.skyZenith,
    skyDeepRgb: [22, 30, 64],
    // Soft Japanese sunrise: periwinkle-indigo zenith -> lavender -> rose sakura -> warm peach-apricot horizon
    skyStops: [0x38508c, 0x5669a4, 0x867fb4, 0xc292b2, 0xe8ae9e, 0xf8cea6, 0xfdeac6],
    skyBandCount: 11,
    skyGlow: { xFrac: 0.78, yOff: 78, rFrac: 0.62, steps: 2 },
    rimColor: 0xffd4b4,
    rimScale: 0.85,
    celestial: {
      stars: true,
      starCount: 18,
      starLowCount: 12,
      starMaxYFrac: 0.34,
      moon: false,
      birds: true,
      cloudPuffs: true,
    },
    ramps: {
      // Clouds: cool lavender-slate undersides -> soft rose-pink -> sunlit peach-cream crowns
      cloud:    rampFrom([0x5a5882, 0x827aa2, 0xb69cb6, 0xdfb4b4, 0xf4cfb8, 0xfce2c6, 0xfff4dc], 7),
      // Glass towers: deep periwinkle-indigo shade -> soft cool slate-blue -> rosy sunlit sheen
      glass:    rampFrom([0x181f38, 0x283556, 0x405278, 0x62749a, 0x909cb8, 0xc6c4d4], 7),
      // Concrete & mint-white mixed-use walls tinted by cool morning air & warm sunrise
      concrete: rampFrom([0x202236, 0x3a3d54, 0x5c5e74, 0x888496, 0xbab0b8, 0xe6d8d4], 7),
      // Warm cream & terracotta residential walls catching early peach sun
      warmWall: rampFrom([0x3c222e, 0x6a3c44, 0x9e5e5a, 0xc88a76, 0xe8b89a, 0xfce0c4], 6),
      // Softened sunrise vermilion-coral for Tokyo Tower & awnings
      towerRed: rampFrom([0x541a28, 0x942c38, 0xd44c48, 0xf47864], 5),
      // Dewy morning foliage: cool slate-teal shadows -> muted jade -> soft sunlit spring green
      foliage:  rampFrom([0x122634, 0x1e4444, 0x34744e, 0x68a856, 0xa8cf68, 0xdce68c], 6),
      // Structural slate-indigo steel
      steel:    rampFrom([0x121628, 0x222840, 0x38425e, 0x566482, 0x808eaa, 0xb4bdd0], 7),
      // Commuter train silver-ivory with rose-morning warmth
      train:    rampFrom([0x363e54, 0x5c667e, 0x8a94aa, 0xc0c4d2, 0xebe8ee], 6),
      // Aozora stripe cooled slightly in morning shade
      stripe:   rampFrom([0x1a447c, 0x2a6ebc, 0x509ce0, 0x92ccf4], 4),
      // Morning glass windows reflecting rose-lavender sky
      windowDk: rampFrom([0x1a2038, 0x2e3958, 0x546488, 0xa69eb8], 4),
      // Lit early-morning apartment/office window accents
      windowLit: [0xffe8a8, 0xffc678, 0xfff4d6, 0xb8e0f8],
      // Vivid sign accents: [crimson, golden-yellow, emerald, sunlit-cream, cobalt-sign]
      signal:   [0xe64a46, 0xf6be54, 0x48cc80, 0xfff2d2, 0x3078c8],
    },
    haze: {
      color: 0xc298b2,
      from: 0.08,
      to: 0.36,
      daylight: false,
    },
    light: {
      azimuth: 62,
      elevation: 20,
      behind: false,
      sunColor: [1.0, 0.78, 0.62],
      sunIntensity: 1.24,
      ambientNear: [0.14, 0.14, 0.24],
      ambientFar: [0.24, 0.22, 0.34],
      giSky: [0.11, 0.11, 0.18],
      fogNear: hexToLinear(0x886e94),
      fogFar: hexToLinear(0xc298b2),
      fogDensity: 0.50,
      cloudCookie: { kind: 'cloud', contrast: 0.16, scale: 220, speed: 5, far: 0.32 },
      litClamp: 1.0,
      bloom: { threshold: 0.92, intensity: 0.95, radius: 7, halo: 0 },
      grade: { exposure: 1.02, contrast: 1.06, saturation: 1.12 },
    },
    activity: {
      litWindowShare: 0.10,
      windowEmis: 92,
      trainHeadlightIntensity: 0.45,
      trainInteriorEmis: 76,
      trainHeadlightGlow: 0.28,
      beaconEmis: 120,
      signalEmis: 112,
      towerGlowEmis: 44,
      distantTrainLit: false,
      nightTwinkle: false,
      steamAlpha: 0.44,
    },
    ui: MOOD_PRESETS.dawn.ui,
  },

  day: {
    id: /** @type {const} */ ('day'),
    label: 'Clear Day',
    zenithStops: [0x12629e, 0x176ea6, 0x1c78ac],
    skyZenith: MOOD_PRESETS.day.skyZenith,
    skyDeepRgb: [8, 55, 114],
    // Saturated Japanese summer anime sky: rich cerulean-teal zenith -> vivid aqua -> luminous warm mint horizon
    skyStops: [0x1c78ac, 0x2692c4, 0x38aed8, 0x56c8e4, 0x82dce8, 0xb8eeec, 0xe2faee],
    skyBandCount: 11,
    skyGlow: { xFrac: 0.72, yOff: 130, rFrac: 0.65, steps: 2 },
    rimColor: 0xfff8dc,
    rimScale: 1.0,
    celestial: {
      stars: false,
      starCount: 0,
      starMaxYFrac: 0,
      moon: false,
      birds: true,
      cloudPuffs: true,
    },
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
      windowLit: [0xfff6d4, 0xffe49c, 0xdcf4ff, 0xfffee8],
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
      fogDensity: 0.56,
      cloudCookie: { kind: 'cloud', contrast: 0.22, scale: 220, speed: 5, far: 0.36 },
      litClamp: 1.0,
      bloom: { threshold: 0.96, intensity: 0.85, radius: 7, halo: 0 },
      grade: { exposure: 1.0, contrast: 1.06, saturation: 1.14 },
    },
    activity: {
      litWindowShare: 0.0,
      windowEmis: 0,
      trainHeadlightIntensity: 0,
      trainInteriorEmis: 0,
      trainHeadlightGlow: 0,
      beaconEmis: 118,
      signalEmis: 110,
      towerGlowEmis: 0,
      distantTrainLit: false,
      nightTwinkle: false,
      steamAlpha: 0.50,
    },
    ui: MOOD_PRESETS.day.ui,
  },

  dusk: {
    id: /** @type {const} */ ('dusk'),
    label: 'Golden Dusk',
    zenithStops: [0x151438, 0x1d1a48, 0x26205a],
    skyZenith: MOOD_PRESETS.dusk.skyZenith,
    skyDeepRgb: [14, 12, 42],
    // Makoto Shinkai golden-hour / tasogare twilight: deep royal indigo -> plum-violet -> crimson-coral -> blazing tangerine-gold
    skyStops: [0x26205a, 0x482b6c, 0x7e3772, 0xc24c62, 0xea7a4a, 0xf8b65c, 0xfde294],
    skyBandCount: 11,
    skyGlow: { xFrac: 0.70, yOff: 64, rFrac: 0.68, steps: 2 },
    rimColor: 0xffa858,
    rimScale: 1.15,
    celestial: {
      stars: true,
      starCount: 20,
      starLowCount: 16,
      starMaxYFrac: 0.36,
      moon: false,
      birds: true,
      cloudPuffs: true,
    },
    ramps: {
      // Clouds: rich twilight plum-violet shadow undersides -> crimson-coral mid -> molten amber-gold sunlit edges
      cloud:    rampFrom([0x3c2454, 0x623468, 0x9a4a6e, 0xd46e68, 0xf09c64, 0xfcc87c, 0xffeeb4], 7),
      // Glass towers: deep twilight violet-indigo shade -> smoky purple-steel -> blazing orange-gold sunset reflections
      glass:    rampFrom([0x16142c, 0x282246, 0x423460, 0x6c4c74, 0xa86e7c, 0xe6a682], 7),
      // Concrete & mixed-use walls bathed in warm sunset orange vs deep twilight plum shadows
      concrete: rampFrom([0x1e182c, 0x382c44, 0x5c465c, 0x8e6870, 0xc49482, 0xf0c6a2], 7),
      // Terracotta & warm stucco glowing warmly in magic hour
      warmWall: rampFrom([0x341624, 0x642a34, 0x9c463e, 0xd06e4e, 0xee9c68, 0xfcd294], 6),
      // Deep evening crimson-orange Tokyo Tower
      towerRed: rampFrom([0x4c1220, 0x8e202c, 0xd83c34, 0xff7048], 5),
      // Sunset-lit foliage: deep purple-teal shade -> rich olive-emerald -> warm golden-amber leaf tips
      foliage:  rampFrom([0x101c28, 0x1c3a36, 0x34663c, 0x6c963c, 0xb2b846, 0xe4d468], 6),
      // Dark twilight steel viaduct & railing
      steel:    rampFrom([0x100e1e, 0x201c34, 0x38304e, 0x5a4c6c, 0x8a728c, 0xc09ea8], 7),
      // Commuter train catching warm golden sunset light
      train:    rampFrom([0x2e2a42, 0x544c68, 0x84768e, 0xc0a8b0, 0xf2dac8], 6),
      // Train blue stripe shifted slightly deeper in twilight
      stripe:   rampFrom([0x16366c, 0x245ca8, 0x4888d4, 0x88bef4], 4),
      // Glass windows reflecting sunset amber & dusk indigo
      windowDk: rampFrom([0x18142c, 0x30244a, 0x68446c, 0xd88878], 4),
      // Warm tungsten golden, amber, soft ivory & subtle cyan office windows turning on at dusk
      windowLit: [0xffe07e, 0xffa84c, 0xfff2c2, 0x92dcf8],
      // Vivid sign accents: [crimson, golden-yellow, emerald, warm-cream, cobalt-sign]
      signal:   [0xf44642, 0xffc64a, 0x48e082, 0xfff0c4, 0x3482dc],
    },
    haze: {
      color: 0x9c566e,
      from: 0.08,
      to: 0.34,
      daylight: false,
    },
    light: {
      azimuth: 66,
      elevation: 15,
      behind: false,
      sunColor: [1.0, 0.62, 0.36],
      sunIntensity: 1.32,
      ambientNear: [0.13, 0.09, 0.19],
      ambientFar: [0.24, 0.15, 0.27],
      giSky: [0.11, 0.08, 0.16],
      fogNear: hexToLinear(0x6e3a5c),
      fogFar: hexToLinear(0x9c566e),
      fogDensity: 0.52,
      cloudCookie: { kind: 'cloud', contrast: 0.18, scale: 220, speed: 5, far: 0.30 },
      litClamp: 1.0,
      bloom: { threshold: 0.86, intensity: 1.15, radius: 7, halo: 0 },
      grade: { exposure: 1.04, contrast: 1.08, saturation: 1.18 },
    },
    activity: {
      litWindowShare: 0.34,
      windowEmis: 108,
      trainHeadlightIntensity: 0.85,
      trainInteriorEmis: 106,
      trainHeadlightGlow: 0.55,
      beaconEmis: 124,
      signalEmis: 118,
      towerGlowEmis: 98,
      distantTrainLit: true,
      nightTwinkle: false,
      steamAlpha: 0.40,
    },
    ui: MOOD_PRESETS.dusk.ui,
  },

  night: {
    id: /** @type {const} */ ('night'),
    label: 'Tokyo Night',
    zenithStops: [0x050814, 0x070c1c, 0x0a1126],
    skyZenith: MOOD_PRESETS.night.skyZenith,
    skyDeepRgb: [4, 7, 18],
    // Crisp anime Tokyo midnight: astral ink zenith -> deep midnight navy -> cool slate-indigo horizon city glow
    skyStops: [0x0a1126, 0x0f1a38, 0x16264e, 0x1e3464, 0x284378, 0x35538a, 0x456296],
    skyBandCount: 11,
    skyGlow: { xFrac: 0.615, yOff: 186, rFrac: 0.34, steps: 2 },
    rimColor: 0x6e94d4,
    rimScale: 0.55,
    celestial: {
      stars: true,
      starCount: 38,
      starLowCount: 46,
      starMaxYFrac: 0.62,
      moon: true,
      moonDx: 132,
      moonYOff: 186,
      birds: false,
      cloudPuffs: true,
    },
    ramps: {
      // Clouds: dark atmospheric midnight indigo masses with crisp silver-blue moonlit upper edges
      cloud:    rampFrom([0x101932, 0x172446, 0x20325c, 0x2c4374, 0x3e598e, 0x5676aa, 0x80a2d2], 7),
      // Glass towers: deep midnight navy silhouettes with cool moonlit slate sheen
      glass:    rampFrom([0x0a1020, 0x121d36, 0x1c2c4e, 0x2a406a, 0x3f5b8a, 0x6082b4], 7),
      // Concrete & mixed-use blocks in cool midnight shadow
      concrete: rampFrom([0x0e1424, 0x1a2338, 0x283550, 0x3c4c6a, 0x566886, 0x7a8eac], 7),
      // Warm residential buildings darkened under moonlight (retaining subtle warm-plum hue)
      warmWall: rampFrom([0x181122, 0x2c1e34, 0x442e44, 0x624458, 0x866270, 0xb08a92], 6),
      // Illuminated Tokyo Tower crimson-orange landmark lattice
      towerRed: rampFrom([0x3c121e, 0x782428, 0xc84434, 0xff8c48], 5),
      // Dark midnight pine-teal foliage with subtle cool moonlit crown edges
      foliage:  rampFrom([0x07121b, 0x0d222b, 0x15373c, 0x225150, 0x347068, 0x4e9082], 6),
      // Deep midnight steel viaduct & foreground safety railing
      steel:    rampFrom([0x080c18, 0x12192c, 0x1e2944, 0x2f4062, 0x475e84, 0x6884aa], 7),
      // Moonlit commuter train brushed steel
      train:    rampFrom([0x1a2236, 0x2d3a54, 0x475978, 0x6c82a2, 0x9cb4d2], 6),
      // Deep electric-blue livery stripe
      stripe:   rampFrom([0x103064, 0x1c54a2, 0x3884d8, 0x78beff], 4),
      // Dark night glass windows (unlit)
      windowDk: rampFrom([0x080d1b, 0x101a32, 0x1e3052, 0x38547e], 4),
      // Glowing Tokyo night windows: warm tungsten gold, amber-orange, warm ivory, cool office cyan
      windowLit: [0xffda78, 0xff9e44, 0xfff0c4, 0x84dcff],
      // Neon/signal accents: [ruby-red, warm-amber, emerald-signal, warm-headlight, neon-blue]
      signal:   [0xff4646, 0xffc448, 0x44ea88, 0xfff2c6, 0x3c94ff],
    },
    haze: {
      color: 0x22365e,
      from: 0.06,
      to: 0.34,
      daylight: false,
    },
    light: {
      azimuth: 38,
      elevation: 58,
      behind: false,
      sunColor: [0.52, 0.68, 0.96],
      sunIntensity: 0.68,
      ambientNear: [0.09, 0.11, 0.20],
      ambientFar: [0.14, 0.18, 0.30],
      giSky: [0.08, 0.11, 0.20],
      fogNear: hexToLinear(0x162444),
      fogFar: hexToLinear(0x283e6c),
      fogDensity: 0.48,
      cloudCookie: { kind: 'cloud', contrast: 0.10, scale: 240, speed: 4, far: 0.20 },
      litClamp: 1.0,
      bloom: { threshold: 0.78, intensity: 1.35, radius: 7, halo: 0 },
      grade: { exposure: 1.06, contrast: 1.10, saturation: 1.14 },
    },
    activity: {
      litWindowShare: 0.56,
      windowEmis: 122,
      trainHeadlightIntensity: 1.15,
      trainInteriorEmis: 122,
      trainHeadlightGlow: 0.85,
      beaconEmis: 128,
      signalEmis: 124,
      towerGlowEmis: 124,
      distantTrainLit: true,
      nightTwinkle: true,
      steamAlpha: 0.26,
    },
    ui: MOOD_PRESETS.night.ui,
  },
};

/** @type {readonly MoodId[]} */
export const ALL_MOOD_IDS = /** @type {const} */ (['dawn', 'day', 'dusk', 'night']);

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
 * @param {typeof MOODS.day | typeof MOODS.dawn | typeof MOODS.dusk | typeof MOODS.night} mood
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

  const isNight = mood.id === 'night';
  const base = stack.apply({
    palette: `mood_${mood.id}`,
    sky: {
      top: hexToLinear(mood.skyStops[0]),
      bottom: hexToLinear(mood.skyStops[mood.skyStops.length - 1]),
    },
    ambient: { near: L.ambientNear, far: L.ambientFar },
    gi: { sky: L.giSky, skyBelow: isNight ? 0.20 : 0.14, emissiveGain: isNight ? 2.1 : 1.5 },
    fog: {
      near: L.fogNear,
      far: L.fogFar,
      start: 0.60,
      density: L.fogDensity ?? 0.56,
      hue: 0.40,
      form: 0.72,
      keepShade: 0.65,
    },
    sun: {
      ...keyPatch.sun,
      wrap: 0.75,
      face: 0.52,
      cookie: L.cloudCookie,
      farShadow: isNight ? 0.45 : 0.62,
      farShadowAir: 0.35,
      cast: {
        ...(keyPatch.sun.cast ?? {}),
        floor: isNight ? 0.32 : 0.24,
        floorFar: 0.52,
      },
    },
    rim: { plane: true, gain: isNight ? 0.48 : 0.85, minThick: 10 },
    shafts: {
      mode: 'parallel',
      dir: keyPatch.sun.dir,
      color: L.sunColor,
      intensity: isNight ? 0.04 : mood.id === 'dusk' ? 0.16 : 0.12,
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
 * Build register-ready palette colors for a mood (<= 256 colors), holding all sunlit/moonlit,
 * shaded, fogged far-plane, emissive window, and sky/cloud/foliage/sign tones.
 * @param {typeof MOODS.day | typeof MOODS.dawn | typeof MOODS.dusk | typeof MOODS.night} mood
 * @param {any} env
 * @param {any} stack
 */
export function buildMoodPalette(mood, env, stack) {
  const R = mood.ramps;
  const zenithRamp = rampFrom(mood.zenithStops, 4);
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

  // For dusk/night/dawn, include smooth warm/cool lit-window glow ramps so bloom never rings or snaps to foreign hues
  const extraLitRamps = mood.activity.litWindowShare > 0
    ? [
        rampFrom([R.glass[1], 0x8e6034, R.windowLit[1], R.windowLit[0], 0xfffce4], 6),
        rampFrom([R.glass[1], 0x3a648c, R.windowLit[3], 0xe8faff], 4),
        rampFrom([R.towerRed[1], 0xd85430, 0xff9848, 0xffe49c], 4),
      ]
    : [];

  const spec = {
    ramps: [
      zenithRamp,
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
      R.windowLit,
      R.signal,
      ...extraLitRamps,
      // Play / near lit ramps under key light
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
 * @param {typeof MOODS.day | typeof MOODS.dawn | typeof MOODS.dusk | typeof MOODS.night} mood
 */
export function applyMoodCss(mood) {
  if (typeof document === 'undefined' || !document.documentElement?.style?.setProperty) return;
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(mood.ui)) {
    const cssVar = `--ui-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
    root.setProperty(cssVar, v);
  }
}
