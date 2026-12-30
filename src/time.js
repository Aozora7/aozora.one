// @ts-check
/**
 * Lightweight, zero-dependency time-of-day solar resolver, static fallback schedule,
 * and immediate UI theme definitions.
 *
 * Kept separate from `src/moods.js` so the live browser bundle never imports the
 * offline WebGL2 `pixelcore` engine. Full scene palettes live in `src/moods.js` and
 * exported `assets/moods/<id>/manifest.json` packs loaded lazily on demand.
 */
import { detectViewerTimeZone, getTimeZoneCoords } from './tz-coords.js';

/** @typedef {'dawn' | 'day' | 'dusk' | 'night'} MoodId */
/** @typedef {{ dawn: number | null, day: number | null, dusk: number | null, night: number | null }} MoodSchedule */

/** @type {readonly MoodId[]} */
export const MOOD_IDS = Object.freeze(['dawn', 'day', 'dusk', 'night']);

/** Default fallback local-hour start boundaries (24h clock, inclusive) when solar detection is unavailable or disabled. */
export const DEFAULT_SCHEDULE = Object.freeze({
  dawn: 5,   // 05:00 - 07:59
  day: 8,    // 08:00 - 16:59
  dusk: 17,  // 17:00 - 19:59
  night: 20, // 20:00 - 04:59
});

/**
 * Default solar elevation thresholds (degrees above geometric horizon):
 *   - below -6 deg (civil twilight)  -> 'night'
 *   - -6 deg to +4 deg rising        -> 'dawn'  (centered on sunrise at -0.833 deg)
 *   - at or above +4 deg             -> 'day'
 *   - +4 deg to -6 deg setting       -> 'dusk'  (centered on sunset at -0.833 deg)
 */
export const DEFAULT_SOLAR_ELEVATIONS = Object.freeze({
  night: -6,
  day: 4,
});

const SUNRISE_ELEVATION_DEG = -0.833;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const MS_PER_MIN = 60000;
const MS_PER_DAY = 86400000;

/**
 * Lightweight per-mood metadata + initial UI tokens so the page background and
 * OS login screen match the resolved time of day immediately before `manifest.json` loads.
 * @type {Record<MoodId, { id: MoodId, label: string, hourHint: string, skyZenith: string, ui: Record<string, string> }>}
 */
export const MOOD_PRESETS = {
  dawn: {
    id: 'dawn',
    label: 'Dawn',
    hourHint: '05:00',
    skyZenith: '#223160',
    ui: {
      bg: 'rgba(20, 18, 36, 0.94)',
      bgSolid: '#141224',
      chrome: '#211d3a',
      barBg: 'rgba(20, 18, 36, 0.90)',
      panelInner: '#242040',
      borderOuter: '#0e0c1a',
      borderHi: '#f4b8a4',
      borderLo: '#4c3f6e',
      text: '#fcf3f0',
      textMuted: '#c8b4cc',
      accent: '#f09c86',
      accentHi: '#ffd8be',
      accentWarm: '#f06858',
      btnBg: '#272244',
      btnHover: '#38315e',
      btnPress: '#1a1630',
      rowHover: 'rgba(240, 156, 134, 0.18)',
      shadow: 'rgba(10, 8, 22, 0.62)',
      loginBg: '#121024',
      loginGlow: 'rgba(218, 128, 146, 0.24)',
    },
  },
  day: {
    id: 'day',
    label: 'Day',
    hourHint: '08:00',
    skyZenith: '#12629e',
    ui: {
      bg: 'rgba(11, 20, 35, 0.94)',
      bgSolid: '#0b1423',
      chrome: '#13233b',
      barBg: 'rgba(11, 20, 35, 0.90)',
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
      rowHover: 'rgba(78, 168, 240, 0.18)',
      shadow: 'rgba(6, 13, 25, 0.58)',
      loginBg: '#0b1628',
      loginGlow: 'rgba(36, 118, 178, 0.28)',
    },
  },
  dusk: {
    id: 'dusk',
    label: 'Dusk',
    hourHint: '17:00',
    skyZenith: '#141d3c',
    ui: {
      bg: 'rgba(15, 20, 38, 0.94)',
      bgSolid: '#0f1426',
      chrome: '#1b2340',
      barBg: 'rgba(15, 20, 38, 0.91)',
      panelInner: '#1f2848',
      borderOuter: '#080c18',
      borderHi: '#f4be7a',
      borderLo: '#3e4a70',
      text: '#faf4ec',
      textMuted: '#b6bed4',
      accent: '#f0a660',
      accentHi: '#ffd89a',
      accentWarm: '#eb5850',
      btnBg: '#20294a',
      btnHover: '#303d68',
      btnPress: '#141a30',
      rowHover: 'rgba(240, 166, 96, 0.18)',
      shadow: 'rgba(6, 9, 20, 0.66)',
      loginBg: '#0e1428',
      loginGlow: 'rgba(224, 152, 92, 0.22)',
    },
  },
  night: {
    id: 'night',
    label: 'Night',
    hourHint: '20:00',
    skyZenith: '#070b1a',
    ui: {
      bg: 'rgba(8, 12, 24, 0.95)',
      bgSolid: '#080c18',
      chrome: '#101830',
      barBg: 'rgba(8, 12, 24, 0.92)',
      panelInner: '#131d38',
      borderOuter: '#040710',
      borderHi: '#789ee0',
      borderLo: '#263864',
      text: '#eaf1fc',
      textMuted: '#8ca2cc',
      accent: '#6c9cf0',
      accentHi: '#b4d4ff',
      accentWarm: '#f2a84b',
      btnBg: '#131e3a',
      btnHover: '#1f305c',
      btnPress: '#0c1326',
      rowHover: 'rgba(108, 156, 240, 0.18)',
      shadow: 'rgba(2, 4, 12, 0.72)',
      loginBg: '#060a16',
      loginGlow: 'rgba(54, 88, 168, 0.26)',
    },
  },
};

