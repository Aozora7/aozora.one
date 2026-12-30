// @ts-check
/**
 * 16x16 integer-rect crispEdges pixel-art SVG icon library for terminal rows and system tray.
 */

/** @type {Readonly<Record<string, string>>} */
export const PIXEL_ICONS = Object.freeze({
  github: `
    <rect x="4" y="1" width="2" height="1"/><rect x="10" y="1" width="2" height="1"/>
    <rect x="4" y="2" width="3" height="1"/><rect x="9" y="2" width="3" height="1"/>
    <rect x="3" y="3" width="10" height="1"/>
    <rect x="2" y="4" width="12" height="4"/>
    <rect x="3" y="8" width="10" height="1"/>
    <rect x="5" y="9" width="6" height="1"/>
    <rect x="1" y="10" width="2" height="1"/><rect x="5" y="10" width="6" height="1"/>
    <rect x="2" y="11" width="2" height="1"/><rect x="5" y="11" width="7" height="1"/>
    <rect x="3" y="12" width="9" height="1"/>
    <rect x="5" y="13" width="7" height="2"/>
  `,
  twitter: `
    <rect x="9" y="2" width="3" height="1"/>
    <rect x="2" y="3" width="2" height="1"/><rect x="8" y="3" width="7" height="1"/>
    <rect x="2" y="4" width="3" height="1"/><rect x="8" y="4" width="6" height="1"/>
    <rect x="2" y="5" width="5" height="1"/><rect x="8" y="5" width="7" height="1"/>
    <rect x="3" y="6" width="11" height="1"/>
    <rect x="2" y="7" width="12" height="1"/>
    <rect x="3" y="8" width="11" height="1"/>
    <rect x="4" y="9" width="9" height="1"/>
    <rect x="3" y="10" width="10" height="1"/>
    <rect x="1" y="11" width="11" height="1"/>
    <rect x="2" y="12" width="9" height="1"/>
    <rect x="4" y="13" width="6" height="1"/>
  `,
  x: `
    <rect x="2" y="2" width="3" height="2"/><rect x="11" y="2" width="3" height="2"/>
    <rect x="4" y="4" width="3" height="2"/><rect x="9" y="4" width="3" height="2"/>
    <rect x="6" y="6" width="4" height="4"/>
    <rect x="4" y="10" width="3" height="2"/><rect x="9" y="10" width="3" height="2"/>
    <rect x="2" y="12" width="3" height="2"/><rect x="11" y="12" width="3" height="2"/>
  `,
  globe: `
    <rect x="5" y="2" width="6" height="1"/><rect x="5" y="13" width="6" height="1"/>
    <rect x="3" y="3" width="2" height="1"/><rect x="11" y="3" width="2" height="1"/>
    <rect x="3" y="12" width="2" height="1"/><rect x="11" y="12" width="2" height="1"/>
    <rect x="2" y="4" width="1" height="8"/><rect x="13" y="4" width="1" height="8"/>
    <rect x="3" y="7" width="10" height="2"/>
    <rect x="7" y="3" width="2" height="10"/>
    <rect x="5" y="4" width="1" height="8"/><rect x="10" y="4" width="1" height="8"/>
  `,
  mail: `
    <rect x="2" y="3" width="12" height="1"/><rect x="2" y="12" width="12" height="1"/>
    <rect x="1" y="4" width="1" height="8"/><rect x="14" y="4" width="1" height="8"/>
    <rect x="2" y="5" width="2" height="1"/><rect x="12" y="5" width="2" height="1"/>
    <rect x="4" y="6" width="2" height="1"/><rect x="10" y="6" width="2" height="1"/>
    <rect x="6" y="7" width="4" height="2"/>
  `,
  discord: `
    <rect x="4" y="3" width="8" height="1"/>
    <rect x="2" y="4" width="12" height="7"/>
    <rect x="3" y="11" width="3" height="2"/><rect x="10" y="11" width="3" height="2"/>
    <rect x="5" y="6" width="2" height="2" fill="var(--ui-bg-solid)"/>
    <rect x="9" y="6" width="2" height="2" fill="var(--ui-bg-solid)"/>
  `,
  bluesky: `
    <rect x="2" y="3" width="3" height="2"/><rect x="11" y="3" width="3" height="2"/>
    <rect x="3" y="5" width="4" height="3"/><rect x="9" y="5" width="4" height="3"/>
    <rect x="5" y="7" width="6" height="3"/>
    <rect x="4" y="10" width="3" height="2"/><rect x="9" y="10" width="3" height="2"/>
    <rect x="7" y="11" width="2" height="2"/>
  `,
  blog: `
    <rect x="3" y="2" width="9" height="1"/><rect x="3" y="13" width="10" height="1"/>
    <rect x="2" y="3" width="1" height="10"/><rect x="13" y="4" width="1" height="9"/>
    <rect x="12" y="3" width="1" height="1"/>
    <rect x="5" y="5" width="6" height="1"/><rect x="5" y="8" width="6" height="1"/>
    <rect x="5" y="11" width="4" height="1"/>
  `,
  rss: `
    <rect x="3" y="10" width="3" height="3"/>
    <rect x="3" y="6" width="5" height="2"/><rect x="7" y="8" width="2" height="5"/>
    <rect x="3" y="2" width="8" height="2"/><rect x="10" y="4" width="2" height="3"/>
    <rect x="11" y="7" width="2" height="6"/>
  `,
  /* ---- Time-of-day system tray pixel icons ---- */
  dawn: `
    <rect x="7" y="1" width="2" height="1"/>
    <rect x="6" y="2" width="4" height="1"/>
    <rect x="7" y="3" width="2" height="2"/>
    <rect x="6" y="7" width="4" height="1"/>
    <rect x="5" y="8" width="6" height="2"/>
    <rect x="2" y="6" width="2" height="2"/><rect x="12" y="6" width="2" height="2"/>
    <rect x="1" y="11" width="14" height="2"/>
  `,
  day: `
    <rect x="7" y="1" width="2" height="3"/><rect x="7" y="12" width="2" height="3"/>
    <rect x="1" y="7" width="3" height="2"/><rect x="12" y="7" width="3" height="2"/>
    <rect x="3" y="3" width="2" height="2"/><rect x="11" y="3" width="2" height="2"/>
    <rect x="3" y="11" width="2" height="2"/><rect x="11" y="11" width="2" height="2"/>
    <rect x="6" y="5" width="4" height="6"/>
    <rect x="5" y="6" width="6" height="4"/>
  `,
  dusk: `
    <rect x="6" y="5" width="4" height="1"/>
    <rect x="5" y="6" width="6" height="2"/>
    <rect x="2" y="7" width="2" height="1"/><rect x="12" y="7" width="2" height="1"/>
    <rect x="1" y="9" width="14" height="2"/>
    <rect x="3" y="12" width="10" height="1"/>
    <rect x="5" y="14" width="6" height="1"/>
  `,
  night: `
    <rect x="6" y="2" width="4" height="1"/>
    <rect x="4" y="3" width="4" height="1"/>
    <rect x="3" y="4" width="4" height="2"/>
    <rect x="2" y="6" width="4" height="4"/>
    <rect x="3" y="10" width="5" height="1"/>
    <rect x="4" y="11" width="6" height="1"/>
    <rect x="5" y="12" width="6" height="1"/>
    <rect x="7" y="13" width="3" height="1"/>
    <rect x="11" y="3" width="2" height="2"/>
  `,
  clock: `
    <rect x="5" y="2" width="6" height="1"/><rect x="5" y="13" width="6" height="1"/>
    <rect x="3" y="3" width="2" height="1"/><rect x="11" y="3" width="2" height="1"/>
    <rect x="3" y="12" width="2" height="1"/><rect x="11" y="12" width="2" height="1"/>
    <rect x="2" y="4" width="1" height="8"/><rect x="13" y="4" width="1" height="8"/>
    <rect x="7" y="4" width="2" height="5"/>
    <rect x="7" y="7" width="4" height="2"/>
  `,
});

/** Render a 16x16 crispEdges SVG icon by key (falls back to `globe`). @param {string} key @param {string} [cls] */
export function iconSvg(key, cls = 'term-icon') {
  const body = PIXEL_ICONS[key] ?? PIXEL_ICONS.globe;
  return `<svg class="${cls}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
}
