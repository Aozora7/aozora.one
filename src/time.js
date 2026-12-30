// @ts-check
/**
 * Lightweight, zero-dependency time-of-day schedule and fallback UI theme definitions.
 *
 * Kept separate from `src/moods.js` so the live browser bundle never imports the
 * offline WebGL2 `pixelcore` engine. Full scene palettes live in `src/moods.js` and
 * exported `assets/moods/<id>/manifest.json` packs loaded lazily on demand.
 */

/** @typedef {'dawn' | 'day' | 'dusk' | 'night'} MoodId */

/** @type {readonly MoodId[]} */
export const MOOD_IDS = Object.freeze(['dawn', 'day', 'dusk', 'night']);

/** Default local-hour start boundaries (24h clock, inclusive). */
export const DEFAULT_SCHEDULE = Object.freeze({
  dawn: 5,   // 05:00 - 07:59
  day: 8,    // 08:00 - 16:59
  dusk: 17,  // 17:00 - 19:59
  night: 20, // 20:00 - 04:59
});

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
 * Resolve the active mood id for a given local hour (0-23.999).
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
 * Resolve the active mood id for a Date instance (defaults to current viewer local time).
 * @param {Date} [date]
 * @param {Partial<typeof DEFAULT_SCHEDULE>} [schedule]
 * @returns {MoodId}
 */
export function resolveMoodForDate(date = new Date(), schedule) {
  return resolveMoodForHour(date.getHours() + date.getMinutes() / 60, schedule);
}

/**
 * Format a schedule hour boundary (e.g., 5 -> "05:00").
 * @param {number} hour
 */
export function formatScheduleHour(hour) {
  const h = ((Math.floor(Number(hour)) % 24) + 24) % 24;
  return `${String(h).padStart(2, '0')}:00`;
}
