#!/usr/bin/env node
// @ts-check
/**
 * Offline pixelcore -> pre-lit transparent PNG layer exporter.
 *
 * Uses pixelcore's WebGL2 deferred lighting pipeline ONCE in headless Chrome to bake and
 * export each panoramic depth plane as a tightly-trimmed, palette-snapped RGBA PNG +
 * `assets/moods/<mood>/manifest.json` for the instant-loading 2D Canvas runtime.
 *
 * Usage:
 *   node scripts/export-layers.mjs [--mood day] [--w 1280] [--h 560] [--seed 7]
 *   node scripts/export-layers.mjs --all [--w 1280] [--h 560] [--seed 7]
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MOOD_IDS, isValidMoodId } from '../src/time.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Parse simple --key value CLI args. */
function parseCli(argv) {
  /** @type {Record<string, string>} */
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : '1';
      out[k] = v;
    }
  }
  return out;
}

/** Find Chrome/Chromium/Edge on Windows, macOS, or Linux. */
function findChrome() {
  if (process.env.CHROME && fs.existsSync(process.env.CHROME)) return process.env.CHROME;
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  throw new Error('Chrome/Chromium/Edge not found. Set CHROME=/path/to/chrome.');
}

// ---- Minimal zero-dependency PNG decoder/encoder (RGBA8) ----

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 4, 'ascii');
  const body = Buffer.concat([head.subarray(4), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([head, data, tail]);
}

/** Decode an RGBA/RGB 8-bit non-interlaced PNG buffer into { width, height, data: Uint8Array(w*h*4) }. */
function decodePng(buf) {
  let off = 8;
  let width = 0, height = 0, bitDepth = 8, colorType = 6, interlace = 0;
  const idats = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idats.push(data);
    } else if (type === 'IEND') break;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace})`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const stride = width * bpp;
  const recon = new Uint8Array(height * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return (pa <= pb && pa <= pc) ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + x];
      const a = x >= bpp ? recon[rowOut + x - bpp] : 0;
      const b = y > 0 ? recon[rowOut - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? recon[rowOut - stride + x - bpp] : 0;
      let v = val;
      if (f === 1) v = (val + a) & 255;
      else if (f === 2) v = (val + b) & 255;
      else if (f === 3) v = (val + ((a + b) >> 1)) & 255;
      else if (f === 4) v = (val + paeth(a, b, c)) & 255;
      recon[rowOut + x] = v;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  if (bpp === 4) {
    rgba.set(recon);
  } else {
    for (let i = 0, j = 0; i < width * height; i++, j += 3) {
      rgba[i * 4] = recon[j];
      rgba[i * 4 + 1] = recon[j + 1];
      rgba[i * 4 + 2] = recon[j + 2];
      rgba[i * 4 + 3] = 255;
    }
  }
  return { width, height, data: rgba };
}

/** Encode RGBA8 Uint8Array into a compressed PNG Buffer. */
function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    const outRow = y * (width * 4 + 1);
    raw[outRow] = 0;
    const srcStart = y * width * 4;
    raw.set(rgba.subarray(srcStart, srcStart + width * 4), outRow + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

/** Decode a data:image/png;base64,... string. */
function decodeDataUrl(url) {
  const idx = url.indexOf(',');
  return decodePng(Buffer.from(url.slice(idx + 1), 'base64'));
}

/**
 * Combine final RGB + depth mask (depth > 0 => solid opaque, depth == 0 => transparent),
 * then crop tightly to the non-empty bounding box for tiny file sizes.
 */
function maskAndTrim(finalImg, depthImg) {
  const { width: W, height: H, data: F } = finalImg;
  const D = depthImg ? depthImg.data : null;
  let minX = W, minY = H, maxX = -1, maxY = -1;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const solid = !D || D[i] > 0 || D[i + 1] > 0 || D[i + 2] > 0;
      if (solid) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX) {
    return { trimX: 0, trimY: 0, width: 1, height: 1, png: encodePng(1, 1, new Uint8Array(4)) };
  }
  const tw = maxX - minX + 1;
  const th = maxY - minY + 1;
  const out = new Uint8Array(tw * th * 4);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const si = ((minY + y) * W + (minX + x)) * 4;
      const di = (y * tw + x) * 4;
      const solid = !D || D[si] > 0 || D[si + 1] > 0 || D[si + 2] > 0;
      if (solid) {
        out[di] = F[si];
        out[di + 1] = F[si + 1];
        out[di + 2] = F[si + 2];
        out[di + 3] = 255;
      }
    }
  }
  return { trimX: minX, trimY: minY, width: tw, height: th, png: encodePng(tw, th, out) };
}

// ---- Local static server + Chrome CDP session ----

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
};

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const full = path.resolve(ROOT, urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, ''));
      const rel = path.relative(ROOT, full);
      if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(full).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => {
      const addr = /** @type {import('node:net').AddressInfo} */ (srv.address());
      resolve({ srv, port: addr.port });
    });
  });
}

async function openCdp(chromePath, url) {
  const userDataDir = fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'px-export-'));
  const proc = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--window-size=900,500',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => reject(new Error(`Chrome DevTools failed to start:\n${stderr}`)), 20000);
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderr);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Chrome exited ${code}:\n${stderr}`)); });
  });

  const port = Number(new URL(wsUrl).port);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('No Chrome page target found');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let seq = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    }
    return r.result?.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url });

  // Wait for pixelcore export page ready (up to 60s for cold shader compile)
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const ready = await evalJs('Boolean(window.__exportReady)');
    if (ready) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const ok = await evalJs('Boolean(window.__exportReady)');
  if (!ok) throw new Error('Timed out waiting for export.html __exportReady');

  return {
    evalJs,
    async close() {
      try { ws.close(); } catch {}
      try { proc.kill(); } catch {}
      await new Promise((r) => setTimeout(r, 200));
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    },
  };
}

