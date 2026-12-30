// @ts-check
/**
 * Procedural Tokyo architecture, signage, and landmark painters for offline pixelcore baking.
 */
import {
  makeRng, shapeRect, shapePoly, formPlane, formRound, formBevel,
  patternOf, paintSurface,
} from '../../engine/pixelcore.js';

/**
 * Paint a protruding vertical Japanese shop banner/signboard on a building side.
 * @param {any} pb @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {number} z @param {number} bgCol @param {number} borderCol @param {number} glyphCol @param {number} seed
 * @param {number} [signEmis]
 */
export function paintVerticalBanner(pb, x, y, w, h, z, bgCol, borderCol, glyphCol, seed, signEmis = 0) {
  const rng = makeRng(seed);
  pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0.35, ny: -0.2 });
  pb.rect(x - 1, y - 1, w + 2, h + 2, borderCol);
  pb.brush({ z: z - 0.004, occ: 0, emis: Math.round(signEmis * 0.55), nx: 0.35, ny: -0.2 });
  pb.rect(x, y, w, h, bgCol);
  pb.brush({ z: z - 0.004, occ: 0, emis: signEmis, nx: 0.35, ny: -0.2 });
  for (let gy = y + 2; gy <= y + h - 4; gy += 4) {
    const gw = Math.max(2, w - 2);
    const kind = Math.floor(rng() * 3);
    if (kind === 0) {
      pb.rect(x + 1, gy, gw, 2, glyphCol);
    } else if (kind === 1) {
      pb.rect(x + 1, gy, Math.max(2, gw - 1), 1, glyphCol);
      pb.rect(x + 2, gy + 1, Math.max(1, gw - 2), 2, glyphCol);
    } else {
      pb.rect(x + 1, gy, 2, 2, glyphCol);
      if (gw >= 4) pb.rect(x + w - 3, gy + 1, 2, 1, glyphCol);
    }
  }
  pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0.35, ny: -0.2 });
}

/**
 * Paint a 3D rooftop steel-frame billboard sign with a bold geometric diamond/stripe motif.
 * @param {any} pb @param {number} x @param {number} roofY @param {number} w @param {number} h
 * @param {number} z @param {any} R @param {'red'|'blue'|'gold'} theme @param {number} [signEmis]
 */
export function paintRooftopBillboard(pb, x, roofY, w, h, z, R, theme, signEmis = 0) {
  const stiltH = 5;
  const topY = roofY - stiltH - h;
  const sideW = Math.max(3, Math.round(w * 0.28));
  const frontW = w - sideW;

  pb.brush({ z: z - 0.002, occ: 0, emis: 0, nx: 0.2, ny: -0.2 });
  pb.rect(x + 1, roofY - stiltH, 2, stiltH + 1, R.steel[1]);
  pb.rect(x + w - 3, roofY - stiltH, 2, stiltH + 1, R.steel[1]);
  pb.rect(x + 1, roofY - 3, w - 2, 1, R.steel[2]);
  pb.line(x + 2, roofY - stiltH, x + w - 3, roofY, R.steel[1], 1);

  const bgFront = theme === 'red' ? R.towerRed[2] : theme === 'blue' ? R.stripe[1] : R.signal[1];
  const bgSide = theme === 'red' ? R.towerRed[1] : theme === 'blue' ? R.stripe[0] : R.warmWall[2];
  const accent = theme === 'red' ? R.signal[1] : theme === 'blue' ? R.signal[3] : R.towerRed[2];

  pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: -0.6, ny: 0 });
  pb.rect(x, topY, sideW, h, bgSide);
  pb.brush({ z: z - 0.004, occ: 0, emis: Math.round(signEmis * 0.45), nx: 0.35, ny: -0.25 });
  pb.rect(x + sideW, topY, frontW, h, bgFront);
  pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0.35, ny: -0.25 });
  pb.rect(x, topY, w, 1, R.signal[3]);

  pb.brush({ z: z - 0.004, occ: 0, emis: signEmis, nx: 0.35, ny: -0.25 });
  const cx = x + sideW + (frontW >> 1);
  const cy = topY + (h >> 1);
  if (frontW >= 10 && h >= 10) {
    pb.rect(cx - 2, cy - 3, 4, 2, accent);
    pb.rect(cx - 3, cy - 1, 6, 2, accent);
    pb.rect(cx - 2, cy + 1, 4, 2, accent);
  } else {
    pb.rect(x + sideW + 2, cy - 1, Math.max(2, frontW - 4), 2, accent);
  }
  pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0.35, ny: -0.25 });
}