/**
 * Type guard checking whether a string is a valid time-of-day mood id.
 * @param {string | null | undefined} id
 * @returns {id is MoodId}
 */
export function isValidMoodId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(MOOD_PRESETS, id);
}

/**
 * Compute NOAA / Meeus solar position for a UTC timestamp (or Date) and geographic coordinates.
 * Accurate to ~0.01 deg (< 1 min) from 1900 to 2100.
 * @param {Date | number} dateOrMs
 * @param {number} lat Latitude in degrees (-90..90, north positive)
 * @param {number} lon Longitude in degrees (-180..180, east positive)
 * @returns {{ elevation: number, hourAngle: number, rising: boolean, declination: number, eqTime: number }}
 */
export function computeSolarPosition(dateOrMs, lat, lon) {
  const ms = typeof dateOrMs === 'number' ? dateOrMs : dateOrMs.getTime();
  const jd = ms / MS_PER_DAY + 2440587.5;
  const T = (jd - 2451545.0) / 36525.0;

  const L0 = ((280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360 + 360) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);

  const mRad = M * DEG_TO_RAD;
  const C = Math.sin(mRad) * (1.914602 - T * (0.004817 + 0.000014 * T))
    + Math.sin(2 * mRad) * (0.019993 - 0.000101 * T)
    + Math.sin(3 * mRad) * 0.000289;

  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * DEG_TO_RAD);

  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * DEG_TO_RAD);

  const sinDecl = Math.sin(eps * DEG_TO_RAD) * Math.sin(lambda * DEG_TO_RAD);
  const declRad = Math.asin(Math.max(-1, Math.min(1, sinDecl)));

  const y = Math.tan((eps * 0.5) * DEG_TO_RAD) ** 2;
  const l0Rad = L0 * DEG_TO_RAD;
  const eqTime = 4 * RAD_TO_DEG * (
    y * Math.sin(2 * l0Rad)
    - 2 * e * Math.sin(mRad)
    + 4 * e * y * Math.sin(mRad) * Math.cos(2 * l0Rad)
    - 0.5 * y * y * Math.sin(4 * l0Rad)
    - 1.25 * e * e * Math.sin(2 * mRad)
  );

  const utcMin = (((ms % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY) / MS_PER_MIN;
  const trueSolarTime = ((utcMin + eqTime + 4 * lon) % 1440 + 1440) % 1440;
  const hourAngle = trueSolarTime * 0.25 - 180; // [-180, 180), < 0 before solar noon

  const latRad = Math.max(-89.9, Math.min(89.9, lat)) * DEG_TO_RAD;
  const sinElev = Math.sin(latRad) * Math.sin(declRad)
    + Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngle * DEG_TO_RAD);
  const elevation = Math.asin(Math.max(-1, Math.min(1, sinElev))) * RAD_TO_DEG;

  return {
    elevation,
    hourAngle,
    rising: hourAngle < 0,
    declination: declRad * RAD_TO_DEG,
    eqTime,
  };
}

