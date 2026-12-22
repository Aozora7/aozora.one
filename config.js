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
    handle: '@aozora',
    /** Optional short bio / tagline row (set to '' to hide). */
    bio: 'building things under open skies.',
    /** Command typed when the terminal opens. */
    command: 'whoami --links',
  },

  /**
   * Profile links rendered as interactive terminal rows.
   * Built-in 16x16 pixel icon keys:
   *   'github' | 'twitter' | 'x' | 'mail' | 'globe' | 'discord' | 'bluesky' | 'blog' | 'rss'
   */
  links: [
    {
      id: 'github',
      label: 'github',
      meta: 'github.com/aozora',
      href: 'https://github.com/aozora',
      icon: 'github',
    },
    {
      id: 'twitter',
      label: 'twitter',
      meta: '@aozora',
      href: 'https://x.com/aozora',
      icon: 'twitter',
    },
    {
      id: 'email',
      label: 'email',
      meta: 'hello@aozora.one',
      href: 'mailto:hello@aozora.one',
      icon: 'mail',
    },
  ],

  /** All UI labels, keys, tooltips, and accessibility strings. */
  labels: {
    userKey: 'user',
    handleKey: 'handle',
    bioKey: 'bio',
    linksHeading: 'links',
    restoreHint: '[restore]',
    minimizeTitle: 'Minimize',
    minimizeAriaLabel: 'Minimize terminal',
    toggleTitle: 'Minimize / Restore terminal',
    toggleAriaLabel: 'Toggle terminal window',
    desktopBarAriaLabel: 'Desktop bar',
    terminalAriaLabel: 'Profile terminal',
    linksAriaLabel: 'Profile links',
    clockAriaLabel: 'Local time',
  },

  /** Optional UI behavior toggles. */
  behavior: {
    /** Show the local HH:MM clock on the right side of the top desktop bar. */
    showClock: true,
    /** Stream the terminal boot command & output on load (clicking skips immediately). */
    bootAnimation: true,
    /** Start with the terminal minimized to the top bar. */
    startMinimized: false,
  },
};
