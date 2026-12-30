// @ts-check
/**
 * Dynamic scene actors and layer-isolation utilities for offline pixelcore baking & preview
 * (commuter train, catenary wires, ambient movers, and Z-depth layer slicing).
 */
import {
  Z, OCC_CAST, makeStyle, hexToLinear, cycle, pulse, loopParticles, loopWind,
} from '../../engine/pixelcore.js';

/**
 * Clone a baked layer keeping only pixels whose depth byte passes `pred(zb)`.
 * Used by `isolateForExport` to split the surface viaduct plane cleanly behind/in front of the train.
 * @param {any} layer @param {string} name @param {(zb: number) => boolean} pred
 */
export function filterBakedLayerByZ(layer, name, pred) {
  const n = layer.width * layer.height;
  const albedo = new Uint8Array(layer.albedo);
  const aux = new Uint8Array(layer.aux);
  const mat = layer.mat ? new Uint8Array(layer.mat) : undefined;
  const ao = layer.ao ? new Uint8Array(layer.ao) : undefined;
  for (let i = 0; i < n; i++) {
    const zb = aux[i * 4];
    if (!zb || !pred(zb)) {
      albedo[i * 4] = 0; albedo[i * 4 + 1] = 0; albedo[i * 4 + 2] = 0; albedo[i * 4 + 3] = 0;
      aux[i * 4] = 0; aux[i * 4 + 1] = 0; aux[i * 4 + 2] = 128; aux[i * 4 + 3] = 128;
      if (mat) mat[i] = 0;
      if (ao) ao[i] = 255;
    }
  }
  return { ...layer, name, albedo, aux, ...(mat ? { mat } : {}), ...(ao ? { ao } : {}) };
}

/**
 * Create dynamic WebGL2 draw routines for the commuter train, overhead catenary wires, and ambient movers.
 * @param {{
 *   stack: any,
 *   mood: any,
 *   R: any,
 *   viewW: number,
 *   viewH: number,
 *   worldW: number,
 *   baseCamX: number,
 *   baseCamY: number,
 *   railY: number,
 *   loopT: number,
 *   seed: number,
 *   state: any,
 *   drawFlags: { train: boolean, wires: boolean, ambient: boolean, trainXOverride: number | null },
 * }} opts
 */