/**
 * Resolve the mood directly from solar elevation and rising/setting phase.
 * Naturally handles midnight sun, white nights, and polar night without NaN edge cases.
 * @param {Date | number} dateOrMs
 * @param {number} lat
 * @param {number} lon
 * @param {{ night?: number, day?: number }} [thresholds]
 * @returns {MoodId}
 */
export function resolveMoodForSolar(dateOrMs, lat, lon, thresholds) {
  const nightDeg = Number.isFinite(thresholds?.night) ? Number(thresholds?.night) : DEFAULT_SOLAR_ELEVATIONS.night;
  const dayDeg = Number.isFinite(thresholds?.day) ? Number(thresholds?.day) : DEFAULT_SOLAR_ELEVATIONS.day;
  const pos = computeSolarPosition(dateOrMs, lat, lon);
  if (pos.elevation < nightDeg) return 'night';
  if (pos.elevation >= dayDeg) return 'day';
  return pos.rising ? 'dawn' : 'dusk';
}

/** @type {Map<string, Intl.DateTimeFormat>} */
const zonedFmtCache = new Map();

/**
 * Return a cached `Intl.DateTimeFormat` for breaking a timestamp into wall-clock parts in `timeZone`.
 * @param {string} timeZone
 * @returns {Intl.DateTimeFormat | null}
 */
function getZonedFormatter(timeZone) {
  if (zonedFmtCache.has(timeZone)) return zonedFmtCache.get(timeZone) || null;
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    zonedFmtCache.set(timeZone, fmt);
    return fmt;
  } catch {
    return null;
  }
}

/**
 * Extract `{ year, month, day, hour, minute, second }` for a UTC timestamp in either the
 * system local time zone (when `timeZone` is omitted/matching) or an explicit IANA zone.
 * @param {number} utcMs
 * @param {string | null} [timeZone]
 */
function getWallClockParts(utcMs, timeZone) {
  const d = new Date(utcMs);
  if (!timeZone || timeZone === detectViewerTimeZone()) {
    return {
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      hour: d.getHours(),
      minute: d.getMinutes(),
      second: d.getSeconds(),
    };
  }
  const fmt = getZonedFormatter(timeZone);
  if (!fmt) {
    return {
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      hour: d.getHours(),
      minute: d.getMinutes(),
      second: d.getSeconds(),
    };
  }
  const parts = fmt.formatToParts(d);
  let year = 1970, month = 1, day = 1, hour = 0, minute = 0, second = 0;
  for (const p of parts) {
    if (p.type === 'year') year = Number(p.value);
    else if (p.type === 'month') month = Number(p.value);
    else if (p.type === 'day') day = Number(p.value);
    else if (p.type === 'hour') hour = Number(p.value) % 24;
    else if (p.type === 'minute') minute = Number(p.value);
    else if (p.type === 'second') second = Number(p.value);
  }
  return { year, month, day, hour, minute, second };
}

/**
 * Convert a wall-clock date + fractional hour in `timeZone` (or system local time) to a UTC epoch ms.
 * Handles DST transitions and half-hour / 45-minute zones cleanly.
 * @param {number} year
 * @param {number} month 1..12
 * @param {number} day 1..31
 * @param {number} hourFloat Fractional hour (0..24)
 * @param {string | null} [timeZone]
 * @returns {number}
 */
export function wallClockToUtcMs(year, month, day, hourFloat, timeZone) {
  const totalSec = Math.round(hourFloat * 3600);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  if (!timeZone || timeZone === detectViewerTimeZone()) {
    return new Date(year, month - 1, day, h, m, s, 0).getTime();
  }
  const fmt = getZonedFormatter(timeZone);
  if (!fmt) {
    return new Date(year, month - 1, day, h, m, s, 0).getTime();
  }

  const targetUtc = Date.UTC(year, month - 1, day, h, m, s, 0);
  const offsetAt = (/** @type {number} */ utcMs) => {
    const p = getWallClockParts(utcMs, timeZone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0) - utcMs;
  };
  const t1 = targetUtc - offsetAt(targetUtc);
  return targetUtc - offsetAt(t1);
}

