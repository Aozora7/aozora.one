// @ts-check
/**
 * Central configuration for the profile page.
 *
 * Edit this file to customize every visible string, link, and UI option —
 * no build step or code changes elsewhere are required.
 */
export const CONFIG = {
    /** Browser metadata and default scene mood ('auto' follows viewer's local time, or pin 'dawn' | 'day' | 'dusk' | 'night'). */
    site: {
        pageTitle: "aozora — profile",
        description: "Personal profile page with an animated pixel-art cityscape.",
        defaultMood: "auto",
        canvasAriaLabel: "Animated pixel-art cityscape"
    },

    /** Dynamic time-of-day solar calculation and fallback local-hour boundaries (24-hour clock, inclusive). */
    timeOfDay: {
        /**
         * Coarsely estimate sunrise/sunset from the visitor's IANA time zone coordinates
         * (no location prompt, no network requests). Falls back to `schedule` when disabled
         * or for non-geographic zones such as `UTC`.
         */
        solar: true,
        schedule: {
            dawn: 5, // 05:00 – 07:59
            day: 8, // 08:00 – 16:59
            dusk: 17, // 17:00 – 19:59
            night: 20 // 20:00 – 04:59
        }
    },

    /** Identity & terminal command displayed inside the profile terminal window. */
    profile: {
        /** Username shown in the prompt (`<name>@<host>:~$`), taskbar chip, and profile header. */
        name: "aozora",
        /** Hostname shown in the terminal prompt. */
        host: "aozora.one",
        /** Optional handle row (set to '' to hide). */
        handle: "",
        /** Optional short bio / tagline row (set to '' to hide). */
        bio: "terminated employment with status 0",
        /** Command typed when the terminal opens. */
        command: "whoami"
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
            id: "github",
            label: "github",
            meta: "github.com/aozora7",
            href: "https://github.com/Aozora7/",
            icon: "github"
        },
        {
            id: "twitter",
            label: "twitter",
            meta: "@aozora_one",
            href: "https://x.com/aozora_one",
            icon: "twitter"
        },
        {
            id: "discord",
            label: "discord",
            meta: "aozora.one",
            copy: "aozora.one",
            icon: "discord"
        },
        {
            id: "email",
            label: "email",
            meta: "aozora@aozora.one",
            href: "mailto:aozora@aozora.one",
            icon: "mail"
        }
    ],

    /**
     * Projects listed by the `ls -l` terminal command.
     * Each entry takes a `name` and `href` (URL); clicking the project name opens `href`.
     *
     * @type {Array<{ name: string, href: string }>}
     */
    projects: [
        {
            name: "aozora.one",
            href: "https://github.com/Aozora7/aozora.one"
        },
        {
            name: "darkhour",
            href: "https://25h.aozora.one/"
        },
        {
            name: "darkhour-android",
            href: "https://play.google.com/store/apps/details?id=one.aozora.darkhour"
        },
        {
            name: "dayahead",
            href: "https://github.com/Aozora7/dayahead"
        },
        {
            name: "nordpool-predict-baltics",
            href: "https://nordpool.aozora.one/"
        },
        {
            name: "tally",
            href: "https://github.com/Aozora7/tally"
        }
    ],

    /** All UI labels, keys, tooltips, and accessibility strings. */
    labels: {
        userKey: "user",
        handleKey: "handle",
        bioKey: "bio",
        linksHeading: "links",
        copyBadge: "[copy]",
        copiedBadge: "[copied!]",
        copyFailedBadge: "[failed]",
        copyTitlePrefix: "Copy",
        projectsAriaLabel: "Projects list",
        projectsEmptyText: "(no projects)",
        commandsAriaLabel: "Available terminal commands",
        restoreHint: "[restore]",
        minimizeTitle: "Minimize",
        minimizeAriaLabel: "Minimize terminal",
        toggleTitle: "Minimize / Restore terminal",
        toggleAriaLabel: "Toggle terminal window",
        desktopBarAriaLabel: "Desktop bar",
        terminalAriaLabel: "Profile terminal",
        linksAriaLabel: "Profile links",
        clockAriaLabel: "Local time",
        timeTrayAriaLabel: "Time of day switcher",
        timeTrayTitle: "Switch time of day",
        timeMenuTitle: "time of day",
        timeMenuAriaLabel: "Select time of day",
        timeAutoLabel: "auto",
        timeModeAutoTag: "auto",
        timeModeManualTag: "manual",
        timeLoadingTag: "loading",
        moodLabels: {
            dawn: "dawn",
            day: "day",
            dusk: "dusk",
            night: "night"
        },
        loginAriaLabel: "Loading desktop session",
        loginTag: "tty1",
        loginStatusStarting: "starting session...",
        loginStatusLoading: "loading desktop",
        loginStatusReady: "session ready"
    },

    /** Optional UI behavior toggles. */
    behavior: {
        /** Show the local HH:MM clock on the right side of the top desktop bar. */
        showClock: true,
        /** Show the time-of-day system tray switcher icon next to the clock. */
        showTimeSwitch: true,
        /** Show the OS login loading screen while cityscape assets load. */
        loginScreen: true,
        /** Stream the terminal boot command & output on load (clicking skips immediately). */
        bootAnimation: true,
        /** Start with the terminal minimized to the top bar. */
        startMinimized: false
    }
};
