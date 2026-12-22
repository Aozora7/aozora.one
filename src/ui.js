// @ts-check
/**
 * Pixel-art terminal profile window + minimal desktop top bar (minimize / restore).
 *
 * All visible strings, links, and toggles come from `../config.js`.
 */
import { CONFIG } from '../config.js';

/** 16x16 pixel-grid SVG icons (integer rects only, crispEdges). @type {Record<string, string>} */
const PIXEL_ICONS = {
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

/**
 * Copy text to clipboard with an execCommand fallback for non-HTTPS LAN previews.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy selection copy below.
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Format HH:MM for the minimal desktop top bar clock. */
function formatClock() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Mount the pixel-art OS login / session loading screen over the viewport while cityscape
 * layers download and decode. Dismisses smoothly once the live canvas has rendered frame 0.
 * @param {{ config?: typeof CONFIG, skip?: boolean }} [opts]
 */
export function mountLoginScreen(opts = {}) {
  const cfg = opts.config ?? CONFIG;
  const { site, profile, labels, behavior } = cfg;
  const host = typeof document !== 'undefined' ? document.getElementById('login-screen') : null;

  if (!host || opts.skip || !behavior.loginScreen) {
    if (host) {
      host.classList.add('is-gone');
      host.innerHTML = '';
    }
    return {
      setProgress: () => {},
      finish: async () => {},
    };
  }

  if (site.pageTitle) document.title = site.pageTitle;
  const descMeta = document.querySelector('meta[name="description"]');
  if (descMeta && site.description) descMeta.setAttribute('content', site.description);

  const user = esc(profile.name || 'user');
  const hostName = esc(profile.host || 'localhost');
  const segCount = 12;
  const segsHtml = Array.from({ length: segCount }, (_, i) => `<span class="login-seg" data-seg="${i}"></span>`).join('');

  host.setAttribute('aria-label', labels.loginAriaLabel || 'Loading desktop session');
  host.innerHTML = `
    <div class="login-card">
      <div class="login-chrome">
        <span class="login-chrome-left">
          <span class="login-glyph" aria-hidden="true">&gt;_</span>
          <span class="login-host">${hostName}</span>
        </span>
        <span class="login-tag">${esc(labels.loginTag || 'tty1')}</span>
      </div>
      <div class="login-body">
        <div class="login-user-row">
          <div class="login-avatar" aria-hidden="true">
            <svg class="login-avatar-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
              <rect x="6" y="2" width="4" height="4"/>
              <rect x="5" y="3" width="6" height="2"/>
              <rect x="4" y="8" width="8" height="2"/>
              <rect x="3" y="10" width="10" height="4"/>
            </svg>
          </div>
          <div class="login-ident">
            <div class="login-name">${user}</div>
            <div class="login-status" id="login-status">${esc(labels.loginStatusStarting || 'starting session...')}</div>
          </div>
        </div>
        <div class="login-progress-wrap" aria-hidden="true">
          <div class="login-bar" id="login-bar">${segsHtml}</div>
          <span class="login-pct" id="login-pct">0%</span>
        </div>
      </div>
    </div>
  `;

  const statusEl = /** @type {HTMLElement} */ (document.getElementById('login-status'));
  const pctEl = /** @type {HTMLElement} */ (document.getElementById('login-pct'));
  const segEls = Array.from(host.querySelectorAll('.login-seg'));
  const mountedAt = performance.now();

  /** @param {number} frac 0..1 @param {string} [statusText] */
  function setProgress(frac, statusText) {
    const clamped = Math.max(0, Math.min(1, frac));
    const filled = Math.round(clamped * segCount);
    for (let i = 0; i < segEls.length; i++) {
      segEls[i].classList.toggle('is-filled', i < filled);
    }
    pctEl.textContent = `${Math.round(clamped * 100)}%`;
    if (statusText) statusEl.textContent = statusText;
  }

  /**
   * Mark session ready, keep a brief crisp beat so cached loads don't look like a 1-frame flash,
   * then fade out in retro pixel steps to reveal the live cityscape.
   */
  async function finish() {
    setProgress(1, labels.loginStatusReady || 'session ready');
    host.classList.add('is-ready');

    // Keep total visible time at least ~240 ms so fast cached loads feel intentional, not flickery
    const elapsed = performance.now() - mountedAt;
    const holdMs = Math.max(110, 260 - elapsed);
    await new Promise((r) => window.setTimeout(r, holdMs));

    host.classList.add('is-leaving');
    await new Promise((r) => window.setTimeout(r, 180));
    host.classList.add('is-gone');
    host.innerHTML = '';
  }

  return { setProgress, finish };
}

/**
 * Mount the desktop top bar + pixel-art terminal profile window.
 * @param {{ config?: typeof CONFIG, instant?: boolean }} [opts]
 */
export function mountProfileUi(opts = {}) {
  const cfg = opts.config ?? CONFIG;
  const { site, profile, links, labels, behavior } = cfg;
  const instant = Boolean(opts.instant || !behavior.bootAnimation);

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

  if (site.pageTitle) document.title = site.pageTitle;
  const descMeta = document.querySelector('meta[name="description"]');
  if (descMeta && site.description) descMeta.setAttribute('content', site.description);

  const user = esc(profile.name || 'user');
  const hostName = esc(profile.host || 'localhost');
  const cmdText = profile.command || 'whoami --links';

  const promptPrefix = `<span class="ansi-green">${user}</span><span class="ansi-dim">@</span><span class="ansi-cyan">${hostName}</span><span class="ansi-dim">:</span><span class="ansi-blue">~</span><span class="ansi-dim">$</span>`;

  const linksHtml = links.map((link, idx) => {
    const colorCls = LINK_ACCENTS[idx % LINK_ACCENTS.length];
    const copyValue = typeof link.copy === 'string'
      ? link.copy
      : (link.copy === true ? (link.meta || '') : '');
    const hasCopy = copyValue.length > 0;
    const metaText = link.meta || (hasCopy ? copyValue : link.href) || '';
    const innerHtml = `
        <span class="term-link-idx ansi-dim">[${idx + 1}]</span>
        <span class="term-link-icon ${colorCls}">${iconSvg(link.icon)}</span>
        <span class="term-link-label ${colorCls}">${esc(link.label)}</span>
        <span class="term-link-arrow ansi-dim">${hasCopy ? '::' : '-&gt;'}</span>
        <span class="term-link-meta">${esc(metaText)}</span>${hasCopy ? `
        <span class="term-link-badge" aria-live="polite">${esc(labels.copyBadge || '[copy]')}</span>` : ''}
    `;

    if (hasCopy) {
      const copyTitle = `${labels.copyTitlePrefix || 'Copy'} ${metaText}`;
      return `
      <button type="button" class="term-link term-link-copy term-stream" data-step="${idx + 4}" data-link-id="${esc(link.id)}" data-copy-text="${esc(copyValue)}" title="${esc(copyTitle)}" aria-label="${esc(copyTitle)}">${innerHtml}
      </button>
    `;
    }

    const href = link.href || '#';
    const isExternal = /^https?:\/\//i.test(href);
    const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `
      <a class="term-link term-stream" data-step="${idx + 4}" href="${esc(href)}"${attrs} data-link-id="${esc(link.id)}">${innerHtml}
      </a>
    `;
  }).join('');

  const finalStep = links.length + 4;

  host.innerHTML = `
    <header class="desk-bar" aria-label="${esc(labels.desktopBarAriaLabel)}">
      <button type="button" class="desk-task is-open" id="desk-restore-btn" aria-pressed="true" aria-label="${esc(labels.toggleAriaLabel)}" title="${esc(labels.toggleTitle)}">
        <span class="desk-led" aria-hidden="true"></span>
        <span class="desk-glyph" aria-hidden="true">&gt;_</span>
        <span class="desk-label">${user}</span>
        <span class="desk-hint" id="desk-hint"></span>
      </button>
      ${behavior.showClock ? `<div class="desk-right"><span class="desk-clock" id="desk-clock" aria-label="${esc(labels.clockAriaLabel)}">${formatClock()}</span></div>` : ''}
    </header>

    <div class="term-stage" id="term-stage">
      <main class="term-win" id="term-win" aria-label="${esc(labels.terminalAriaLabel)}">
        <div class="term-chrome">
          <span class="term-chrome-glyph" aria-hidden="true">&gt;_</span>
          <div class="term-chrome-actions">
            <button type="button" class="term-ctrl-btn" id="term-min-btn" aria-label="${esc(labels.minimizeAriaLabel)}" title="${esc(labels.minimizeTitle)}">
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
            <div class="term-kv">
              <div class="term-kv-row"><span class="term-k ansi-cyan">${esc(labels.userKey)}</span><span class="ansi-dim">:</span> <span class="term-v term-v-name">${user}</span></div>
              ${profile.handle ? `<div class="term-kv-row"><span class="term-k ansi-blue">${esc(labels.handleKey)}</span><span class="ansi-dim">:</span> <span class="term-v ansi-sky">${esc(profile.handle)}</span></div>` : ''}
              ${profile.bio ? `<div class="term-kv-row"><span class="term-k ansi-yellow">${esc(labels.bioKey)}</span><span class="ansi-dim">:</span> <span class="term-v">${esc(profile.bio)}</span></div>` : ''}
              <div class="term-swatches" aria-hidden="true">
                <span class="sw sw-1"></span><span class="sw sw-2"></span><span class="sw sw-3"></span><span class="sw sw-4"></span><span class="sw sw-5"></span><span class="sw sw-6"></span>
              </div>
            </div>
          </div>

          <div class="term-rule term-stream" data-step="2" aria-hidden="true"></div>

          <div class="term-section-hdr term-stream" data-step="3">
            <span class="ansi-dim">#</span> <span class="ansi-green">${esc(labels.linksHeading)}</span>
          </div>

          <nav class="term-links" aria-label="${esc(labels.linksAriaLabel)}">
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
  const clockEl = document.getElementById('desk-clock');
  const streamEls = Array.from(host.querySelectorAll('.term-stream'));

  let minimized = false;
  let bootDone = false;
  /** @type {number[]} */
  const timers = [];
  /** @type {Map<HTMLElement, number>} */
  const copyResetTimers = new Map();

  for (const btn of host.querySelectorAll('.term-link-copy')) {
    const copyBtn = /** @type {HTMLButtonElement} */ (btn);
    copyBtn.addEventListener('click', async () => {
      const value = copyBtn.dataset.copyText || '';
      if (!value) return;
      const badge = copyBtn.querySelector('.term-link-badge');
      const ok = await copyToClipboard(value);
      const prevTimer = copyResetTimers.get(copyBtn);
      if (prevTimer) window.clearTimeout(prevTimer);

      copyBtn.classList.toggle('is-copied', ok);
      copyBtn.classList.toggle('is-copy-failed', !ok);
      if (badge) {
        badge.textContent = ok
          ? (labels.copiedBadge || '[copied!]')
          : (labels.copyFailedBadge || '[failed]');
      }

      const resetId = window.setTimeout(() => {
        copyBtn.classList.remove('is-copied', 'is-copy-failed');
        if (badge) badge.textContent = labels.copyBadge || '[copy]';
        copyResetTimers.delete(copyBtn);
      }, 1600);
      copyResetTimers.set(copyBtn, resetId);
    });
  }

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
    deskHint.textContent = minimized ? labels.restoreHint : '';
    if (!minimized) finishBootNow();
  }

  minBtn.addEventListener('click', () => setMinimized(true));
  deskBtn.addEventListener('click', () => setMinimized(!minimized));
  bodyEl.addEventListener('click', () => {
    if (!bootDone) finishBootNow();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !minimized) setMinimized(true);
  });

  const clockInterval = clockEl
    ? window.setInterval(() => { clockEl.textContent = formatClock(); }, 15000)
    : 0;

  if (behavior.startMinimized) {
    finishBootNow();
    setMinimized(true);
  } else if (instant) {
    finishBootNow();
  } else {
    let delay = 55;
    for (let i = 1; i <= cmdText.length; i++) {
      const slice = cmdText.slice(0, i);
      timers.push(window.setTimeout(() => {
        if (!bootDone) cmdEl.textContent = slice;
      }, delay));
      delay += 15;
    }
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
      for (const id of copyResetTimers.values()) window.clearTimeout(id);
      copyResetTimers.clear();
      if (clockInterval) window.clearInterval(clockInterval);
    },
  };
}
