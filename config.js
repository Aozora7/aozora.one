// @ts-check
/**
 * Central configuration for the profile page.
 *
 * Edit this file to customize every visible string, link, and UI option —
 * no build step or code changes elsewhere are required.
 */
export const CONFIG = {
  /** Browser metadata and default scene mood pack under `assets/moods/<id>/`. */
  site: {
    pageTitle: 'aozora — profile',
    description: 'Personal profile page with an animated pixel-art cityscape.',
    defaultMood: 'day',
    canvasAriaLabel: 'Animated pixel-art cityscape',
  },

  /** Identity & terminal command displayed inside the profile terminal window. */
  profile: {
    /** Username shown in the prompt (`<name>@<host>:~$`), taskbar chip, and profile header. */
    name: 'aozora',
    /** Hostname shown in the terminal prompt. */
    host: 'aozora.one',
    /** Optional handle row (set to '' to hide). */
    handle: '',
    /** Optional short bio / tagline row (set to '' to hide). */
    bio: 'terminated employment with status 0',
    /** Command typed when the terminal opens. */
    command: 'whoami',
  },

  /**
   * Profile links rendered as interactive terminal rows.
   * Each entry takes either:
   *   - `href`: URL or mailto link to open
   *   - `copy`: text to copy to the clipboard on click (or `true` to copy `meta`)
   *
   * Built-in 16x16 pixel icon keys:
   *   'github' | 'twitter' | 'x' | 'mail' | 'globe' | 'discord' | 'bluesky' | 'blog' | 'rss'
   *
   * @type {Array<{ id: string, label: string, meta?: string, icon: string, href?: string, copy?: string | boolean }>}
   */
  links: [
    {
      id: 'github',
      label: 'github',
      meta: 'github.com/aozora7',
      href: 'https://github.com/Aozora7/',
      icon: 'github',
    },
    {
      id: 'twitter',
      label: 'twitter',
      meta: '@aozora_one',
      href: 'https://x.com/aozora_one',
      icon: 'twitter',
    },
    {
      id: 'discord',
      label: 'discord',
      meta: 'aozora.one',
      copy: 'aozora.one',
      icon: 'discord',
    },
    {
      id: 'email',
      label: 'email',
      meta: 'aozora@aozora.one',
      href: 'mailto:aozora@aozora.one',
      icon: 'mail',
    },
  ],

  /** All UI labels, keys, tooltips, and accessibility strings. */
  labels: {
    userKey: 'user',
    handleKey: 'handle',
    bioKey: 'bio',
    linksHeading: 'links',
    copyBadge: '[copy]',
    copiedBadge: '[copied!]',
    copyFailedBadge: '[failed]',
    copyTitlePrefix: 'Copy',
    restoreHint: '[restore]',
    minimizeTitle: 'Minimize',
    minimizeAriaLabel: 'Minimize terminal',
    toggleTitle: 'Minimize / Restore terminal',
    toggleAriaLabel: 'Toggle terminal window',
    desktopBarAriaLabel: 'Desktop bar',
    terminalAriaLabel: 'Profile terminal',
    linksAriaLabel: 'Profile links',
    clockAriaLabel: 'Local time',
    loginAriaLabel: 'Loading desktop session',
    loginTag: 'tty1',
    loginStatusStarting: 'starting session...',
    loginStatusLoading: 'loading desktop',
    loginStatusReady: 'session ready',
  },

  /** Optional UI behavior toggles. */
  behavior: {
    /** Show the local HH:MM clock on the right side of the top desktop bar. */
    showClock: true,
    /** Show the OS login loading screen while cityscape assets load. */
    loginScreen: true,
    /** Stream the terminal boot command & output on load (clicking skips immediately). */
    bootAnimation: true,
    /** Start with the terminal minimized to the top bar. */
    startMinimized: false,
  },
};
