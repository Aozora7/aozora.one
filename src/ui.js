// @ts-check
/**
 * Pixel-art terminal profile window + minimal desktop top bar (minimize / restore + system tray time switch).
 *
 * Supports extensible terminal commands (`whoami`, `ls -l`, `clear`) with mouse/touch
 * autocomplete controls after the idle prompt. All visible strings, links, projects,
 * schedule hints, and toggles come from `../config.js`.
 */
import { CONFIG } from '../config.js';
import { DEFAULT_SCHEDULE } from './time.js';
import { createCommandRegistry, escHtml as esc } from './commands.js';
import { iconSvg } from './ui/icons.js';
import { applyDocumentMetadata, mountLoginScreen } from './ui/login.js';
import { bindRovingFocus, renderTrayMarkup, initTimeTray } from './ui/tray.js';

export { mountLoginScreen };

const MAX_HISTORY_ENTRIES = 16;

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
 * Schedule character-by-character typing for a terminal command line and return the end delay (ms).
 * @param {HTMLElement} cmdSpan
 * @param {HTMLElement} cmdCursor
 * @param {string} cmdText
 * @param {number[]} timers
 */
function scheduleCommandTyping(cmdSpan, cmdCursor, cmdText, timers) {
  let delay = 55;
  for (let i = 1; i <= cmdText.length; i++) {
    const slice = cmdText.slice(0, i);
    timers.push(window.setTimeout(() => {
      cmdSpan.textContent = slice;
    }, delay));
    delay += 15;
  }
  delay += 45;
  timers.push(window.setTimeout(() => {
    cmdCursor.classList.add('is-hidden');
  }, delay));
  return delay;
}

/**
 * Mount the desktop top bar (with system tray time-of-day switcher & clock) + pixel-art terminal profile window.
 * @param {{
 *   config?: typeof CONFIG,
 *   instant?: boolean,
 *   hideHud?: boolean,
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

  let hideHud = opts.hideHud;
  if (hideHud === undefined) {
    const params = new URLSearchParams(location.search);
    hideHud = params.get('nohud') === '1' || params.get('nohud') === 'true';
  }
  document.body.classList.toggle('no-hud', hideHud);
  if (hideHud) {
    host.innerHTML = '';
    return null;
  }

  applyDocumentMetadata(site);

  const user = esc(profile.name || 'user');
  const hostName = esc(profile.host || 'localhost');
  const promptPrefix = `<span class="ansi-green">${user}</span><span class="ansi-dim">@</span><span class="ansi-cyan">${hostName}</span><span class="ansi-dim">:</span><span class="ansi-blue">~</span><span class="ansi-dim">$</span>`;

  const commands = createCommandRegistry({ config: cfg, iconSvg });
  const initTime = timeCtrl
    ? timeCtrl.getState()
    : { mode: 'auto', moodId: 'day', autoMoodId: 'day', loadingMoodId: null, schedule: fallbackSchedule };
  const initSchedule = initTime.schedule || fallbackSchedule;

  const { trayAreaHtml, trayPopoverHtml } = renderTrayMarkup({
    showTimeSwitch,
    showClock,
    initTime,
    initSchedule,
    moodLabels,
    labels,
    clockText: formatClock(),
  });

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

  const tray = initTimeTray({
    host,
    showTimeSwitch,
    timeCtrl,
    fallbackSchedule,
    moodLabels,
    labels,
  });

  let minimized = false;
  let selectedCmdId = 'ls-l';
  /** @type {(() => void) | null} */
  let finishActiveStream = null;
  /** @type {number[]} */
  const timers = [];
  /** @type {Map<HTMLElement, number>} */
  const copyResetTimers = new Map();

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

  function clearCopyTimers() {
    for (const id of copyResetTimers.values()) window.clearTimeout(id);
    copyResetTimers.clear();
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

  /** Pick the most natural next autocomplete suggestion after executing `lastId`. @param {string} lastId */
  function nextSuggestionAfter(lastId) {
    return lastId === 'whoami' ? 'ls-l' : 'whoami';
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
        clearCopyTimers();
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
      const cmdCursor = /** @type {HTMLElement} */ (entry.querySelector('.term-cursor'));
      scrollTerminalToBottom();

      finishActiveStream = completeClear;
      const delay = scheduleCommandTyping(cmdSpan, cmdCursor, def.cmd, timers);
      timers.push(window.setTimeout(completeClear, delay + 48));
      return true;
    }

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

    let delay = scheduleCommandTyping(cmdSpan, cmdCursor, def.cmd, timers);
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

  const unbindAcKeys = bindRovingFocus(acEl, () => acBtns.filter((b) => !b.disabled), { horizontal: true });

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

  const onWindowKeyDown = (/** @type {KeyboardEvent} */ e) => {
    if (e.key === 'Escape') {
      if (tray.isOpen()) {
        tray.close();
        tray.focusButton();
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
    openTimeMenu: tray.open,
    closeTimeMenu: tray.close,
    isTimeMenuOpen: tray.isOpen,
    runCommand: (/** @type {string} */ cmd, /** @type {{ instant?: boolean }} */ runOpts) => runCommand(cmd, runOpts),
    getCommands: () => commands.map((c) => ({ id: c.id, cmd: c.cmd })),
    clear: () => runCommand('clear', { instant: true }),
    finishBoot: finishBootNow,
    dispose: () => {
      tray.dispose();
      unbindAcKeys();
      window.removeEventListener('keydown', onWindowKeyDown);
      clearStreamTimers();
      clearCopyTimers();
      if (clockInterval) window.clearInterval(clockInterval);
    },
  };
}