/** Pick a realistic warm tungsten / amber / ivory / occasional cool-cyan office light tone. */
function pickLitColor(rfn, litPalette) {
  const p = rfn();
  return p < 0.50 ? litPalette[0] : p < 0.72 ? litPalette[1] : p < 0.88 ? litPalette[2] : litPalette[3];
}

/** Paint mixed-use Japanese low/mid-rise facade bays, balconies, fascia, and striped awning. */
function paintMixedUseFacade(pb, ctx) {
  const { o, x, baseY, w, h, topY, frontX, frontW, capH, z, ramp, body, litShare, windowEmis, signEmis, litPalette, rng } = ctx;
  const floorH = 10;
  let floorIdx = 0;
  for (let fy = topY + capH + 3; fy < baseY - 12; fy += floorH) {
    pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
    pb.rect(frontX + 2, fy, frontW - 4, 5, o.R ? o.R.windowDk[0] : ramp[0]);
    pb.rect(frontX + 2, fy, frontW - 4, 1, o.R ? o.R.windowDk[3] : ramp[Math.min(ramp.length - 1, body + 2)]);
    if (litShare > 0 && windowEmis > 0) {
      for (let rx = frontX + 2; rx < x + w - 4; rx += 6) {
        const rw = Math.min(5, x + w - 2 - rx);
        if (rw >= 3 && rng() < litShare * 1.05) {
          const lc = pickLitColor(rng, litPalette);
          pb.brush({ z: z - 0.002, occ: 0, emis: windowEmis, nx: 0.28, ny: -0.22 });
          pb.rect(rx + 1, fy + 1, Math.max(2, rw - 1), 3, lc);
        }
      }
      pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
    }
    for (let mx = frontX + 6; mx < x + w - 4; mx += 6) {
      pb.rect(mx, fy, 1, 5, ramp[Math.min(ramp.length - 1, body + 1)]);
    }
    if (floorIdx === 0 && o.railingColor) {
      pb.rect(frontX + 2, fy + 4, frontW - 4, 1, o.railingColor);
      for (let rx = frontX + 3; rx < x + w - 3; rx += 3) {
        pb.rect(rx, fy + 4, 1, 3, o.railingColor);
      }
    } else {
      pb.rect(frontX + 1, fy + 6, frontW - 2, 2, ramp[Math.min(ramp.length - 1, body + 1)]);
    }
    floorIdx++;
  }

  const fasciaY = Math.min(baseY - 14, topY + h - 18);
  if (o.fasciaColor && fasciaY > topY + 10) {
    pb.brush({ z: z - 0.003, occ: 0, emis: Math.round(signEmis * 0.45), nx: 0.35, ny: -0.2 });
    pb.rect(frontX, fasciaY, frontW, 5, o.fasciaColor);
    pb.brush({ z: z - 0.003, occ: 0, emis: signEmis, nx: 0.35, ny: -0.2 });
    pb.rect(frontX + 2, fasciaY + 2, Math.max(4, Math.round(frontW * 0.45)), 2, o.R ? o.R.signal[3] : ramp[ramp.length - 1]);
    pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: 0.35, ny: -0.2 });
  }
  if (o.awning && o.R && fasciaY > topY + 10) {
    const awY = fasciaY + 5;
    const awCol = o.awning === 'red' ? o.R.towerRed[2] : o.R.signal[1];
    const awWhite = o.R.signal[3];
    pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0.2, ny: -0.6 });
    for (let ax = frontX; ax < x + w; ax += 4) {
      const sw = Math.min(2, x + w - ax);
      pb.rect(ax, awY, sw, 3, awCol);
      if (ax + 2 < x + w) pb.rect(ax + 2, awY, Math.min(2, x + w - ax - 2), 3, awWhite);
    }
  }
}

