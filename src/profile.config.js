// @ts-check
/**
 * Editable profile configuration for the terminal-style personal profile page.
 * Update your username, host, tagline, and links here — no build step required.
 */
export const PROFILE = {
  /** Username shown in the terminal prompt and profile header. */
  name: 'aozora',
  /** Hostname shown in the terminal prompt (e.g. aozora@aozora.one). */
  host: 'aozora.one',
  /** Handle line displayed in the profile output (set to '' to hide). */
  handle: '@aozora',
  /** Short one-line bio / tagline. */
  bio: 'building things under open skies.',
  /** Optional command shown in the prompt line. */
  command: 'whoami --links',
  /**
   * Profile links rendered as interactive terminal entries.
   * Built-in pixel icon keys: 'github', 'x', 'mail', 'globe', 'discord', 'bluesky', 'blog', 'rss'.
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
      id: 'x',
      label: 'twitter',
      meta: '@aozora',
      href: 'https://x.com/aozora',
      icon: 'x',
    },
    {
      id: 'blog',
      label: 'notes',
      meta: 'aozora.one',
      href: 'https://aozora.one',
      icon: 'globe',
    },
    {
      id: 'email',
      label: 'email',
      meta: 'hello@aozora.one',
      href: 'mailto:hello@aozora.one',
      icon: 'mail',
    },
  ],
};
