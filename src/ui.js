// @ts-check
/**
 * Pixel-art terminal profile window + minimal desktop top bar (minimize / restore).
 *
 * Features:
 *  - Fast, snappy terminal boot output (~0.5 s) that types the command and streams ANSI-colored lines
 *  - Semantic `<a href>` links with pixel icons, ANSI color coding, and keyboard focus states
 *  - Functional minimize button in the titleless window bar + desktop top-bar window chip to restore
 *  - Instant skip on click during boot; respects `?nohud=1` for clean scene captures
 */
import { PROFILE } from './profile.config.js';

/** 16x16 pixel-grid SVG icons (integer rects only, crispEdges). @type {Record<string, string>} */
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
    <rect x="5" y="6" width="2" height="2" fill="var(--term-bg-solid)"/>
    <rect x="9" y="6" width="2" height="2" fill="var(--term-bg-solid)"/>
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
    <rect x="5" y="6" width="2" height="2" fill="var(--term-bg-solid)"/>
    <rect x="9" y="6" width="2" height="2" fill="var(--term-bg-solid)"/>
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

/** 12x12 pixel-art sky & skyline emblem displayed beside the neofetch-style output. */
const EMBLEM_SVG = `
  <svg class="term-emblem" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">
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

const LINK_ACCENTS = ['ansi-cyan', 'ansi-green', 'ansi-yellow', 'ansi-magenta', 'ansi-blue'];

/** @param {string} key */
function iconSvg(key) {
  const body = PIXEL_ICONS[key] ?? PIXEL_ICONS.globe;
  return `<svg class="term-icon" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
}