/** Paint standard skyscraper / apartment window grids (balcony, distant tiny bands, or office runs). */
function paintWindowGrid(pb, ctx) {
  const { o, x, baseY, w, topY, frontX, frontW, capH, z, ramp, body, wScale, litShare, windowEmis, litPalette, rng } = ctx;
  const stepY = wScale === 'med' ? 5 : 4;
  const stepX = wScale === 'med' ? 4 : 3;
  const winH = 2;
  const winW = 2;

  for (let wy = topY + capH + 2; wy < baseY - 5; wy += stepY) {
    const floorLitBias = litShare > 0 ? (rng() < 0.42 ? 1.45 : 0.45) : 0;
    if (o.balcony && wScale === 'med') {
      pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
      pb.rect(frontX + 2, wy, Math.max(2, frontW - 4), 2, ramp[Math.max(0, body - 2)]);
      if (litShare > 0 && windowEmis > 0 && frontW >= 8) {
        for (let rx = frontX + 2; rx < x + w - 4; rx += 6) {
          if (rng() < litShare * floorLitBias) {
            pb.brush({ z: z - 0.002, occ: 0, emis: windowEmis, nx: 0.28, ny: -0.22 });
            pb.rect(rx, wy, Math.min(4, x + w - 2 - rx), 2, pickLitColor(rng, litPalette));
          }
        }
        pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
      }
      pb.rect(frontX + 2, wy + 2, Math.max(2, frontW - 4), 1, ramp[Math.min(ramp.length - 1, body + 1)]);
    } else if (wScale === 'tiny') {
      if (litShare > 0 && windowEmis > 0) {
        if (rng() < litShare * 0.72) {
          const segW = Math.max(2, Math.round((frontW - 2) * (0.35 + rng() * 0.55)));
          const segX = frontX + 1 + Math.floor(rng() * Math.max(1, (frontW - 2) - segW + 1));
          pb.brush({ z: z - 0.002, occ: 0, emis: Math.round(windowEmis * 0.88), nx: 0.28, ny: -0.22 });
          pb.rect(segX, wy, segW, 2, pickLitColor(rng, litPalette));
          pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
        } else if (rng() > 0.35) {
          pb.rect(frontX + 1, wy, Math.max(2, frontW - 2), 2, ramp[Math.max(0, body - 1)]);
        }
      } else if (rng() > 0.28) {
        const litBand = rng() < 0.18;
        pb.rect(
          frontX + 1,
          wy,
          Math.max(2, frontW - 2),
          2,
          litBand ? ramp[Math.min(ramp.length - 1, body + 2)] : ramp[Math.max(0, body - 1)],
        );
      }
    } else {
      let runLit = false;
      let runCol = litPalette[0];
      for (let wx = frontX + 1; wx < x + w - winW; wx += stepX) {
        const r = rng();
        if (litShare > 0 && windowEmis > 0) {
          const stayLit = runLit && rng() < 0.55;
          const startLit = !runLit && r < litShare * floorLitBias * 0.75;
          if (stayLit || startLit) {
            if (!runLit) runCol = pickLitColor(rng, litPalette);
            runLit = true;
            pb.brush({ z: z - 0.002, occ: 0, emis: windowEmis, nx: 0.28, ny: -0.22 });
            pb.rect(wx, wy, winW, winH, runCol);
            pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
            continue;
          }
          runLit = false;
        }
        if (r < 0.12) continue;
        const tone = r < 0.26
          ? ramp[Math.min(ramp.length - 1, body + 2)]
          : ramp[Math.max(0, body - 2)];
        pb.rect(wx, wy, winW, winH, tone);
      }
    }
  }
}