/**
 * Convert a UTC timestamp to a fractional local hour (0..23.999) in `timeZone` (or system local time).
 * @param {number | null} utcMs
 * @param {string | null} [timeZone]
 * @returns {number | null}
 */
function utcMsToLocalHour(utcMs, timeZone) {
  if (utcMs === null || !Number.isFinite(utcMs)) return null;
  const p = getWallClockParts(utcMs, timeZone);
  return p.hour + p.minute / 60 + p.second / 3600;
}

/**
 * Refine solar noon (hourAngle = 0) near `approxUtcMs`.
 * @param {number} approxUtcMs
 * @param {number} lat
 * @param {number} lon
 */
function findSolarNoonMs(approxUtcMs, lat, lon) {
  let t = approxUtcMs;
  for (let i = 0; i < 2; i++) {
    const { hourAngle } = computeSolarPosition(t, lat, lon);
    t -= hourAngle * 4 * MS_PER_MIN;
  }
  return t;
}

/**
 * Refine solar midnight (hourAngle = +/-180) near `approxUtcMs`.
 * @param {number} approxUtcMs
 * @param {number} lat
 * @param {number} lon
 */
function findSolarMidnightMs(approxUtcMs, lat, lon) {
  let t = approxUtcMs;
  for (let i = 0; i < 2; i++) {
    const { hourAngle } = computeSolarPosition(t, lat, lon);
    const deltaDeg = hourAngle >= 0 ? (180 - hourAngle) : (-180 - hourAngle);
    t += deltaDeg * 4 * MS_PER_MIN;
  }
  return t;
}

/**
 * Bisect the exact UTC timestamp where solar elevation crosses `targetDeg` on `[tA, tB]`.
 * 18 iterations over ~12h converges to ~0.16 s and stays 100% consistent with `computeSolarPosition`.
 * @param {number} tA
 * @param {number} tB
 * @param {number} lat
 * @param {number} lon
 * @param {number} targetDeg
 * @param {boolean} rising
 * @returns {number | null}
 */
function findElevationCrossingMs(tA, tB, lat, lon, targetDeg, rising) {
  const eA = computeSolarPosition(tA, lat, lon).elevation;
  const eB = computeSolarPosition(tB, lat, lon).elevation;
  if (rising) {
    if (eA >= targetDeg || eB < targetDeg) return null;
  } else {
    if (eA < targetDeg || eB >= targetDeg) return null;
  }

  let lo = tA;
  let hi = tB;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) * 0.5;
    const em = computeSolarPosition(mid, lat, lon).elevation;
    if (rising ? em < targetDeg : em >= targetDeg) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) * 0.5;
}

/** @type {Map<string, ReturnType<typeof computeSolarScheduleUncached>>} */
const solarScheduleCache = new Map();

/**
 * Compute today's solar mood transition schedule and sunrise/sunset times for `(date, lat, lon)`.
 * @param {Date} date
 * @param {number} lat
 * @param {number} lon
 * @param {{ timeZone?: string | null, solarElevation?: { night?: number, day?: number } }} [opts]
 */