async function exportMood(chromePath, port, mood, W, H, seed) {
  const outDir = path.join(ROOT, 'assets', 'moods', mood);
  fs.mkdirSync(outDir, { recursive: true });

  const url = `http://127.0.0.1:${port}/scripts/export.html?mood=${encodeURIComponent(mood)}&w=${W}&h=${H}&seed=${seed}`;
  console.log(`export-layers: starting pixelcore WebGL2 bake (${W}x${H}, mood=${mood})...`);

  const t0 = Date.now();
  const cdp = await openCdp(chromePath, url);
  try {
    const meta = await cdp.evalJs('window.__exportMeta()');
    const layerIds = await cdp.evalJs('window.__exportLayerIds()');
    /** @type {Record<string, any>} */
    const exported = {};
    let totalBytes = 0;

    for (const id of layerIds) {
      const raw = await cdp.evalJs(`window.__exportLayer(${JSON.stringify(id)})`);
      const finalImg = decodeDataUrl(raw.finalPng);
      const depthImg = raw.depthPng ? decodeDataUrl(raw.depthPng) : null;
      const res = maskAndTrim(finalImg, depthImg);
      const file = `${id}.png`;
      fs.writeFileSync(path.join(outDir, file), res.png);
      totalBytes += res.png.length;
      exported[id] = {
        file,
        trimX: res.trimX,
        trimY: res.trimY,
        w: res.width,
        h: res.height,
        parallax: meta.parallax[id === 'viaduct_back' || id === 'viaduct_front' || id === 'train' ? 'surface' : id] ?? 1,
        bytes: res.png.length,
      };
      console.log(`  ${file.padEnd(18)} ${String(res.width).padStart(3)}x${String(res.height).padEnd(3)}  @${res.trimX},${res.trimY}  (${(res.png.length / 1024).toFixed(1)} KB)`);
    }

    const manifest = {
      ...meta,
      exportedAt: new Date().toISOString(),
      layers: exported,
    };
    const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
    fs.writeFileSync(path.join(outDir, 'manifest.json'), manifestBuf);
    console.log(`export-layers: OK -> assets/moods/${mood}/ (${layerIds.length} PNGs, ${(totalBytes / 1024).toFixed(1)} KB total) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } finally {
    await cdp.close();
  }
}

async function main() {
  const cli = parseCli(process.argv.slice(2));
  const W = Number(cli.w || 1280);
  const H = Number(cli.h || 560);
  const seed = Number(cli.seed || 7);
  const moods = cli.all
    ? [...MOOD_IDS]
    : (cli.mood || 'day').split(',').map((s) => s.trim()).filter(Boolean);

  for (const mood of moods) {
    if (!isValidMoodId(mood)) {
      throw new Error(`Unknown mood "${mood}". Expected one of: ${MOOD_IDS.join(', ')}`);
    }
  }

  const chromePath = findChrome();
  const { srv, port } = await startServer();
  try {
    for (const mood of moods) {
      await exportMood(chromePath, port, mood, W, H, seed);
    }
  } finally {
    srv.close();
  }
}

main().catch((err) => {
  console.error('export-layers: ERROR', err);
  process.exit(1);
});