/** Paint shaded flank window slits along a tower's left side wall. */
function paintSideWindows(pb, ctx) {
  const { o, x, baseY, topY, sideW, capH, z, ramp, body, wScale, litShare, windowEmis, litPalette, rng } = ctx;
  if (sideW < 5 || wScale === 'tiny') return;
  const syStep = o.mixedUse ? 8 : (wScale === 'med' ? 5 : 4);
  for (let wy = topY + capH + 3; wy < baseY - 5; wy += syStep) {
    if (litShare > 0 && windowEmis > 0 && rng() < litShare * 0.42) {
      pb.brush({ z: z + 0.001, occ: 0, emis: Math.round(windowEmis * 0.85), nx: -0.7, ny: 0 });
      pb.rect(x + 1, wy, Math.max(2, sideW - 2), 2, pickLitColor(rng, litPalette));
    } else {
      pb.brush({ z: z + 0.002, occ: 0, emis: 0, nx: -0.7, ny: 0 });
      pb.rect(x + 1, wy, Math.max(2, sideW - 2), 2, ramp[Math.max(0, body - 3)]);
    }
  }
  pb.brush({ z: z + 0.002, occ: 0, emis: 0, nx: -0.7, ny: 0 });
}

/** Paint varied Tokyo skyscraper crowns and mixed-use rooftop fixtures. */
function paintRoofCrown(pb, o, topY, patKind, cell, detail, wScale, litShare, windowEmis) {
  const { x, w, h, z, ramp, body, seed } = o;
  const roof = o.roofStyle ?? 'flat';
  if (roof === 'setback' && w >= 14) {
    const sw = Math.round(w * 0.62);
    const sh = Math.max(8, Math.round(h * 0.20));
    const sx = x + Math.round((w - sw) * 0.52);
    paintTower(pb, {
      x: sx, baseY: topY + 1, w: sw, h: sh, z: z - 0.002, ramp, body,
      sideShare: 0.30, pattern: patKind, cell, detail, gloss: o.gloss,
      seed: seed + 17, roofStyle: 'penthouse', windowScale: wScale, litShare, windowEmis, R: o.R,
    });
  } else if (roof === 'spire' && w >= 12) {
    const sw = Math.round(w * 0.56);
    const sh = Math.max(10, Math.round(h * 0.22));
    const sx = x + Math.round((w - sw) * 0.5);
    paintTower(pb, {
      x: sx, baseY: topY + 1, w: sw, h: sh, z: z - 0.002, ramp, body,
      sideShare: 0.30, pattern: patKind, cell, detail, gloss: o.gloss,
      seed: seed + 23, roofStyle: 'flat', windowScale: wScale, litShare, windowEmis, R: o.R,
    });
    const cw = Math.max(5, Math.round(sw * 0.44));
    const ch = Math.max(6, Math.round(sh * 0.48));
    const cx = sx + Math.round((sw - cw) * 0.5);
    paintSurface(
      pb,
      shapeRect(cx, topY - sh - ch + 1, cw, ch),
      formRound({ of: 'cylinder', box: [cx, topY - sh - ch + 1, cw, ch] }),
      { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
      { z: z - 0.003 },
    );
    pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: 0.3, ny: -0.6 });
    pb.rect(cx + (cw >> 1), topY - sh - ch - 11, 2, 12, ramp[Math.min(ramp.length - 1, body + 1)]);
  } else if (roof === 'slant' && w >= 12) {
    const slantH = Math.max(5, Math.round(w * 0.34));
    const poly = shapePoly([[x, topY + 1], [x + w, topY + 1], [x + w, topY - slantH]]);
    paintSurface(
      pb,
      poly,
      formPlane({ origin: [x, topY - slantH], yaw: -18, pitch: 28 }),
      { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
      { z: z - 0.003 },
    );
  } else if (roof === 'penthouse' && w >= 12) {
    const pw = Math.max(5, Math.round(w * 0.36));
    const ph = Math.max(4, Math.round(w * 0.20));
    const px = x + Math.round(w * 0.42);
    paintSurface(
      pb,
      shapeRect(px, topY - ph + 1, pw, ph),
      formPlane({ origin: [px, topY - ph], yaw: -22, pitch: 0 }),
      { ramp, body, occ: 0 },
      { z: z - 0.002 },
    );
    paintSurface(
      pb,
      shapeRect(px, topY - ph + 1, Math.max(2, Math.round(pw * 0.34)), ph),
      formPlane({ origin: [px, topY - ph], yaw: 58, pitch: 0 }),
      { ramp, body: Math.max(1, body - 1), occ: 0 },
      { z: z - 0.001 },
    );
  } else if (roof === 'mixed' && w >= 18 && o.R) {
    pb.brush({ z: z - 0.002, occ: 0, nx: 0.2, ny: -0.4 });
    pb.rect(x + 2, topY - 4, w - 4, 1, o.R.steel[2]);
    for (let rx = x + 3; rx < x + w - 3; rx += 5) {
      pb.rect(rx, topY - 4, 1, 4, o.R.steel[1]);
    }
    pb.rect(x + 5, topY - 4, 5, 4, o.R.concrete[4]);
    pb.rect(x + 12, topY - 3, 4, 3, o.R.concrete[3]);
  }
}

