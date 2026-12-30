// @ts-check
/**
 * Lazy mood asset pack loader, in-memory pack cache, document theme sync, and viewport layout math.
 */

/** @typedef {{ loaded: number, total: number, layerId?: string }} PackProgress */
/** @typedef {(progress: PackProgress) => void} PackProgressCallback */
/** @typedef {Awaited<ReturnType<typeof loadMoodPackInternal>>} MoodPack */

/** In-memory cache of decoded mood packs keyed by mood id. @type {Map<string, MoodPack>} */
const packCache = new Map();
/** In-flight mood pack loads keyed by mood id for request deduplication. @type {Map<string, { promise: Promise<MoodPack>, listeners: Set<PackProgressCallback>, lastProgress: PackProgress | null }>} */
const pendingLoads = new Map();

/** Load and decode an Image from URL so first canvas paint is hitch-free. @param {string} src @returns {Promise<HTMLImageElement>} */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

/** Sample the exact top-center RGB of an image so tall portrait skies continue with zero seam. */
function sampleTopRgb(img) {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  const g = c.getContext('2d');
  if (!g) return [18, 98, 158];
  g.drawImage(img, Math.floor(img.width / 2), 0, 1, 1, 0, 0, 1, 1);
  const d = g.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}

/**
 * Internal uncached loader for one mood pack (`assets/moods/<moodId>/manifest.json` + layer PNGs).
 * @param {string} moodId
 * @param {PackProgressCallback} emitProgress
 */
async function loadMoodPackInternal(moodId, emitProgress) {
  const base = `assets/moods/${encodeURIComponent(moodId)}`;
  const res = await fetch(`${base}/manifest.json`);
  if (!res.ok) throw new Error(`Mood pack "${moodId}" not found (${res.status})`);
  const manifest = await res.json();

  const entries = Object.entries(manifest.layers);
  const total = entries.length;
  let loadedCount = 0;
  emitProgress({ loaded: 0, total });

  const loaded = await Promise.all(
    entries.map(async ([id, info]) => {
      const img = await loadImage(`${base}/${info.file}`);
      loadedCount++;
      emitProgress({ loaded: loadedCount, total, layerId: id });
      return [id, { ...info, img }];
    }),
  );

  const layers = Object.fromEntries(loaded);
  const skyTopRgb = layers.sky ? sampleTopRgb(layers.sky.img) : [18, 98, 158];

  return {
    manifest,
    layers,
    skyTopRgb,
  };
}

/** Return true if a mood pack has already been lazily loaded and cached in memory. @param {string} moodId */
export function isMoodLoaded(moodId) {
  return packCache.has(moodId);
}

/** Return all mood ids currently cached in memory. */
export function getLoadedMoods() {
  return [...packCache.keys()];
}

/**
 * Lazily load (or return from memory cache) a pre-exported mood pack.
 * Deduplicates concurrent requests for the same mood id and fans out progress to all callers.
 * @param {string} [moodId]
 * @param {PackProgressCallback} [onProgress]
 * @returns {Promise<MoodPack>}
 */
export async function loadMoodPack(moodId = 'day', onProgress) {
  const cached = packCache.get(moodId);
  if (cached) {
    const total = Object.keys(cached.layers).length;
    onProgress?.({ loaded: total, total });
    return cached;
  }

  let entry = pendingLoads.get(moodId);
  if (!entry) {
    /** @type {Set<PackProgressCallback>} */
    const listeners = new Set();
    entry = {
      promise: /** @type {any} */ (null),
      listeners,
      lastProgress: null,
    };
    const emitProgress = (/** @type {PackProgress} */ progress) => {
      if (entry) entry.lastProgress = progress;
      for (const fn of listeners) fn(progress);
    };
    entry.promise = loadMoodPackInternal(moodId, emitProgress)
      .then((pack) => {
        packCache.set(moodId, pack);
        pendingLoads.delete(moodId);
        return pack;
      })
      .catch((err) => {
        pendingLoads.delete(moodId);
        throw err;
      });
    pendingLoads.set(moodId, entry);
  }

  if (onProgress) {
    entry.listeners.add(onProgress);
    if (entry.lastProgress) onProgress(entry.lastProgress);
  }
  return entry.promise;
}

/**
 * Apply mood CSS custom properties and browser theme-color onto document root.
 * @param {Record<string, string>} uiTokens
 * @param {string} [skyZenith]
 */
export function applyMoodTheme(uiTokens, skyZenith) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement?.style;
  if (root && uiTokens) {
    for (const [k, v] of Object.entries(uiTokens)) {
      const cssVar = `--ui-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
      root.setProperty(cssVar, v);
    }
  }
  if (skyZenith) {
    root?.setProperty('--ui-sky-bg', skyZenith);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', skyZenith);
  }
}

/**
 * Compute crisp whole-number CSS pixel scale and integer internal [W, H] for the current viewport.
 * Keeps mobile phones at 2x and desktop/ultrawide viewports (720p -> 1080p -> 1440p -> 21:9 1440p)
 * locked at 3x so building pixel scale stays consistent while larger monitors reveal more panorama.
 */
export function computeViewportLayout(explicitSize = null, worldSize = [1280, 560]) {
  if (explicitSize) {
    const m = /^(\d+)x(\d+)$/i.exec(explicitSize.trim());
    if (m) {
      const W = Number(m[1]), H = Number(m[2]);
      const scale = Math.max(1, Math.floor(Math.min(window.innerWidth / W, window.innerHeight / H)));
      return { W, H, scale, explicit: true };
    }
  }

  const vw = Math.max(320, window.innerWidth || 960);
  const vh = Math.max(320, window.innerHeight || 540);
  const shortSide = Math.min(vw, vh);
  const [maxW] = worldSize;

  let scale = shortSide <= 540 ? 2 : 3;
  let W = Math.ceil(vw / scale);
  let H = Math.ceil(vh / scale);

  while (W > maxW && scale < 8) {
    scale++;
    W = Math.ceil(vw / scale);
    H = Math.ceil(vh / scale);
  }
  while (W < 190 && scale > 1) {
    scale--;
    W = Math.ceil(vw / scale);
    H = Math.ceil(vh / scale);
  }

  W += W % 2;
  H += H % 2;
  return { W, H, scale, explicit: false };
}