function computeSolarScheduleUncached(date, lat, lon, opts = {}) {
  const tz = opts.timeZone ?? null;
  const nightDeg = Number.isFinite(opts.solarElevation?.night)
    ? Number(opts.solarElevation?.night)
    : DEFAULT_SOLAR_ELEVATIONS.night;
  const dayDeg = Number.isFinite(opts.solarElevation?.day)
    ? Number(opts.solarElevation?.day)
    : DEFAULT_SOLAR_ELEVATIONS.day;

  const p = getWallClockParts(date.getTime(), tz);
  const localNoonMs = wallClockToUtcMs(p.year, p.month, p.day, 12, tz);
  const solarNoonMs = findSolarNoonMs(localNoonMs, lat, lon);
  const prevMidnightMs = findSolarMidnightMs(solarNoonMs - 12 * 3600000, lat, lon);
  const nextMidnightMs = findSolarMidnightMs(solarNoonMs + 12 * 3600000, lat, lon);

  const prevMinElev = computeSolarPosition(prevMidnightMs, lat, lon).elevation;
  const noonMaxElev = computeSolarPosition(solarNoonMs, lat, lon).elevation;

  let dawnMs = findElevationCrossingMs(prevMidnightMs, solarNoonMs, lat, lon, nightDeg, true);
  if (dawnMs === null && prevMinElev >= nightDeg && prevMinElev < dayDeg) {
    // High-latitude white night: twilight never drops below nightDeg; dawn begins at solar midnight
    dawnMs = prevMidnightMs;
  }

  const dayMs = findElevationCrossingMs(prevMidnightMs, solarNoonMs, lat, lon, dayDeg, true);

  let duskMs = findElevationCrossingMs(solarNoonMs, nextMidnightMs, lat, lon, dayDeg, false);
  if (duskMs === null && noonMaxElev >= nightDeg && noonMaxElev < dayDeg) {
    // Subpolar winter: sun peaks in twilight/golden hour without reaching dayDeg; dusk starts at solar noon
    duskMs = solarNoonMs;
  }

  const nightMs = findElevationCrossingMs(solarNoonMs, nextMidnightMs, lat, lon, nightDeg, false);
  const sunriseMs = findElevationCrossingMs(prevMidnightMs, solarNoonMs, lat, lon, SUNRISE_ELEVATION_DEG, true);
  const sunsetMs = findElevationCrossingMs(solarNoonMs, nextMidnightMs, lat, lon, SUNRISE_ELEVATION_DEG, false);

  /** @type {MoodSchedule} */
  const schedule = {
    dawn: utcMsToLocalHour(dawnMs, tz),
    day: utcMsToLocalHour(dayMs, tz),
    dusk: utcMsToLocalHour(duskMs, tz),
    night: utcMsToLocalHour(nightMs, tz),
  };

  return {
    schedule,
    sunrise: utcMsToLocalHour(sunriseMs, tz),
    sunset: utcMsToLocalHour(sunsetMs, tz),
    solarNoon: utcMsToLocalHour(solarNoonMs, tz),
    timestamps: {
      dawn: dawnMs,
      day: dayMs,
      dusk: duskMs,
      night: nightMs,
      sunrise: sunriseMs,
      sunset: sunsetMs,
      solarNoon: solarNoonMs,
    },
  };
}

/**
 * Compute (with lightweight daily caching) today's solar transition schedule for `(date, lat, lon)`.
 * @param {Date} date
 * @param {number} lat
 * @param {number} lon
 * @param {{ timeZone?: string | null, solarElevation?: { night?: number, day?: number } }} [opts]
 */
export function computeSolarSchedule(date, lat, lon, opts = {}) {
  const tz = opts.timeZone ?? detectViewerTimeZone() ?? '';
  const p = getWallClockParts(date.getTime(), opts.timeZone ?? null);
  const nightDeg = Number.isFinite(opts.solarElevation?.night)
    ? Number(opts.solarElevation?.night)
    : DEFAULT_SOLAR_ELEVATIONS.night;
  const dayDeg = Number.isFinite(opts.solarElevation?.day)
    ? Number(opts.solarElevation?.day)
    : DEFAULT_SOLAR_ELEVATIONS.day;
  const key = `${p.year}-${p.month}-${p.day}|${tz}|${lat.toFixed(2)},${lon.toFixed(2)}|${nightDeg},${dayDeg}`;

  const cached = solarScheduleCache.get(key);
  if (cached) return cached;

  if (solarScheduleCache.size >= 32) {
    solarScheduleCache.clear();
  }
  const computed = computeSolarScheduleUncached(date, lat, lon, opts);
  solarScheduleCache.set(key, computed);
  return computed;
}

/**
 * Resolve the active mood id for a given local hour (0-23.999) using a static clock schedule.
 * @param {number} hour
 * @param {Partial<typeof DEFAULT_SCHEDULE>} [schedule]
 * @returns {MoodId}
 */
export function resolveMoodForHour(hour, schedule) {
  const s = { ...DEFAULT_SCHEDULE, ...(schedule || {}) };
  const h = ((Number(hour) % 24) + 24) % 24;
  if (h >= s.dawn && h < s.day) return 'dawn';
  if (h >= s.day && h < s.dusk) return 'day';
  if (h >= s.dusk && h < s.night) return 'dusk';
  return 'night';
}