/** Paint optional antenna mast, cylindrical rooftop water tank, billboard, and side banner. */
function paintTowerAccessories(pb, o, topY, capH, signEmis) {
  const { x, w, h, z, ramp, body, seed } = o;

  if (o.antenna && w >= 10) {
    const ax = x + Math.round(w * 0.62);
    const ah = 8 + (seed % 7);
    pb.brush({ z: z - 0.003, occ: 0, emis: 0, nx: 0.3, ny: -0.5 });
    pb.rect(ax, topY - ah, 2, ah + 1, ramp[Math.min(ramp.length - 1, body + 1)]);
  }

  if (o.tank && w >= 16) {
    const tw = 6, th = 5;
    const tx = x + Math.round(w * 0.22);
    const ty = topY - th - 2;
    pb.brush({ z: z - 0.002, occ: 0, nx: 0, ny: 0 });
    pb.rect(tx + 1, topY - 2, 2, 2, ramp[1]);
    pb.rect(tx + tw - 3, topY - 2, 2, 2, ramp[1]);
    paintSurface(
      pb,
      shapeRect(tx, ty, tw, th),
      formRound({ of: 'cylinder', box: [tx, ty, tw, th], bands: 3 }),
      { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
      { z: z - 0.003 },
    );
  }

  if (o.billboard && o.R && w >= 20) {
    const bw = Math.min(18, Math.max(12, Math.round(w * 0.45)));
    const bh = 11;
    const bx = x + Math.round((w - bw) * 0.55);
    paintRooftopBillboard(pb, bx, topY, bw, bh, z - 0.003, o.R, o.billboard, signEmis);
  }

  if (o.banner && o.R && h >= 22) {
    const bw = 5;
    const bh = Math.min(20, Math.max(12, Math.round(h * 0.42)));
    const bx = x + w - 3;
    const by = topY + capH + 4;
    const bgCol = o.banner === 'red' ? o.R.towerRed[2]
      : o.banner === 'blue' ? o.R.signal[4]
      : o.banner === 'green' ? o.R.foliage[2]
      : o.R.signal[1];
    const glyphCol = o.banner === 'gold' ? o.R.steel[0] : o.R.signal[3];
    paintVerticalBanner(pb, bx, by, bw, bh, z - 0.004, bgCol, o.R.steel[0], glyphCol, seed + 88, signEmis);
  }
}

/**
 * Paint a two-sided 3D Tokyo skyscraper OR mixed-use neighborhood building.
 * @param {any} pb
 * @param {{ x: number, baseY: number, w: number, h: number, z: number, ramp: number[], body: number,
 *   sideShare?: number, pattern?: 'panels'|'courses'|'none', cell?: number, detail?: number,
 *   gloss?: number, seed: number, roofStyle?: 'flat'|'setback'|'slant'|'spire'|'penthouse'|'mixed',
 *   balcony?: boolean, tank?: boolean, antenna?: boolean, windowScale?: 'tiny'|'small'|'med',
 *   mixedUse?: boolean, awning?: 'red'|'gold'|null, banner?: 'red'|'blue'|'green'|'gold'|null,
 *   billboard?: 'red'|'blue'|'gold'|null, railingColor?: number|null, fasciaColor?: number|null,
 *   litShare?: number, windowEmis?: number, R?: any }} o
 */
export function paintTower(pb, o) {
  const { x, baseY, w, h, z, ramp, body, seed } = o;
  const topY = baseY - h;
  const sideShare = o.sideShare ?? 0.28;
  const sideW = Math.max(2, Math.round(w * sideShare));
  const frontW = Math.max(3, w - sideW);
  const detail = o.detail ?? 1;
  const cell = o.cell ?? 5;
  const litShare = o.litShare ?? 0;
  const windowEmis = o.windowEmis ?? 0;
  const signEmis = windowEmis > 0 ? Math.round(windowEmis * 0.72) : 0;
  const litPalette = o.R?.windowLit || [0xffda78, 0xff9e44, 0xfff0c4, 0x84dcff];
  const patKind = o.pattern ?? 'panels';
  const pat = detail >= 0.45 && patKind !== 'none'
    ? patternOf(patKind, { cell, jitter: 0.04, relief: detail > 0.7 ? 2 : 1, seed })
    : undefined;

  const matBase = {
    ramp,
    body,
    pattern: pat,
    detail,
    seed,
    occ: 0,
    ...(o.gloss ? { light: { gloss: o.gloss } } : {}),
  };

  paintSurface(
    pb,
    shapeRect(x, topY, sideW, h),
    formPlane({ origin: [x, topY], yaw: 58, pitch: 0 }),
    { ...matBase, body: Math.max(1, body - 1) },
    { z: z + 0.003, origin: [x, topY] },
  );

  const frontX = x + sideW;
  paintSurface(
    pb,
    shapeRect(frontX, topY, frontW, h),
    formPlane({ origin: [frontX, topY], yaw: -24, pitch: 0 }),
    matBase,
    { z, origin: [frontX, topY] },
  );

  const capH = detail > 0.65 ? 2 : 1;
  const capShape = shapeRect(x, topY, w, capH);
  paintSurface(
    pb,
    capShape,
    formBevel(capShape, { width: 1, profile: 'bevel' }),
    { ramp, body: Math.min(ramp.length - 1, body + 1), occ: 0 },
    { z: z - 0.003, origin: [x, topY] },
  );

  const wScale = o.windowScale ?? (detail > 0.78 ? 'med' : detail > 0.52 ? 'small' : 'tiny');
  if (frontW >= 7 && h >= 14 && detail >= 0.36) {
    const rng = makeRng(seed + 101);
    pb.brush({ z: z - 0.001, occ: 0, emis: 0, nx: 0.28, ny: -0.22 });
    const fCtx = {
      o, x, baseY, w, h, topY, sideW, frontX, frontW, capH, z, ramp, body, wScale,
      litShare, windowEmis, signEmis, litPalette, rng,
    };
    if (o.mixedUse && wScale === 'med' && frontW >= 14) {
      paintMixedUseFacade(pb, fCtx);
    } else {
      paintWindowGrid(pb, fCtx);
    }
    paintSideWindows(pb, fCtx);
  }

  paintRoofCrown(pb, o, topY, patKind, cell, detail, wScale, litShare, windowEmis);
  paintTowerAccessories(pb, o, topY, capH, signEmis);
}

/**
 * Paint a tapered Tokyo-Tower-inspired red-and-white lattice communications spire on bg4.
 * Supports warm amber-orange landmark illumination at dusk and night.
 * @param {any} pb @param {number} cx @param {number} baseY @param {number} h @param {number} z @param {any} R @param {number} [glowEmis]
 */
export function paintTokyoSpire(pb, cx, baseY, h, z, R, glowEmis = 0) {
  const topY = baseY - h;
  const red = R.towerRed;
  const white = R.train;
  const litAccent = R.windowLit ? R.windowLit[1] : 0xffa448;
  const deckGlow = R.windowLit ? R.windowLit[0] : 0xffda78;

  pb.brush({ z, occ: 0, emis: 0 });
  for (let row = 0; row < h; row++) {
    const u = row / h;
    const y = topY + row;
    const halfW = u < 0.24
      ? 1
      : Math.max(2, Math.round(1.5 + 13 * Math.pow((u - 0.24) / 0.76, 1.85)));

    const band = Math.floor(u * 7);
    const isRed = band % 2 === 1;
    const ramp = isRed ? red : white;
    const litTone = ramp[Math.min(ramp.length - 1, isRed ? 3 : 4)];
    const midTone = ramp[Math.min(ramp.length - 1, isRed ? 2 : 3)];
    const shadeTone = ramp[Math.max(0, isRed ? 1 : 2)];
    const frameEmis = glowEmis > 0 && u >= 0.24 && u < 0.86 ? Math.round(glowEmis * (isRed ? 0.55 : 0.35)) : 0;

    if (u < 0.24) {
      pb.brush({ z, occ: 0, emis: 0, nx: 0.4, ny: -0.4 });
      pb.rect(cx - 1, y, 2, 1, isRed ? red[2] : white[2]);
    } else {
      const legW = Math.max(2, Math.round(halfW * 0.28));
      pb.brush({ z, occ: 0, emis: Math.round(frameEmis * 0.6), nx: -0.65, ny: -0.2 });
      pb.rect(cx - halfW, y, legW, 1, shadeTone);
      pb.brush({ z, occ: 0, emis: frameEmis, nx: 0.65, ny: -0.35 });
      pb.rect(cx + halfW - legW, y, legW, 1, glowEmis > 80 && row % 3 === 0 ? litAccent : litTone);

      if (u < 0.86) {
        const phase = row % 5;
        const span = Math.max(0, halfW - legW);
        if (phase === 0 || phase === 2) {
          const trussEmis = glowEmis > 0 && phase === 0 ? Math.round(glowEmis * 0.78) : frameEmis;
          pb.brush({ z: z + 0.002, occ: 0, emis: trussEmis, nx: 0.1, ny: -0.2 });
          pb.rect(cx - span, y, span * 2, 1, glowEmis > 80 && phase === 0 ? litAccent : midTone);
        } else if (span >= 3) {
          const dx = Math.round((phase / 5) * span);
          pb.brush({ z: z + 0.002, occ: 0, emis: frameEmis, nx: 0.2, ny: -0.2 });
          pb.rect(cx - dx - 1, y, 2, 1, midTone);
          pb.rect(cx + dx - 1, y, 2, 1, litTone);
        }
      }
    }
  }

  const deck1Y = topY + Math.round(h * 0.36);
  const deck2Y = topY + Math.round(h * 0.58);
  for (const [dy, dw, dh] of [[deck1Y, 8, 4], [deck2Y, 14, 6]]) {
    paintSurface(
      pb,
      shapeRect(cx - (dw >> 1), dy, dw, dh),
      formBevel(shapeRect(cx - (dw >> 1), dy, dw, dh), { width: 1, profile: 'bevel' }),
      { ramp: white, body: 3, occ: 0 },
      { z: z - 0.003 },
    );
    pb.brush({ z: z - 0.004, occ: 0, emis: glowEmis > 0 ? Math.min(126, Math.round(glowEmis * 1.05)) : 0, nx: 0.3, ny: -0.2 });
    pb.rect(cx - (dw >> 1) + 2, dy + 2, dw - 4, Math.max(2, dh - 4), glowEmis > 0 ? deckGlow : R.windowDk[1]);
  }
  pb.brush({ z: z - 0.004, occ: 0, emis: 0, nx: 0, ny: 0 });

  return [cx, topY];
}
