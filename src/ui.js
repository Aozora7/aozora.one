// @ts-check
/**
 * Crisp pixel-art Carrd-style profile card UI synced to src/profile.config.js and src/moods.js.
 *
 * Uses real semantic HTML `<a href>` links for accessibility, native right-click/middle-click,
 * mobile tapping, and keyboard navigation, paired with 16x16 integer-grid pixel SVG icons
 * (`shape-rendering="crispEdges"`) and stepped pixel borders locked to the canvas pixel scale.
 */
import { PROFILE } from './profile.config.js';

/**
 * Hand-crafted 16x16 pixel-grid SVG icons (integer rects only, crispEdges).
 * @type {Record<string, string>}
 */
const PIXEL_ICONS = {
  github: `
    <rect x="5" y="2" width="6" height="1"/>
    <rect x="3" y="3" width="2" height="1"/><rect x="11" y="3" width="2" height="1"/>
    <rect x="2" y="4" width="2" height="3"/><rect x="12" y="4" width="2" height="3"/>
    <rect x="4" y="4" width="8" height="6"/>
    <rect x="2" y="7" width="2" height="3"/><rect x="12" y="7" width="2" height="3"/>
    <rect x="3" y="10" width="3" height="2"/><rect x="10" y="10" width="3" height="2"/>
    <rect x="1" y="10" width="2" height="1"/><rect x="2" y="11" width="2" height="1"/>
    <rect x="4" y="12" width="2" height="2"/><rect x="10" y="12" width="2" height="2"/>
    <rect x="6" y="11" width="4" height="3"/>
    <rect x="5" y="6" width="2" height="2" fill="var(--ui-bg-solid)"/>
    <rect x="9" y="6" width="2" height="2" fill="var(--ui-bg-solid)"/>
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
};

/** 12x12 pixel-art "aozora" sky & cloud crest emblem used as default avatar. */
const DEFAULT_EMBLEM_SVG = `
  <svg class="px-emblem" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="0" y="0" width="12" height="5" fill="#1e5eb8"/>
    <rect x="0" y="5" width="12" height="4" fill="#4ea0e6"/>
    <rect x="0" y="9" width="12" height="3" fill="#9cd2f6"/>
    <rect x="8" y="2" width="2" height="2" fill="#fff6d4"/>
    <rect x="2" y="6" width="5" height="2" fill="#f4f8fc"/>
    <rect x="3" y="5" width="3" height="1" fill="#ffffff"/>
    <rect x="1" y="8" width="7" height="1" fill="#bad6ee"/>
    <rect x="6" y="7" width="4" height="2" fill="#e8f3fc"/>
    <rect x="7" y="6" width="2" height="1" fill="#ffffff"/>
    <rect x="0" y="10" width="3" height="2" fill="#2c4464"/>
    <rect x="4" y="9" width="2" height="3" fill="#3a567a"/>
    <rect x="8" y="10" width="4" height="2" fill="#243854"/>
  </svg>
`;

const CHEVRON_SVG = `
  <svg class="px-chevron" viewBox="0 0 6 8" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="1" y="1" width="1" height="1"/>
    <rect x="2" y="2" width="1" height="1"/>
    <rect x="3" y="3" width="2" height="2"/>
    <rect x="2" y="5" width="1" height="1"/>
    <rect x="1" y="6" width="1" height="1"/>
  </svg>
`;

/**
 * Render an icon SVG string for a link item.
 * @param {string} key
 */
function iconSvg(key) {
  const body = PIXEL_ICONS[key] ?? PIXEL_ICONS.globe;
  return `<svg class="px-icon" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
}

/**
 * Escape text safely for HTML insertion.
 * @param {string} s
 */
function esc(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Mount the Carrd-style pixel-art profile overlay into `#profile-overlay`.
 * @param {typeof PROFILE} [profile]
 */
export function mountProfileUi(profile = PROFILE) {
  if (typeof document === 'undefined') return;
  const host = document.getElementById('profile-overlay');
  if (!host) return;

  const params = new URLSearchParams(location.search);
  const hideHud = params.get('nohud') === '1' || params.get('nohud') === 'true';
  document.body.classList.toggle('no-hud', hideHud);
  if (hideHud) {
    host.innerHTML = '';
    return;
  }

  document.title = profile.name ? `${profile.name} — profile` : 'profile';

  const linksHtml = profile.links.map((link) => {
    const isExternal = /^https?:\/\//i.test(link.href);
    const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `
      <a class="px-btn" href="${esc(link.href)}"${attrs} data-link-id="${esc(link.id)}">
        <span class="px-btn-icon">${iconSvg(link.icon)}</span>
        <span class="px-btn-text">
          <span class="px-btn-label">${esc(link.label)}</span>
          ${link.meta ? `<span class="px-btn-meta">${esc(link.meta)}</span>` : ''}
        </span>
        <span class="px-btn-arrow">${CHEVRON_SVG}</span>
      </a>
    `;
  }).join('');

  host.innerHTML = `
    <main class="px-card" aria-label="Personal profile">
      <div class="px-card-chrome" aria-hidden="true">
        <span class="px-dot px-dot-a"></span>
        <span class="px-dot px-dot-b"></span>
        <span class="px-chrome-title">${esc(profile.status || 'PROFILE')}</span>
      </div>
      <div class="px-card-body">
        <header class="px-header">
          <div class="px-avatar-frame">${DEFAULT_EMBLEM_SVG}</div>
          <div class="px-identity">
            <h1 class="px-name">${esc(profile.name)}</h1>
            ${profile.handle ? `<p class="px-handle">${esc(profile.handle)}</p>` : ''}
          </div>
        </header>
        ${profile.bio ? `<p class="px-bio">${esc(profile.bio)}</p>` : ''}
        <div class="px-divider" aria-hidden="true"></div>
        <nav class="px-links" aria-label="Profile links">
          ${linksHtml}
        </nav>
        ${profile.footer ? `<footer class="px-footer">${esc(profile.footer)}</footer>` : ''}
      </div>
    </main>
  `;
}