/** @param {string} s */
function esc(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Format HH:MM for the minimal desktop top bar clock. */
function formatClock() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Mount the desktop top bar + pixel-art terminal profile window.
 * @param {{ profile?: typeof PROFILE, instant?: boolean }} [opts]
 */
export function mountProfileUi(opts = {}) {
  const profile = opts.profile ?? PROFILE;
  const instant = Boolean(opts.instant);

  if (typeof document === 'undefined') return null;
  const host = document.getElementById('profile-overlay');
  if (!host) return null;

  const params = new URLSearchParams(location.search);
  const hideHud = params.get('nohud') === '1' || params.get('nohud') === 'true';
  document.body.classList.toggle('no-hud', hideHud);
  if (hideHud) {
    host.innerHTML = '';
    return null;
  }

  document.title = profile.name ? `${profile.name} — terminal` : 'terminal';

  const user = esc(profile.name || 'user');
  const hostName = esc(profile.host || 'localhost');
  const cmdText = profile.command || 'whoami --links';

  const promptPrefix = `<span class="ansi-green">${user}</span><span class="ansi-dim">@</span><span class="ansi-cyan">${hostName}</span><span class="ansi-dim">:</span><span class="ansi-blue">~</span><span class="ansi-dim">$</span>`;

  const linksHtml = profile.links.map((link, idx) => {
    const isExternal = /^https?:\/\//i.test(link.href);
    const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    const colorCls = LINK_ACCENTS[idx % LINK_ACCENTS.length];
    return `
      <a class="term-link term-stream" data-step="${idx + 4}" href="${esc(link.href)}"${attrs} data-link-id="${esc(link.id)}">
        <span class="term-link-idx ansi-dim">[${idx + 1}]</span>
        <span class="term-link-icon ${colorCls}">${iconSvg(link.icon)}</span>
        <span class="term-link-label ${colorCls}">${esc(link.label)}</span>
        <span class="term-link-arrow ansi-dim">-&gt;</span>
        <span class="term-link-meta">${esc(link.meta || link.href)}</span>
      </a>
    `;
  }).join('');

  const finalStep = profile.links.length + 4;

  host.innerHTML = `
    <header class="desk-bar" aria-label="Desktop bar">
      <button type="button" class="desk-task is-open" id="desk-restore-btn" aria-pressed="true" aria-label="Toggle terminal window" title="Minimize / Restore terminal">
        <span class="desk-led" aria-hidden="true"></span>
        <span class="desk-glyph" aria-hidden="true">&gt;_</span>
        <span class="desk-label">${user}</span>
        <span class="desk-hint" id="desk-hint"></span>
      </button>
      <div class="desk-right">
        <span class="desk-clock" id="desk-clock" aria-label="Local time">${formatClock()}</span>
      </div>
    </header>

    <div class="term-stage" id="term-stage">
      <main class="term-win" id="term-win" aria-label="Profile terminal">
        <div class="term-chrome">
          <div class="term-chrome-dots" aria-hidden="true">
            <span class="term-dot term-dot-a"></span>
            <span class="term-dot term-dot-b"></span>
            <span class="term-dot term-dot-c"></span>
          </div>
          <div class="term-chrome-actions">
            <button type="button" class="term-ctrl-btn" id="term-min-btn" aria-label="Minimize terminal" title="Minimize">
              <span class="term-min-glyph" aria-hidden="true"></span>
            </button>
          </div>
        </div>

        <div class="term-body" id="term-body">
          <div class="term-cmd-line">
            ${promptPrefix}
            <span class="term-cmd-text" id="term-cmd-text"></span><span class="term-cursor" id="term-cmd-cursor" aria-hidden="true"></span>
          </div>

          <div class="term-fetch term-stream" data-step="1">
            <div class="term-emblem-box">${EMBLEM_SVG}</div>
            <div class="term-kv">
              <div class="term-kv-row"><span class="term-k ansi-cyan">user</span><span class="ansi-dim">:</span> <span class="term-v term-v-name">${user}</span></div>
              ${profile.handle ? `<div class="term-kv-row"><span class="term-k ansi-blue">handle</span><span class="ansi-dim">:</span> <span class="term-v ansi-sky">${esc(profile.handle)}</span></div>` : ''}
              ${profile.bio ? `<div class="term-kv-row"><span class="term-k ansi-yellow">bio</span><span class="ansi-dim">:</span> <span class="term-v">${esc(profile.bio)}</span></div>` : ''}
              <div class="term-swatches" aria-hidden="true">
                <span class="sw sw-1"></span><span class="sw sw-2"></span><span class="sw sw-3"></span><span class="sw sw-4"></span><span class="sw sw-5"></span><span class="sw sw-6"></span>
              </div>
            </div>
          </div>

          <div class="term-rule term-stream" data-step="2" aria-hidden="true"></div>

          <div class="term-section-hdr term-stream" data-step="3">
            <span class="ansi-dim">#</span> <span class="ansi-green">links</span>
          </div>

          <nav class="term-links" aria-label="Profile links">
            ${linksHtml}
          </nav>

          <div class="term-prompt-idle term-stream" data-step="${finalStep}">
            ${promptPrefix} <span class="term-cursor is-blinking" aria-hidden="true"></span>
          </div>
        </div>
      </main>
    </div>
  `;

  const winEl = /** @type {HTMLElement} */ (document.getElementById('term-win'));
  const bodyEl = /** @type {HTMLElement} */ (document.getElementById('term-body'));
  const cmdEl = /** @type {HTMLElement} */ (document.getElementById('term-cmd-text'));
  const cmdCursorEl = /** @type {HTMLElement} */ (document.getElementById('term-cmd-cursor'));
  const minBtn = /** @type {HTMLButtonElement} */ (document.getElementById('term-min-btn'));
  const deskBtn = /** @type {HTMLButtonElement} */ (document.getElementById('desk-restore-btn'));
  const deskHint = /** @type {HTMLElement} */ (document.getElementById('desk-hint'));
  const clockEl = /** @type {HTMLElement} */ (document.getElementById('desk-clock'));
  const streamEls = Array.from(host.querySelectorAll('.term-stream'));

  let minimized = false;
  let bootDone = false;
  /** @type {number[]} */
  const timers = [];

  function finishBootNow() {
    if (bootDone) return;
    bootDone = true;
    for (const id of timers) window.clearTimeout(id);
    timers.length = 0;
    cmdEl.textContent = cmdText;
    cmdCursorEl.classList.add('is-hidden');
    for (const el of streamEls) el.classList.add('is-shown');
  }

  function setMinimized(next) {
    minimized = Boolean(next);
    winEl.classList.toggle('is-minimized', minimized);
    deskBtn.classList.toggle('is-open', !minimized);
    deskBtn.classList.toggle('is-minimized', minimized);
    deskBtn.setAttribute('aria-pressed', String(!minimized));
    deskHint.textContent = minimized ? '[restore]' : '';
    if (!minimized) {
      finishBootNow();
    }
  }

  minBtn.addEventListener('click', () => setMinimized(true));
  deskBtn.addEventListener('click', () => setMinimized(!minimized));
  bodyEl.addEventListener('click', () => {
    if (!bootDone) finishBootNow();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !minimized) setMinimized(true);
  });

  // Update desktop top bar clock every 15 s
  const clockInterval = window.setInterval(() => {
    clockEl.textContent = formatClock();
  }, 15000);

  // Fast, snappy terminal boot output (~0.52 s total)
  if (instant) {
    finishBootNow();
  } else {
    let delay = 55;
    // Type the command quickly in small bursts
    for (let i = 1; i <= cmdText.length; i++) {
      const slice = cmdText.slice(0, i);
      timers.push(window.setTimeout(() => {
        if (!bootDone) cmdEl.textContent = slice;
      }, delay));
      delay += 15;
    }
    // Brief enter beat, then stream each output section/link rapidly
    delay += 45;
    timers.push(window.setTimeout(() => {
      if (!bootDone) cmdCursorEl.classList.add('is-hidden');
    }, delay));

    const steps = [...new Set(streamEls.map((el) => Number(el.getAttribute('data-step') || 0)))].sort((a, b) => a - b);
    for (const step of steps) {
      const group = streamEls.filter((el) => Number(el.getAttribute('data-step') || 0) === step);
      timers.push(window.setTimeout(() => {
        if (bootDone) return;
        for (const el of group) el.classList.add('is-shown');
        if (step === finalStep) bootDone = true;
      }, delay));
      delay += 48;
    }
  }

  return {
    minimize: () => setMinimized(true),
    restore: () => setMinimized(false),
    isMinimized: () => minimized,
    finishBoot: finishBootNow,
    dispose: () => {
      for (const id of timers) window.clearTimeout(id);
      window.clearInterval(clockInterval);
    },
  };
}
