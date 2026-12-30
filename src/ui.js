// @ts-check
/**
 * Pixel-art terminal profile window + minimal desktop top bar (minimize / restore + system tray time switch).
 *
 * Supports extensible terminal commands (`whoami`, `ls -l`, `clear`) with mouse/touch
 * autocomplete controls below the idle prompt. All visible strings, links, projects,
 * schedule hints, and toggles come from `../config.js`.
 */
import { CONFIG } from '../config.js';
import { MOOD_IDS, DEFAULT_SCHEDULE, formatScheduleHour } from './time.js';
import { createCommandRegistry, escHtml as esc } from './commands.js';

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
};

const MAX_HISTORY_ENTRIES = 16;

/** @param {string} key @param {string} [cls] */
function iconSvg(key, cls = 'term-icon') {
  const body = PIXEL_ICONS[key] ?? PIXEL_ICONS.globe;
  return `<svg class="${cls}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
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

  async function finish() {
    setProgress(1, labels.loginStatusReady || 'session ready');
    host.classList.add('is-ready');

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
 * Mount the desktop top bar (with system tray time-of-day switcher & clock) + pixel-art terminal profile window.
 * @param {{
 *   config?: typeof CONFIG,
 *   instant?: boolean,
 *   timeController?: {
 *     getState: () => {
 *       mode: 'auto' | 'manual',
 *       moodId: string,
 *       autoMoodId: string,
 *       loadingMoodId: string | null,
 *       source?: 'solar' | 'schedule',
 *       schedule?: import('./time.js').MoodSchedule,
 *     },
 *     select: (target: any) => Promise<any>,
 *     subscribe: (fn: () => void) => () => void,
 *   } | null
 * }} [opts]
 */
export function mountProfileUi(opts = {}) {
  const cfg = opts.config ?? CONFIG;
  const { site, profile, labels, behavior } = cfg;
  const fallbackSchedule = { ...DEFAULT_SCHEDULE, ...(cfg.timeOfDay?.schedule || {}) };
  const moodLabels = labels.moodLabels || { dawn: 'dawn', day: 'day', dusk: 'dusk', night: 'night' };
  const instantDefault = Boolean(opts.instant || !behavior.bootAnimation);
  const timeCtrl = opts.timeController ?? null;
  const showTimeSwitch = Boolean(behavior.showTimeSwitch !== false && timeCtrl);
  const showClock = Boolean(behavior.showClock);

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
  const promptPrefix = `<span class="ansi-green">${user}</span><span class="ansi-dim">@</span><span class="ansi-cyan">${hostName}</span><span class="ansi-dim">:</span><span class="ansi-blue">~</span><span class="ansi-dim">$</span>`;

  const commands = createCommandRegistry({ config: cfg, iconSvg });
  const initTime = timeCtrl
    ? timeCtrl.getState()
    : { mode: 'auto', moodId: 'day', autoMoodId: 'day', loadingMoodId: null, schedule: fallbackSchedule };
  const initSchedule = initTime.schedule || fallbackSchedule;

  const trayMoodOptionsHtml = MOOD_IDS.map((id) => {
    const lbl = moodLabels[id] || id;
    const hourStr = formatScheduleHour(initSchedule[id]);
    return `
      <button type="button" class="tray-opt" role="menuitemradio" data-time-opt="${id}" aria-checked="false">
        <span class="tray-opt-led" aria-hidden="true"></span>
        <span class="tray-opt-icon tray-mood-${id}" aria-hidden="true">${iconSvg(id, 'tray-icon')}</span>
        <span class="tray-opt-label">${esc(lbl)}</span>
        <span class="tray-opt-meta" data-opt-meta="${id}">${esc(hourStr)}</span>
      </button>
    `;
  }).join('');

  const trayAreaHtml = (showTimeSwitch || showClock) ? `
    <div class="desk-right">
      <div class="desk-tray" id="desk-tray">
        ${showTimeSwitch ? `
          <button
            type="button"
            class="desk-tray-btn"
            id="desk-time-btn"
            aria-haspopup="menu"
            aria-expanded="false"
            aria-controls="tray-time-menu"
            aria-label="${esc(labels.timeTrayAriaLabel || 'Time of day switcher')}"
            title="${esc(labels.timeTrayTitle || 'Switch time of day')}"
          >
            <span class="desk-tray-icon tray-mood-${esc(initTime.moodId)}" id="desk-time-icon" aria-hidden="true">${iconSvg(initTime.moodId, 'tray-icon')}</span>
            <span class="desk-tray-dot" id="desk-time-dot" aria-hidden="true"></span>
          </button>
        ` : ''}
        ${showTimeSwitch && showClock ? `<span class="desk-tray-sep" aria-hidden="true"></span>` : ''}
        ${showClock ? `<span class="desk-clock" id="desk-clock" aria-label="${esc(labels.clockAriaLabel)}">${formatClock()}</span>` : ''}
      </div>
    </div>
  ` : '';

  const trayPopoverHtml = showTimeSwitch ? `
    <div class="tray-popover" id="tray-time-menu" role="menu" aria-label="${esc(labels.timeMenuAriaLabel || 'Select time of day')}" hidden>
      <div class="tray-pop-chrome">
        <span class="tray-pop-title">${esc(labels.timeMenuTitle || 'time of day')}</span>
        <span class="tray-pop-mode" id="tray-mode-badge">${esc(labels.timeModeAutoTag || 'auto')}</span>
      </div>
      <div class="tray-pop-list">
        <button type="button" class="tray-opt" role="menuitemradio" data-time-opt="auto" aria-checked="true">
          <span class="tray-opt-led" aria-hidden="true"></span>
          <span class="tray-opt-icon ansi-cyan" aria-hidden="true">${iconSvg('clock', 'tray-icon')}</span>
          <span class="tray-opt-label">${esc(labels.timeAutoLabel || 'auto')}</span>
          <span class="tray-opt-meta" id="tray-auto-meta">${esc(moodLabels[initTime.autoMoodId] || initTime.autoMoodId)}</span>
        </button>
        <div class="tray-pop-rule" aria-hidden="true"></div>
        ${trayMoodOptionsHtml}
      </div>
    </div>
  ` : '';

  const autocompleteItemsHtml = commands.map((c) => `
    <button type="button" class="term-ac-item" data-cmd-id="${esc(c.id)}" data-cmd-text="${esc(c.cmd)}">${esc(c.cmd)}</button>
  `).join('');

  host.innerHTML = `
    <header class="desk-bar" aria-label="${esc(labels.desktopBarAriaLabel)}">
      <button type="button" class="desk-task is-open" id="desk-restore-btn" aria-pressed="true" aria-label="${esc(labels.toggleAriaLabel)}" title="${esc(labels.toggleTitle)}">
        <span class="desk-led" aria-hidden="true"></span>
        <span class="desk-glyph" aria-hidden="true">&gt;_</span>
        <span class="desk-label">${user}</span>
        <span class="desk-hint" id="desk-hint"></span>
      </button>
      ${trayAreaHtml}
    </header>
    ${trayPopoverHtml}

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
          <div class="term-history" id="term-history" aria-live="polite"></div>

          <div class="term-prompt-idle" id="term-input-area" hidden>
            <span class="term-prompt-prefix">${promptPrefix}</span>
            <span class="term-cursor is-blinking" aria-hidden="true"></span>
            <span class="term-ac" id="term-ac" role="group" aria-label="${esc(labels.commandsAriaLabel || 'Available terminal commands')}">
              ${autocompleteItemsHtml}
            </span>
          </div>
        </div>
      </main>
    </div>
  `;

  const winEl = /** @type {HTMLElement} */ (document.getElementById('term-win'));
  const bodyEl = /** @type {HTMLElement} */ (document.getElementById('term-body'));
  const historyEl = /** @type {HTMLElement} */ (document.getElementById('term-history'));
  const inputAreaEl = /** @type {HTMLElement} */ (document.getElementById('term-input-area'));
  const acEl = /** @type {HTMLElement} */ (document.getElementById('term-ac'));
  const acBtns = /** @type {HTMLButtonElement[]} */ (Array.from(acEl.querySelectorAll('.term-ac-item')));
  const minBtn = /** @type {HTMLButtonElement} */ (document.getElementById('term-min-btn'));
  const deskBtn = /** @type {HTMLButtonElement} */ (document.getElementById('desk-restore-btn'));
  const deskHint = /** @type {HTMLElement} */ (document.getElementById('desk-hint'));
  const clockEl = document.getElementById('desk-clock');

  // System tray time-of-day switcher elements
  const trayBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('desk-time-btn'));
  const trayIconEl = document.getElementById('desk-time-icon');
  const trayMenuEl = document.getElementById('tray-time-menu');
  const trayModeBadge = document.getElementById('tray-mode-badge');
  const trayAutoMeta = document.getElementById('tray-auto-meta');
  const trayOptBtns = Array.from(host.querySelectorAll('.tray-opt'));

  let minimized = false;
  let trayOpen = false;
  let selectedCmdId = 'ls-l';
  /** @type {(() => void) | null} */
  let finishActiveStream = null;
  /** @type {number[]} */
  const timers = [];
  /** @type {Map<HTMLElement, number>} */
  const copyResetTimers = new Map();
  let unsubscribeTime = () => {};

  function scrollTerminalToBottom() {
    bodyEl.scrollTop = bodyEl.scrollHeight;
  }

  /** @param {string} idOrCmd */
  function findCommand(idOrCmd) {
    const q = String(idOrCmd || '').trim().toLowerCase();
    return commands.find((c) => c.id.toLowerCase() === q || c.cmd.toLowerCase() === q) || null;
  }

  function clearStreamTimers() {
    for (const id of timers) window.clearTimeout(id);
    timers.length = 0;
  }

  function syncAutocomplete() {
    const hasHistory = historyEl.children.length > 0;
    const selectedCmd = findCommand(selectedCmdId);
    if (!selectedCmd || (selectedCmd.requiresHistory && !hasHistory)) {
      selectedCmdId = commands[0]?.id || 'whoami';
    }

    for (const btn of acBtns) {
      const cid = btn.dataset.cmdId || '';
      const def = findCommand(cid);
      const disabled = Boolean(def?.requiresHistory && !hasHistory);
      btn.disabled = disabled;
      btn.classList.toggle('is-selected', !disabled && cid === selectedCmdId);
    }
  }

  /**
   * Pick the most natural next autocomplete suggestion after executing `lastId`.
   * @param {string} lastId
   */
  function nextSuggestionAfter(lastId) {
    if (lastId === 'whoami') return 'ls-l';
    if (lastId === 'ls-l') return 'whoami';
    return 'whoami';
  }

  /**
   * Execute or rerun any registered terminal command, streaming its command line and output.
   * @param {string} idOrCmd
   * @param {{ instant?: boolean }} [runOpts]
   */
  function runCommand(idOrCmd, runOpts = {}) {
    const def = findCommand(idOrCmd);
    if (!def) return false;
    if (def.requiresHistory && historyEl.children.length === 0) return false;

    if (finishActiveStream) {
      finishActiveStream();
    }
    clearStreamTimers();

    const useInstant = Boolean(runOpts.instant ?? instantDefault);
    const result = def.run();

    if (result.kind === 'clear') {
      const completeClear = () => {
        clearStreamTimers();
        finishActiveStream = null;
        historyEl.innerHTML = '';
        selectedCmdId = nextSuggestionAfter('clear');
        inputAreaEl.hidden = false;
        syncAutocomplete();
        bodyEl.scrollTop = 0;
      };

      if (useInstant) {
        completeClear();
        return true;
      }

      inputAreaEl.hidden = true;
      const entry = document.createElement('section');
      entry.className = 'term-entry';
      entry.innerHTML = `<div class="term-cmd-line">${promptPrefix}<span class="term-cmd-text"></span><span class="term-cursor" aria-hidden="true"></span></div>`;
      historyEl.appendChild(entry);
      const cmdSpan = /** @type {HTMLElement} */ (entry.querySelector('.term-cmd-text'));
      scrollTerminalToBottom();

      finishActiveStream = completeClear;
      let delay = 55;
      for (let i = 1; i <= def.cmd.length; i++) {
        const slice = def.cmd.slice(0, i);
        timers.push(window.setTimeout(() => {
          cmdSpan.textContent = slice;
        }, delay));
        delay += 15;
      }
      delay += 45;
      const cmdCursor = /** @type {HTMLElement} */ (entry.querySelector('.term-cursor'));
      timers.push(window.setTimeout(() => {
        cmdCursor.classList.add('is-hidden');
      }, delay));
      timers.push(window.setTimeout(completeClear, delay + 48));
      return true;
    }

    // Cap scrollback entries so repeated reruns stay crisp and lightweight
    while (historyEl.children.length >= MAX_HISTORY_ENTRIES) {
      historyEl.firstElementChild?.remove();
    }

    const entry = document.createElement('section');
    entry.className = 'term-entry';
    entry.dataset.entryCmd = def.id;
    entry.innerHTML = `
      <div class="term-cmd-line">
        ${promptPrefix}
        <span class="term-cmd-text"></span><span class="term-cursor" aria-hidden="true"></span>
      </div>
      <div class="term-out">${result.html}</div>
    `;
    historyEl.appendChild(entry);

    const cmdSpan = /** @type {HTMLElement} */ (entry.querySelector('.term-cmd-text'));
    const cmdCursor = /** @type {HTMLElement} */ (entry.querySelector('.term-cursor'));
    const streamEls = Array.from(entry.querySelectorAll('.term-stream'));

    const completeOutput = () => {
      clearStreamTimers();
      finishActiveStream = null;
      cmdSpan.textContent = def.cmd;
      cmdCursor.classList.add('is-hidden');
      for (const el of streamEls) el.classList.add('is-shown');
      selectedCmdId = nextSuggestionAfter(def.id);
      inputAreaEl.hidden = false;
      syncAutocomplete();
      scrollTerminalToBottom();
    };

    if (useInstant) {
      completeOutput();
      return true;
    }

    inputAreaEl.hidden = true;
    finishActiveStream = completeOutput;
    scrollTerminalToBottom();

    let delay = 55;
    for (let i = 1; i <= def.cmd.length; i++) {
      const slice = def.cmd.slice(0, i);
      timers.push(window.setTimeout(() => {
        cmdSpan.textContent = slice;
      }, delay));
      delay += 15;
    }
    delay += 45;
    timers.push(window.setTimeout(() => {
      cmdCursor.classList.add('is-hidden');
    }, delay));

    const steps = [...new Set(streamEls.map((el) => Number(el.getAttribute('data-step') || 0)))].sort((a, b) => a - b);
    for (const step of steps) {
      const group = streamEls.filter((el) => Number(el.getAttribute('data-step') || 0) === step);
      timers.push(window.setTimeout(() => {
        for (const el of group) el.classList.add('is-shown');
        scrollTerminalToBottom();
      }, delay));
      delay += 48;
    }

    timers.push(window.setTimeout(completeOutput, delay));
    return true;
  }

  function finishBootNow() {
    if (finishActiveStream) finishActiveStream();
  }

  function setTrayOpen(next) {
    if (!trayBtn || !trayMenuEl) return;
    trayOpen = Boolean(next);
    trayMenuEl.hidden = !trayOpen;
    trayBtn.classList.toggle('is-open', trayOpen);
    trayBtn.setAttribute('aria-expanded', String(trayOpen));
  }

  function syncTimeUi() {
    if (!timeCtrl || !trayBtn || !trayIconEl) return;
    const st = timeCtrl.getState();
    const isLoading = Boolean(st.loadingMoodId);
    const displayMood = st.loadingMoodId || st.moodId;
    const activeLabel = moodLabels[st.moodId] || st.moodId;
    const autoLabel = moodLabels[st.autoMoodId] || st.autoMoodId;

    trayIconEl.className = `desk-tray-icon tray-mood-${displayMood}`;
    trayIconEl.innerHTML = iconSvg(displayMood, 'tray-icon');

    trayBtn.classList.toggle('is-manual', st.mode === 'manual');
    trayBtn.classList.toggle('is-loading', isLoading);
    trayBtn.setAttribute('aria-busy', String(isLoading));
    const modeNote = st.mode === 'auto'
      ? `${labels.timeModeAutoTag || 'auto'}: ${activeLabel}`
      : `${activeLabel} (${labels.timeModeManualTag || 'manual'})`;
    trayBtn.title = `${labels.timeTrayTitle || 'Switch time of day'} — ${modeNote}`;

    if (trayModeBadge) {
      trayModeBadge.textContent = isLoading
        ? (labels.timeLoadingTag || 'loading')
        : (st.mode === 'auto' ? (labels.timeModeAutoTag || 'auto') : (labels.timeModeManualTag || 'manual'));
      trayModeBadge.classList.toggle('is-loading', isLoading);
    }

    if (trayAutoMeta) {
      trayAutoMeta.textContent = isLoading && st.mode === 'auto' ? '...' : autoLabel;
    }

    const activeSchedule = st.schedule || fallbackSchedule;

    for (const el of trayOptBtns) {
      const btn = /** @type {HTMLButtonElement} */ (el);
      const opt = btn.dataset.timeOpt || '';
      const isChecked = (opt === 'auto' && st.mode === 'auto') || (st.mode === 'manual' && opt === st.moodId);
      const isOptLoading = Boolean(st.loadingMoodId && (opt === st.loadingMoodId || (opt === 'auto' && st.mode === 'auto')));
      btn.classList.toggle('is-active', isChecked);
      btn.classList.toggle('is-loading', isOptLoading);
      btn.setAttribute('aria-checked', String(isChecked));

      if (opt !== 'auto') {
        const metaEl = btn.querySelector(`[data-opt-meta="${opt}"]`);
        if (metaEl) {
          metaEl.textContent = isOptLoading
            ? '[...]'
            : formatScheduleHour(activeSchedule[/** @type {keyof typeof activeSchedule} */ (opt)]);
        }
      }
    }
  }

  if (showTimeSwitch && trayBtn && trayMenuEl && timeCtrl) {
    syncTimeUi();
    unsubscribeTime = timeCtrl.subscribe(syncTimeUi);

    trayBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setTrayOpen(!trayOpen);
      if (trayOpen) {
        const activeBtn = /** @type {HTMLElement | null} */ (trayMenuEl.querySelector('.tray-opt.is-active') || trayOptBtns[0]);
        activeBtn?.focus();
      }
    });

    for (const el of trayOptBtns) {
      const btn = /** @type {HTMLButtonElement} */ (el);
      btn.addEventListener('click', () => {
        const opt = btn.dataset.timeOpt;
        if (!opt) return;
        timeCtrl.select(opt).catch(() => {});
        setTrayOpen(false);
        trayBtn.focus();
      });
    }

    trayMenuEl.addEventListener('keydown', (e) => {
      const items = /** @type {HTMLButtonElement[]} */ (trayOptBtns);
      const idx = items.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(idx + 1) % items.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(idx - 1 + items.length) % items.length]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1]?.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setTrayOpen(false);
        trayBtn.focus();
      }
    });
  }

  const onDocPointerDown = (e) => {
    if (!trayOpen) return;
    const target = /** @type {Node | null} */ (e.target);
    if (target && (trayMenuEl?.contains(target) || trayBtn?.contains(target))) return;
    setTrayOpen(false);
  };
  document.addEventListener('pointerdown', onDocPointerDown);

  // Delegated click handler for copy-to-clipboard rows (works across all reruns of `whoami`)
  historyEl.addEventListener('click', async (e) => {
    const target = /** @type {HTMLElement | null} */ (e.target);
    const copyBtn = /** @type {HTMLButtonElement | null} */ (target?.closest('.term-link-copy'));
    if (!copyBtn) return;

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

  // Autocomplete hover/focus preview & mouse/touch command execution
  for (const btn of acBtns) {
    const preview = () => {
      if (btn.disabled) return;
      const cid = btn.dataset.cmdId;
      if (cid) {
        selectedCmdId = cid;
        syncAutocomplete();
      }
    };
    btn.addEventListener('pointerenter', preview);
    btn.addEventListener('focus', preview);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const cid = btn.dataset.cmdId;
      if (cid) runCommand(cid);
    });
  }

  acEl.addEventListener('keydown', (e) => {
    const enabled = acBtns.filter((b) => !b.disabled);
    if (!enabled.length) return;
    const idx = enabled.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      enabled[(idx + 1) % enabled.length]?.focus();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      enabled[(idx - 1 + enabled.length) % enabled.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      enabled[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      enabled[enabled.length - 1]?.focus();
    }
  });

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
    if (finishActiveStream) finishActiveStream();
  });

  const onWindowKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (trayOpen) {
        setTrayOpen(false);
        trayBtn?.focus();
      } else if (!minimized) {
        setMinimized(true);
      }
    }
  };
  window.addEventListener('keydown', onWindowKeyDown);

  const clockInterval = clockEl
    ? window.setInterval(() => { clockEl.textContent = formatClock(); }, 15000)
    : 0;

  if (behavior.startMinimized) {
    runCommand('whoami', { instant: true });
    setMinimized(true);
  } else {
    runCommand('whoami', { instant: instantDefault });
  }

  return {
    minimize: () => setMinimized(true),
    restore: () => setMinimized(false),
    isMinimized: () => minimized,
    openTimeMenu: () => setTrayOpen(true),
    closeTimeMenu: () => setTrayOpen(false),
    isTimeMenuOpen: () => trayOpen,
    runCommand: (/** @type {string} */ cmd, /** @type {{ instant?: boolean }} */ runOpts) => runCommand(cmd, runOpts),
    getCommands: () => commands.map((c) => ({ id: c.id, cmd: c.cmd })),
    clear: () => runCommand('clear', { instant: true }),
    finishBoot: finishBootNow,
    dispose: () => {
      unsubscribeTime();
      document.removeEventListener('pointerdown', onDocPointerDown);
      window.removeEventListener('keydown', onWindowKeyDown);
      clearStreamTimers();
      for (const id of copyResetTimers.values()) window.clearTimeout(id);
      copyResetTimers.clear();
      if (clockInterval) window.clearInterval(clockInterval);
    },
  };
}
