// @ts-check
/**
 * Editable profile configuration for the Carrd-style personal page.
 * Update your name, handle, short bio, and links here — no build step required.
 */
export const PROFILE = {
  /** Display name shown at the top of the profile card. */
  name: 'aozora',
  /** Optional handle or domain line beneath the name (set to '' to hide). */
  handle: '@aozora',
  /** Short one-line tagline / bio (keep brief so it stays crisp on mobile). */
  bio: 'building things under open skies.',
  /** Optional small status / location badge (set to '' to hide). */
  status: 'TOKYO // CLEAR SKY',
  /**
   * Profile links rendered as pixel-art buttons.
   * Built-in pixel icon keys: 'github', 'x', 'mail', 'globe', 'discord', 'bluesky', 'blog', 'rss'.
   */
  links: [
    {
      id: 'github',
      label: 'GitHub',
      meta: 'github.com/aozora',
      href: 'https://github.com/aozora',
      icon: 'github',
    },
    {
      id: 'x',
      label: 'X / Twitter',
      meta: '@aozora',
      href: 'https://x.com/aozora',
      icon: 'x',
    },
    {
      id: 'blog',
      label: 'Notes & Projects',
      meta: 'aozora.one',
      href: 'https://aozora.one',
      icon: 'globe',
    },
    {
      id: 'email',
      label: 'Email',
      meta: 'hello@aozora.one',
      href: 'mailto:hello@aozora.one',
      icon: 'mail',
    },
  ],
  /** Small footer line inside or below the card (set to '' to hide). */
  footer: 'aozora.one',
};