export function createSceneMovers({
  stack, mood, R, viewW, viewH, worldW, baseCamX, baseCamY, railY, loopT, seed, state, drawFlags,
}) {
  const steamParticles = loopParticles({ count: 20, life: 4, T: loopT, seed: seed + 55 });

  const ST_TRAIN_BODY = makeStyle({ z: Z.ACTOR, occ: OCC_CAST, emis: 0, shade: 'flat' });
  const ST_TRAIN_ROOF = makeStyle({ z: Z.ACTOR - 0.004, occ: OCC_CAST, emis: 0, shade: 'bevel' });
  const ST_TRAIN_LIT  = makeStyle({ z: Z.ACTOR - 0.006, occ: 0, emis: mood.activity.trainInteriorEmis, shade: 'flat' });
  const ST_TRAIN_LAMP = makeStyle({ z: Z.ACTOR - 0.008, occ: 0, emis: 118, shade: 'flat' });
  const ST_WIRE       = makeStyle({ z: Z.FRONT + 0.03, occ: 0, emis: 0, shade: 'flat' });
  const ST_SIGNAL     = makeStyle({ z: Z.FRONT + 0.01, occ: 0, emis: mood.activity.signalEmis, shade: 'flat' });

  let lastTrainBox = { x: 0, y: railY - 15, w: 238, h: 15 };

  function drawCommuterTrain(r, t) {
    const carCount = 5;
    const carW = 46;
    const carGap = 2;
    const totalW = carCount * carW + (carCount - 1) * carGap;
    const carH = 15;

    const span = worldW + totalW + 180;
    const u = cycle(t + 4.2, loopT, 1);
    const headX = drawFlags.trainXOverride !== null
      ? drawFlags.trainXOverride
      : Math.round(-totalW - 60 + u * span);
    const baseY = railY;
    const topY = baseY - carH;
    lastTrainBox = { x: headX, y: topY, w: totalW, h: carH };

    const b = r.batch;
    const tr = R.train;
    const st = R.stripe;
    const wd = R.windowDk;
    const sl = R.steel;

    for (let c = 0; c < carCount; c++) {
      const cx = headX + c * (carW + carGap);
      if (cx + carW < -20 || cx > worldW + 20) continue;
      const isRear = c === 0;
      const isFront = c === carCount - 1;

      b.style(ST_TRAIN_BODY);
      b.rect(cx + 2, baseY - 2, carW - 4, 2, sl[0]);
      b.rect(cx + 6, baseY - 2, 8, 2, sl[1]);
      b.rect(cx + carW - 14, baseY - 2, 8, 2, sl[1]);

      b.rect(cx, topY + 2, carW, carH - 4, tr[3]);
      b.rect(cx + 1, topY + 2, carW - 2, 1, tr[4]);
      b.rect(cx, baseY - 4, carW, 2, tr[2]);

      b.rect(cx, topY + 9, carW, 2, st[1]);
      b.rect(cx, topY + 9, carW, 1, st[2]);
      b.rect(cx, topY + 3, carW, 1, st[2]);

      b.style(ST_TRAIN_ROOF);
      b.rect(cx + 1, topY, carW - 2, 2, tr[4]);
      b.rect(cx + 10, topY - 2, 10, 2, tr[3]);
      b.rect(cx + 27, topY - 2, 9, 2, tr[3]);

      if (c === 1 || c === 3) {
        const px = cx + 22;
        b.style(ST_WIRE);
        b.line(px - 2, topY - 1, px + 1, topY - 5, 1, sl[2]);
        b.line(px + 1, topY - 5, px - 2, topY - 9, 1, sl[3]);
        b.rect(px - 4, topY - 10, 7, 1, sl[4]);
      }

      b.style(ST_TRAIN_BODY);
      const winY = topY + 4;
      const trainLitCol = R.windowLit ? R.windowLit[0] : tr[3];
      for (const dx of [9, 21, 33]) {
        b.rect(cx + dx, topY + 3, 1, carH - 6, tr[1]);
        b.rect(cx + dx + 4, topY + 3, 1, carH - 6, tr[1]);
        b.rect(cx + dx + 1, winY, 3, 4, wd[0]);
        if (mood.activity.trainInteriorEmis > 0) {
          b.style(ST_TRAIN_LIT);
          b.rect(cx + dx + 1, winY + 1, 3, 2, trainLitCol);
          b.style(ST_TRAIN_BODY);
        } else {
          b.rect(cx + dx + 1, winY, 3, 1, wd[2]);
        }
      }
      for (const [wx, ww] of [[3, 5], [15, 5], [27, 5], [39, 4]]) {
        if ((isFront && wx > 37) || (isRear && wx < 4)) continue;
        b.rect(cx + wx, winY, ww, 4, wd[0]);
        b.rect(cx + wx, winY, ww, 1, wd[3]);
        if (mood.activity.trainInteriorEmis > 0) {
          b.style(ST_TRAIN_LIT);
          b.rect(cx + wx + 1, winY + 1, Math.max(2, ww - 2), 2, trainLitCol);
          b.style(ST_TRAIN_BODY);
        } else {
          b.rect(cx + wx + 1, winY + 1, Math.max(2, ww - 2), 1, wd[2]);
        }
      }

      if (!isFront) b.rect(cx + carW, topY + 2, carGap, carH - 5, sl[0]);

      if (isFront) {
        b.rect(cx + carW - 5, topY + 3, 5, 6, wd[0]);
        b.rect(cx + carW - 4, topY + 4, 3, 3, wd[2]);
        b.style(ST_TRAIN_LAMP);
        b.rect(cx + carW - 2, baseY - 5, 2, 2, R.signal[3]);
        if (mood.activity.trainHeadlightIntensity > 0) {
          r.addLight({
            x: cx + carW + 10,
            y: baseY - 3,
            color: hexToLinear(R.signal[3]),
            intensity: mood.activity.trainHeadlightIntensity,
            radius: 40,
            kind: 'point',
            soft: true,
          });
        }
      }

      if (isRear) {
        b.style(ST_TRAIN_BODY);
        b.rect(cx, topY + 3, 4, 6, wd[0]);
        b.style(ST_TRAIN_LAMP);
        b.rect(cx, baseY - 5, 2, 2, R.signal[0]);
      }
    }
  }

  function drawCatenaryWires(r, t) {
    const b = r.batch;
    b.style(ST_WIRE);
    const contactY = railY - 25;
    const topWireY = railY - 38;
    b.rect(0, contactY, worldW, 1, R.steel[1]);
    for (let i = 0; i < state.mastXs.length - 1; i++) {
      const x0 = state.mastXs[i] - 8;
      const x1 = state.mastXs[i + 1] - 8;
      const sway = Math.round(loopWind(x0, t, loopT, 1.0));
      const steps = 8;
      let px = x0, py = topWireY;
      for (let s = 1; s <= steps; s++) {
        const f = s / steps;
        const nx = Math.round(x0 + (x1 - x0) * f);
        const sag = Math.round(Math.sin(f * Math.PI) * (7 + sway * 0.5));
        const ny = topWireY + sag;
        b.line(px, py, nx, ny, 1, R.steel[2]);
        if (s % 2 === 0 && s < steps) b.line(nx, ny, nx, contactY, 1, R.steel[1]);
        px = nx;
        py = ny;
      }
    }
  }

  function drawAmbientMovers(r, t) {
    const camX = r.camera.x;
    const camY = r.camera.y;

    const layerToWorld = (/** @type {string} */ name, /** @type {number} */ lx, /** @type {number} */ ly) => {
      const def = stack.layers.find((/** @type {any} */ l) => l.name === name);
      const p = def ? def.parallax : 1;
      return [Math.round(lx + camX * (1 - p)), Math.round(ly + camY * (1 - p))];
    };

    const skyP = stack.layers.find((/** @type {any} */ l) => l.name === 'sky');
    if (mood.celestial?.birds !== false && skyP) {
      const skySpan = viewW + 160;
      const birdU = cycle(t + 1.5, loopT, 1);
      const flockBaseLx = Math.round(baseCamX * skyP.parallax - 60 + birdU * skySpan);
      const flockBaseLy = Math.round(baseCamY * skyP.parallax + Math.max(18, viewH * 0.16));
      const wingUp = Math.floor(cycle(t, loopT, 24) * 2) === 0;
      const birdOffsets = [[0, 0], [-9, 3], [-17, -3], [-24, 5], [-31, 1]];
      for (let i = 0; i < birdOffsets.length; i++) {
        const [bx, by] = birdOffsets[i];
        const bob = ((i + (wingUp ? 1 : 0)) % 2 === 0) ? 0 : 1;
        const [wx, wy] = layerToWorld('sky', flockBaseLx + bx, flockBaseLy + by + bob);
        r.fx.rect(wx, wy, 2, 2, R.steel[2], 0.80);
        r.fx.rect(wx - 2, wy - (wingUp ? 1 : 0), 2, 1, R.steel[3], 0.72);
        r.fx.rect(wx + 2, wy - (wingUp ? 1 : 0), 2, 1, R.steel[3], 0.72);
      }
    }

    for (const bc of state.beacons) {
      const on = pulse(t, loopT, bc.freq, bc.phase, 0.38);
      if (on > 0.1) {
        const [wx, wy] = layerToWorld(bc.layer, bc.x, bc.y);
        r.fx.rect(wx - 1, wy - 1, 2, 2, R.signal[0], 0.92);
        r.fx.rect(wx - 2, wy - 1, 4, 2, R.signal[0], 0.28);
      }
    }

    for (const g of state.glintsBg3) {
      const tw = pulse(t, loopT, 2, g.phase, 0.22);
      if (tw > 0.1) {
        const [wx, wy] = layerToWorld('bg3', g.x, g.y);
        r.fx.rect(wx, wy, 2, 2, R.cloud[6], 0.72);
      }
    }

    const bg2P = stack.layers.find((/** @type {any} */ l) => l.name === 'bg2');
    if (bg2P) {
      const farSpan = viewW + 260;
      const farU = cycle(t + 2.0, loopT, 1);
      const farLx = Math.round(baseCamX * bg2P.parallax + viewW + 90 - farU * farSpan);
      const [fwx, fwy] = layerToWorld('bg2', farLx, state.farBridgeY - 3);
      r.fx.rect(fwx, fwy, 36, 3, R.train[4], 0.85);
      r.fx.rect(fwx, fwy + 2, 36, 1, R.stripe[2], 0.78);
      r.fx.rect(fwx + 11, fwy, 1, 3, R.steel[2], 0.70);
      r.fx.rect(fwx + 23, fwy, 1, 3, R.steel[2], 0.70);
    }

    for (let v = 0; v < state.steamVentsBg1.length; v++) {
      const vent = state.steamVentsBg1[v];
      steamParticles.each(t, (i, age, _r1, r2) => {
        if (i % state.steamVentsBg1.length !== v) return;
        const driftX = Math.round(age * 8 + Math.sin((age + r2) * 6.283) * 1.4);
        const riseY = Math.round(age * 14);
        const [wx, wy] = layerToWorld('bg1', vent.x + driftX, vent.y - riseY);
        const sz = age > 0.45 ? 3 : 2;
        const a = Math.max(0, (1 - age) * 0.50);
        if (a > 0.08) r.fx.rect(wx, wy, sz, sz, R.cloud[5], a);
      });
    }

    const sigAmber = pulse(t + 1.0, loopT, 1, 0.78, 0.20) > 0.2;
    const b = r.batch;
    b.style(ST_SIGNAL);
    b.rect(state.signalPos[0], state.signalPos[1] + (sigAmber ? 0 : 3), 2, 2, sigAmber ? R.signal[1] : R.signal[2]);
  }

  return {
    drawCommuterTrain,
    drawCatenaryWires,
    drawAmbientMovers,
    getLastTrainBox: () => lastTrainBox,
  };
}