/**
 * Resolve the active mood and today's transition schedule for a Date instance.
 *
 * Uses coarse IANA time zone coordinates + solar elevation when `solar !== false` and a
 * geographic zone (or explicit `coords`) is available, falling back seamlessly to `schedule`.
 * @param {Date} [date]
 * @param {{
 *   solar?: boolean,
 *   schedule?: Partial<typeof DEFAULT_SCHEDULE>,
 *   solarElevation?: { night?: number, day?: number },
 *   timeZone?: string | null,
 *   coords?: { lat: number, lon: number } | null,
 * }} [options]
 */
export function resolveTimeOfDay(date = new Date(), options = {}) {
  const fallbackSchedule = { ...DEFAULT_SCHEDULE, ...(options.schedule || {}) };
  const useSolar = options.solar !== false;
  const tz = options.timeZone !== undefined ? options.timeZone : detectViewerTimeZone();

  let lat = null;
  let lon = null;
  let resolvedTz = tz;
  let canonicalTz = tz;

  if (useSolar) {
    if (options.coords && Number.isFinite(options.coords.lat) && Number.isFinite(options.coords.lon)) {
      lat = options.coords.lat;
      lon = options.coords.lon;
    } else {
      const detected = getTimeZoneCoords(tz);
      if (detected) {
        lat = detected.lat;
        lon = detected.lon;
        resolvedTz = detected.timeZone;
        canonicalTz = detected.canonicalZone;
      }
    }
  }

  if (lat !== null && lon !== null) {
    const effectiveTz = options.timeZone ? canonicalTz : null;
    const pos = computeSolarPosition(date, lat, lon);
    const moodId = resolveMoodForSolar(date, lat, lon, options.solarElevation);
    const daySolar = computeSolarSchedule(date, lat, lon, {
      timeZone: effectiveTz,
      solarElevation: options.solarElevation,
    });
    return {
      moodId,
      source: /** @type {'solar' | 'schedule'} */ ('solar'),
      schedule: daySolar.schedule,
      timeZone: resolvedTz,
      lat,
      lon,
      elevation: Math.round(pos.elevation * 10) / 10,
      sunrise: daySolar.sunrise,
      sunset: daySolar.sunset,
    };
  }

  const p = getWallClockParts(date.getTime(), options.timeZone ?? null);
  const localHour = p.hour + p.minute / 60 + p.second / 3600;
  return {
    moodId: resolveMoodForHour(localHour, fallbackSchedule),
    source: /** @type {'solar' | 'schedule'} */ ('schedule'),
    schedule: /** @type {MoodSchedule} */ ({
      dawn: fallbackSchedule.dawn,
      day: fallbackSchedule.day,
      dusk: fallbackSchedule.dusk,
      night: fallbackSchedule.night,
    }),
    timeZone: resolvedTz,
    lat: null,
    lon: null,
    elevation: null,
    sunrise: null,
    sunset: null,
  };
}

/**
 * Resolve the active mood id for a Date instance (defaults to current viewer local time).
 * Accepts either a static fallback schedule `{ dawn, day, dusk, night }` or a `resolveTimeOfDay` options object.
 * @param {Date} [date]
 * @param {Partial<typeof DEFAULT_SCHEDULE> | Parameters<typeof resolveTimeOfDay>[1]} [scheduleOrOptions]
 * @returns {MoodId}
 */
export function resolveMoodForDate(date = new Date(), scheduleOrOptions) {
  if (
    scheduleOrOptions
    && (
      'solar' in scheduleOrOptions
      || 'schedule' in scheduleOrOptions
      || 'timeZone' in scheduleOrOptions
      || 'coords' in scheduleOrOptions
      || 'solarElevation' in scheduleOrOptions
    )
  ) {
    return resolveTimeOfDay(date, /** @type {Parameters<typeof resolveTimeOfDay>[1]} */ (scheduleOrOptions)).moodId;
  }
  return resolveTimeOfDay(date, {
    schedule: /** @type {Partial<typeof DEFAULT_SCHEDULE> | undefined} */ (scheduleOrOptions),
  }).moodId;
}

/**
 * Format a schedule hour boundary (e.g., 5 -> "05:00", 8.167 -> "08:10", null -> "--:--").
 * @param {number | null | undefined} hour
 */
export function formatScheduleHour(hour) {
  if (hour === null || hour === undefined || !Number.isFinite(Number(hour))) {
    return '--:--';
  }
  const totalMin = ((Math.round(Number(hour) * 60) % 1440) + 1440) % 1440;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
