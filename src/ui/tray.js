// @ts-check
/**
 * Desktop system tray time-of-day switcher markup, state sync, and keyboard navigation helpers.
 */
import { MOOD_IDS, formatScheduleHour } from '../time.js';
import { escHtml as esc } from '../commands.js';
import { iconSvg } from './icons.js';

/**
 * Bind circular Arrow / Home / End keyboard navigation on a menu or toolbar container.
 * @param {HTMLElement} container
 * @param {() => HTMLButtonElement[]} getItems
 * @param {{ horizontal?: boolean, onEscape?: (e: KeyboardEvent) => void }} [opts]
 */
export function bindRovingFocus(container, getItems, opts = {}) {
  const allowHoriz = Boolean(opts.horizontal);
  const onKeyDown = (/** @type {KeyboardEvent} */ e) => {
    if (e.key === 'Escape' && opts.onEscape) {
      opts.onEscape(e);
      return;
    }
    const items = getItems();
    if (!items.length) return;
    const idx = items.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));

    if (e.key === 'ArrowDown' || (allowHoriz && e.key === 'ArrowRight')) {
      e.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp' || (allowHoriz && e.key === 'ArrowLeft')) {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };
  container.addEventListener('keydown', onKeyDown);
  return () => container.removeEventListener('keydown', onKeyDown);
}

/**
 * Render desktop system tray bar slot and time-of-day popover HTML.
 * @param {{
 *   showTimeSwitch: boolean,
 *   showClock: boolean,
 *   initTime: { moodId: string, autoMoodId: string },
 *   initSchedule: import('../time.js').MoodSchedule,
 *   moodLabels: Record<string, string>,
 *   labels: Record<string, any>,
 *   clockText: string,
 * }} opts
 */
export function renderTrayMarkup({
  showTimeSwitch, showClock, initTime, initSchedule, moodLabels, labels, clockText,
}) {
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
        ${showClock ? `<span class="desk-clock" id="desk-clock" aria-label="${esc(labels.clockAriaLabel)}">${clockText}</span>` : ''}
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

  return { trayAreaHtml, trayPopoverHtml };
}

/**
 * Bind interactive behavior and reactive state syncing for the time-of-day system tray popover.
 * @param {{
 *   host: HTMLElement,
 *   showTimeSwitch: boolean,
 *   timeCtrl: any,
 *   fallbackSchedule: Record<string, number | null>,
 *   moodLabels: Record<string, string>,
 *   labels: Record<string, any>,
 * }} opts
 */
export function initTimeTray({ host, showTimeSwitch, timeCtrl, fallbackSchedule, moodLabels, labels }) {
  const trayBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('desk-time-btn'));
  const trayIconEl = document.getElementById('desk-time-icon');
  const trayMenuEl = document.getElementById('tray-time-menu');
  const trayModeBadge = document.getElementById('tray-mode-badge');
  const trayAutoMeta = document.getElementById('tray-auto-meta');
  const trayOptBtns = /** @type {HTMLButtonElement[]} */ (Array.from(host.querySelectorAll('.tray-opt')));

  let trayOpen = false;
  let unsubscribeTime = () => {};
  let unbindKeys = () => {};

  function setOpen(next) {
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
    for (const btn of trayOptBtns) {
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
            : formatScheduleHour(activeSchedule[opt]);
        }
      }
    }
  }

  if (showTimeSwitch && trayBtn && trayMenuEl && timeCtrl) {
    syncTimeUi();
    unsubscribeTime = timeCtrl.subscribe(syncTimeUi);

    trayBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(!trayOpen);
      if (trayOpen) {
        const activeBtn = /** @type {HTMLElement | null} */ (trayMenuEl.querySelector('.tray-opt.is-active') || trayOptBtns[0]);
        activeBtn?.focus();
      }
    });

    for (const btn of trayOptBtns) {
      btn.addEventListener('click', () => {
        const opt = btn.dataset.timeOpt;
        if (!opt) return;
        timeCtrl.select(opt).catch(() => {});
        setOpen(false);
        trayBtn.focus();
      });
    }

    unbindKeys = bindRovingFocus(trayMenuEl, () => trayOptBtns, {
      onEscape: (e) => {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        trayBtn.focus();
      },
    });
  }

  const onDocPointerDown = (/** @type {PointerEvent} */ e) => {
    if (!trayOpen) return;
    const target = /** @type {Node | null} */ (e.target);
    if (target && (trayMenuEl?.contains(target) || trayBtn?.contains(target))) return;
    setOpen(false);
  };
  document.addEventListener('pointerdown', onDocPointerDown);

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => trayOpen,
    focusButton: () => trayBtn?.focus(),
    dispose: () => {
      unsubscribeTime();
      unbindKeys();
      document.removeEventListener('pointerdown', onDocPointerDown);
    },
  };
}
