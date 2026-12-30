// @ts-check
/**
 * Pixel-art OS login loading screen and document metadata helper.
 */
import { CONFIG } from '../../config.js';
import { escHtml as esc } from '../commands.js';

/**
 * Sync `<title>` and `<meta name="description">` from `CONFIG.site`.
 * @param {typeof CONFIG.site | undefined} site
 */
export function applyDocumentMetadata(site) {
  if (typeof document === 'undefined' || !site) return;
  if (site.pageTitle) document.title = site.pageTitle;
  const descMeta = document.querySelector('meta[name="description"]');
  if (descMeta && site.description) descMeta.setAttribute('content', site.description);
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

  applyDocumentMetadata(site);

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
