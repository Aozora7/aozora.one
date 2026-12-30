// @ts-check
/**
 * Extensible terminal command registry (`whoami`, `ls -l`, `clear`).
 *
 * Pure zero-dependency ES module shared with `src/ui.js`. Each command produces
 * structured streaming output blocks (using `.term-stream[data-step]` rows) or
 * terminal control actions so new commands can be added declaratively.
 */

/** @param {string} s */
export function escHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const LINK_ACCENTS = ['ansi-cyan', 'ansi-green', 'ansi-yellow', 'ansi-magenta', 'ansi-blue'];

/**
 * @typedef {{
 *   id: string,
 *   cmd: string,
 *   requiresHistory?: boolean,
 *   run: () => { kind: 'clear' } | { kind: 'output', html: string },
 * }} TerminalCommand
 */

/**
 * Build the list of available interactive terminal commands from `CONFIG`.
 * @param {{
 *   config: typeof import('../config.js').CONFIG,
 *   iconSvg: (key: string, cls?: string) => string,
 * }} opts
 * @returns {TerminalCommand[]}
 */
export function createCommandRegistry({ config, iconSvg }) {
  const { profile, links = [], projects = [], labels = {} } = config;
  const user = escHtml(profile.name || 'user');
  const whoamiCmd = (profile.command || 'whoami').trim() || 'whoami';

  /** Render the `whoami` neofetch header + interactive links block. */
  function renderWhoami() {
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
        <span class="term-link-label ${colorCls}">${escHtml(link.label)}</span>
        <span class="term-link-arrow ansi-dim">${hasCopy ? '::' : '-&gt;'}</span>
        <span class="term-link-meta">${escHtml(metaText)}</span>${hasCopy ? `
        <span class="term-link-badge" aria-live="polite">${escHtml(labels.copyBadge || '[copy]')}</span>` : ''}
      `;

      if (hasCopy) {
        const copyTitle = `${labels.copyTitlePrefix || 'Copy'} ${metaText}`;
        return `
          <button type="button" class="term-link term-link-copy term-stream" data-step="${idx + 4}" data-link-id="${escHtml(link.id)}" data-copy-text="${escHtml(copyValue)}" title="${escHtml(copyTitle)}" aria-label="${escHtml(copyTitle)}">${innerHtml}
          </button>
        `;
      }

      const href = link.href || '#';
      const isExternal = /^https?:\/\//i.test(href);
      const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `
        <a class="term-link term-stream" data-step="${idx + 4}" href="${escHtml(href)}"${attrs} data-link-id="${escHtml(link.id)}">${innerHtml}
        </a>
      `;
    }).join('');

    const html = `
      <div class="term-fetch term-stream" data-step="1">
        <div class="term-kv">
          <div class="term-kv-row"><span class="term-k ansi-cyan">${escHtml(labels.userKey || 'user')}</span><span class="ansi-dim">:</span> <span class="term-v term-v-name">${user}</span></div>
          ${profile.handle ? `<div class="term-kv-row"><span class="term-k ansi-blue">${escHtml(labels.handleKey || 'handle')}</span><span class="ansi-dim">:</span> <span class="term-v ansi-sky">${escHtml(profile.handle)}</span></div>` : ''}
          ${profile.bio ? `<div class="term-kv-row"><span class="term-k ansi-yellow">${escHtml(labels.bioKey || 'bio')}</span><span class="ansi-dim">:</span> <span class="term-v">${escHtml(profile.bio)}</span></div>` : ''}
          <div class="term-swatches" aria-hidden="true">
            <span class="sw sw-1"></span><span class="sw sw-2"></span><span class="sw sw-3"></span><span class="sw sw-4"></span><span class="sw sw-5"></span><span class="sw sw-6"></span>
          </div>
        </div>
      </div>

      <div class="term-rule term-stream" data-step="2" aria-hidden="true"></div>

      <div class="term-section-hdr term-stream" data-step="3">
        <span class="ansi-dim">#</span> <span class="ansi-green">${escHtml(labels.linksHeading || 'links')}</span>
      </div>

      <nav class="term-links" aria-label="${escHtml(labels.linksAriaLabel || 'Profile links')}">
        ${linksHtml}
      </nav>
    `;
    return { kind: /** @type {const} */ ('output'), html };
  }

  /** Render the `ls -l` Unix long listing with project names linked directly via `href`. */
  function renderLsProjects() {
    const list = Array.isArray(projects) ? projects : [];
    const totalHtml = `<div class="term-ls-total term-stream ansi-dim" data-step="1">total ${list.length}</div>`;

    if (list.length === 0) {
      const emptyHtml = `<div class="term-ls-empty term-stream ansi-dim" data-step="2">${escHtml(labels.projectsEmptyText || '(no projects)')}</div>`;
      return { kind: /** @type {const} */ ('output'), html: `<div class="term-ls">${totalHtml}${emptyHtml}</div>` };
    }

    const rowsHtml = list.map((item, idx) => {
      const raw = /** @type {any} */ (item);
      const name = String(raw?.name || `project-${idx + 1}`);
      const href = String(raw?.href || raw?.url || raw?.link || '#');
      const isExternal = /^https?:\/\//i.test(href);
      const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `
        <div class="term-ls-row term-stream" data-step="${idx + 2}">
          <span class="term-ls-perm" aria-hidden="true"><span class="ansi-blue">d</span><span class="ansi-dim">rwxr-xr-x</span></span>
          <span class="term-ls-owner ansi-dim" aria-hidden="true">${user}</span>
          <a class="term-ls-name ansi-cyan" href="${escHtml(href)}"${attrs}>${escHtml(name)}</a>
        </div>
      `;
    }).join('');

    const html = `
      <div class="term-ls">
        ${totalHtml}
        <nav class="term-ls-list" aria-label="${escHtml(labels.projectsAriaLabel || 'Projects list')}">
          ${rowsHtml}
        </nav>
      </div>
    `;
    return { kind: /** @type {const} */ ('output'), html };
  }

  return [
    {
      id: 'whoami',
      cmd: whoamiCmd,
      run: renderWhoami,
    },
    {
      id: 'ls-l',
      cmd: 'ls -l',
      run: renderLsProjects,
    },
    {
      id: 'clear',
      cmd: 'clear',
      requiresHistory: true,
      run: () => ({ kind: 'clear' }),
    },
  ];
}
