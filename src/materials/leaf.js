// Procedural leaf atlases: broadleaf, twig clusters, foliage clumps, needle sprays, palm fronds, grass blades.
//
// Stage 1 (Canvas 2D) draws vector layers:
//   L1: R = blade mask, G = veins, B = blurred mask (edge distance), A = woody parts
//   L2: R = exposure within a shoot and contact shadows, G = pigment, BA = surface tilt
//
// The tilt is what a photo-scanned cluster atlas gets for free: every leaf faces its own way
// and is folded along its midrib, so the normal map shades each leaf differently and a flat
// card stops reading as one sheet.
// Stage 2 (GPU) composites albedo+alpha (sRGB), normal (+Y up), ORM and translucency.

import * as THREE from 'three';
import { Rng } from '../core/rng.js';
import { GLSL_NOISE } from './glsl.js';
import { createBakeProgram, dataTexture, hexToLinear } from './gpu.js';
import { leafLayout, leafAspect } from './layout.js';

// clumps share the twig shading path (per-leaf tint gradient)
const KINDS = { broadleaf: 0, needles: 1, fir: 1, frond: 2, blade: 3, twig: 4, clump: 4 };

// How far a card's roughness goes toward 1 because it stands for many leaves or needles turned
// every way. One of them may be glossy; the mass of them, at the size a card is seen, is not: what
// its normal map cannot hold there belongs in the roughness (as when normal maps are mip-mapped),
// or the top of a crown shows one broad pale highlight.
const MASS = { twig: 0.3, needles: 0.3, fir: 0.52, clump: 0.58 };

// ---------------------------------------------------------------------------
// Stage 1: vector layers

function makeCanvas(size, fill = '#000') {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return { c, ctx };
}

/** Maps leaf space (x in [-a/2, a/2], y in [0, 1], y up) into a cell, in canvas pixels. */
function cellMapper(cell, aspect, size) {
  return {
    /** @returns {[number, number]} */
    P: (x, y) => [(cell.u0 + (x / aspect + 0.5) * (cell.u1 - cell.u0)) * size, (cell.v1 - y * (cell.v1 - cell.v0)) * size],
    unit: (cell.v1 - cell.v0) * size, // pixels per leaf-space unit
  };
}

/** Child mapper: translate to (ox, oy), rotate by ang (counter-clockwise), scale by sc. */
/** @param {ReturnType<typeof cellMapper>} map */
function subMapper(map, ox, oy, ang, sc) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return { P: (x, y) => map.P(ox + (x * c - y * s) * sc, oy + (x * s + y * c) * sc), unit: map.unit * sc };
}

const beta = (s, p, q) => {
  const m = p / (p + q);
  const peak = m ** p * (1 - m) ** q;
  return (s ** p * (1 - s) ** q) / peak;
};

const SHAPES = {
  elliptic: (s, q) => beta(s, 0.55, 0.55 * q),
  ovate: (s, q) => beta(s, 0.42, 0.8 * q),
  obovate: (s, q) => beta(s, 0.9, 0.42 * q),
  lanceolate: (s, q) => beta(s, 0.42, 1.05 * q),
  cordate: (s, q) => beta(s, 0.2, 0.85 * q),
  deltoid: (s, q) => (s < 0.24 ? (s / 0.24) ** 0.42 : ((1 - s) / 0.76) ** (0.95 * q)),
};

function taperedStroke(ctx, pts, w0, w1) {
  // filled polygon along a polyline (canvas pixels), width interpolated from w0 to w1
  const left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const w = (w0 + (w1 - w0) * (i / (pts.length - 1))) / 2;
    left.push([pts[i][0] - dy * w, pts[i][1] + dx * w]);
    right.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
  }
  ctx.beginPath();
  ctx.moveTo(...left[0]);
  for (const q of left) ctx.lineTo(...q);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(...right[i]);
  ctx.closePath();
  ctx.fill();
}

function woodStroke(layers, pts, w0, w1) {
  layers.wood.ctx.fillStyle = '#fff';
  taperedStroke(layers.wood.ctx, pts, w0, w1);
}

const byte = (x) => Math.round(Math.min(255, Math.max(0, x)));
const tintColor = (t) => `rgb(${byte(t * 255)},0,0)`;

// Surface slope (x right, y up in the image), ±1 = 45°.
const slopeByte = (x) => byte(128 + x * 127);
function tiltColor(x, y) {
  return `rgb(${slopeByte(x)},${slopeByte(y)},0)`;
}

/** Image-space direction (x right, y up) of a leaf-space vector under a mapper. */
/** @param {ReturnType<typeof cellMapper>} map */
function imageDir(map, x, y) {
  const a = map.P(0, 0), b = map.P(x, y);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / len, -(b[1] - a[1]) / len];
}

/** Register a new opaque shape on top of everything drawn so far. */
/** @param {ReturnType<typeof cellMapper>} map */
function stackShape(layers, path, map, tint, tilt, shadow = 1, exposure = 1) {
  const o = layers.occl.ctx;
  o.save();
  if (shadow > 0) {
    o.shadowColor = `rgba(0,0,0,${0.75 * shadow})`;
    o.shadowBlur = Math.max(2, 0.06 * map.unit);
  }
  o.fillStyle = tintColor(exposure);
  o.fill(path);
  o.restore();
  layers.mask.ctx.fillStyle = '#fff';
  layers.mask.ctx.fill(path);
  layers.tint.ctx.fillStyle = tint;
  layers.tint.ctx.fill(path);
  layers.tilt.ctx.fillStyle = tilt;
  layers.tilt.ctx.fill(path);
  for (const l of [layers.veins, layers.wood]) {
    l.ctx.save();
    l.ctx.fillStyle = '#000';
    l.ctx.fill(path);
    l.ctx.restore();
  }
}

/**
 * One leaf blade with petiole and veins. `tone` shifts its tint: young leaves at shoot tips are
 * lighter. `shadow`: how strongly it shades what lies below it (0: a leaf of the lowest layer).
 * `exposure`: visibility of the sky through the other shoots of this card.
 * `turnX`, `turnY`: slope shared with the other leaves on a curving shoot.
 */
/** @param {ReturnType<typeof cellMapper>} map */
function drawBroadleaf(layers, map, p, aspect, rng, { tone = 0, shadow = 1, exposure = 1, turnX = 0, turnY = 0 } = {}) {
  const pet = p.petiole;
  const bladeLen = 1 - pet - 0.01;
  const q = 0.55 + 0.9 * p.tip;
  const shape = SHAPES[p.shape] || SHAPES.ovate;
  const lobeBulge = p.lobes > 0 ? 1 + p.lobeDepth * 0.25 : 1;
  const hwMax = ((aspect / 2) * 0.96) / lobeBulge;
  const widthK = Math.min(1, (p.width * lobeBulge) / Math.max(aspect - 0.02, 1e-3));
  const bend = rng.signed() * 0.05;
  const asym = rng.signed() * 0.06;
  const lobePhase = rng.range(-0.08, 0.08);
  const lobeJitter = Array.from({ length: 12 }, () => 1 + rng.signed() * 0.25);
  const toothPhase = rng.next();
  // Outline steps by the blade's size on the canvas.
  const N = Math.min(200, Math.max(40, 20 * Math.round((map.unit * bladeLen) / 20)));

  const yAt = (s) => pet + s * bladeLen;
  const cx = (s) => bend * s * s;
  const hw = (s, side) => {
    let f = shape(Math.min(Math.max(s, 0), 1), q);
    if (p.lobes > 0) {
      const k = p.lobes * s + lobePhase;
      const lobe = Math.abs(Math.sin(Math.PI * k)) ** 0.6;
      const taper = Math.sin(Math.PI * Math.min(1, s * 1.1)) ** 0.5;
      const depth = p.lobeDepth * lobeJitter[Math.max(0, Math.floor(k)) % 12];
      f *= 1 - Math.min(0.95, depth * taper * (1 - lobe) * 1.15);
    }
    if (p.serration > 0) {
      const saw = (s * p.teeth + toothPhase + (side > 0 ? 0 : 0.37)) % 1;
      f *= 1 - p.serration * 0.07 * saw * Math.min(1, s * 6);
    }
    return Math.max(0, f) * hwMax * widthK * (1 + side * asym);
  };

  const outline = new Path2D(), left = new Path2D();
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const P = map.P(cx(s) + hw(s, 1), yAt(s));
    if (i === 0) outline.moveTo(...P);
    else outline.lineTo(...P);
  }
  for (let i = N; i >= 0; i--) {
    const s = i / N;
    const pt = map.P(cx(s) - hw(s, -1), yAt(s));
    outline.lineTo(...pt);
    if (i === N) left.moveTo(...pt);
    else left.lineTo(...pt);
  }
  outline.closePath();
  for (let i = 0; i <= N; i += 20) left.lineTo(...map.P(cx(i / N), yAt(i / N)));
  left.closePath();
  // each leaf rolls and pitches a little, and its halves fold up from the midrib; the stream is
  // forked so the leaf shapes drawn after this one stay as they were
  const tr = rng.fork(7001, layers.shapes++);
  const ax = imageDir(map, 1, 0), ay = imageDir(map, 0, 1);
  const k = p.leafTilt ?? 1;
  const roll = tr.signed() * 0.63 * k, pitch = tr.signed() * 0.42 * k, fold = (0.17 + tr.next() * 0.21) * k;
  // Cup the two halves around the vein at the petiole. At the tip both turn down.
  const from = map.P(0, pet), to = map.P(cx(1), yAt(1));
  const slope = (side) => {
    const g = layers.tilt.ctx.createLinearGradient(...from, ...to);
    const stop = (t, x, y) => g.addColorStop(t, tiltColor(
      ax[0] * x + ay[0] * y + turnX * k,
      ax[1] * x + ay[1] * y + turnY * k,
    ));
    stop(0, roll - side * fold, pitch - 0.24 * k);
    stop(0.6, roll - side * fold, pitch);
    stop(1, roll - side * fold * 0.35, pitch + 0.44 * k);
    return g;
  };
  const own = 0.5 + (rng.next() - 0.5) * (p.kind === 'clump' ? 0.32 : 0.7);
  const tint = layers.tint.ctx.createLinearGradient(...from, ...to);
  tint.addColorStop(0, tintColor(own + tone - 0.14));
  tint.addColorStop(1, tintColor(own + tone + 0.16));
  stackShape(layers, outline, map, tint, slope(1), shadow, exposure);
  layers.tilt.ctx.fillStyle = slope(-1);
  layers.tilt.ctx.fill(left);

  // petiole
  const w = layers.wood.ctx;
  w.strokeStyle = '#fff';
  w.lineWidth = Math.max(1, 0.016 * map.unit);
  w.beginPath();
  w.moveTo(...map.P(0, 0.005));
  w.lineTo(...map.P(cx(0), pet + 0.02));
  w.stroke();

  // veins, clipped to the blade
  const v = layers.veins.ctx;
  v.save();
  v.clip(outline);
  v.strokeStyle = '#fff';
  const polyline = (pts) => {
    v.beginPath();
    pts.forEach((pt, k) => (k === 0 ? v.moveTo(...map.P(...pt)) : v.lineTo(...map.P(...pt))));
    v.stroke();
  };
  const midW = 0.014 * map.unit;
  for (let k = 0; k < 4; k++) {
    const s0 = k / 4, s1 = (k + 1) / 4;
    v.globalAlpha = 0.95 * p.veinStrength + 0.05;
    v.lineWidth = Math.max(1, midW * (1 - s0 * 0.75));
    polyline(Array.from({ length: 13 }, (_, i) => {
      const s = s0 + ((s1 - s0) * i) / 12;
      return [cx(s), yAt(s)];
    }));
  }
  const cot = 1 / Math.tan((p.veinAngle * Math.PI) / 180);
  // (the leaves of a bough's lowest layer lie under the others: their midrib is enough)
  const pairs = shadow <= 0 ? 0 : p.lobes > 0 ? p.lobes : p.veins;
  for (let k = 0; k < pairs; k++) {
    for (const side of [1, -1]) {
      let sEnd, sStart;
      if (p.lobes > 0) {
        sEnd = Math.min(0.97, (k + 0.5) / p.lobes + lobePhase);
        sStart = Math.max(0.02, sEnd - (hw(sEnd, side) * cot * 0.9) / bladeLen);
      } else {
        sStart = 0.04 + (0.86 * (k + 0.5 + (side < 0 ? 0.25 : 0) + rng.signed() * 0.12)) / pairs;
        sEnd = Math.min(0.985, sStart + (hw(sStart, side) * cot * 1.15) / bladeLen);
      }
      const x0 = cx(sStart), y0 = yAt(sStart);
      const x2 = cx(sEnd) + side * hw(sEnd, side) * 0.94, y2 = yAt(sEnd);
      const x1 = x0 + side * hw(sStart, side) * 0.55, y1 = y0 + (y2 - y0) * 0.3;
      const base = 0.009 * map.unit * (1 - sStart * 0.5);
      v.globalAlpha = 0.85 * p.veinStrength;
      for (let part = 0; part < 3; part++) {
        const ta = part / 3, tb = (part + 1) / 3;
        v.lineWidth = Math.max(0.8, base * (1 - ta * 0.7));
        polyline(Array.from({ length: 9 }, (_, i) => {
          const t = ta + ((tb - ta) * i) / 8;
          return [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * x1 + t * t * x2, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * y1 + t * t * y2];
        }));
      }
    }
  }
  v.restore();
  v.globalAlpha = 1;
}

/** A twig carrying several leaves: the cluster cards real-time trees are built from. */
/** @param {ReturnType<typeof cellMapper>} map */
function drawTwig(layers, map, p, aspect, rng) {
  const leafAsp = leafAspect({ ...p, kind: 'broadleaf' });
  const spread = (p.twigSpread * Math.PI) / 180;
  const L = p.leafScale;
  const top = Math.max(0.2, 0.97 - L * 0.95);
  const curve = p.twigCurve * 0.12;
  const stemAt = (t) => [curve * Math.sin(t * Math.PI * 0.5) * (1 - t * 0.3), 0.01 + t * top];
  // stem direction as a counter-clockwise angle from +y
  const stemDir = (t) => {
    const a = stemAt(Math.max(0, t - 0.01)), b = stemAt(Math.min(1, t + 0.01));
    return -Math.atan2(b[0] - a[0], b[1] - a[1]);
  };
  woodStroke(layers, Array.from({ length: 21 }, (_, i) => map.P(...stemAt(i / 20))), (0.01 + 0.02 * p.twigWidth) * map.unit, 0.004 * map.unit);

  const leaves = [];
  const n = Math.max(1, p.twigLeaves);
  const variation = p.twigIrregularity ?? 0;
  const pattern = rng.fork(413);
  const phase = pattern.range(0, Math.PI * 2);
  const frequency = 2 * Math.PI * (2 + pattern.int(2));
  for (let i = 0; i < n - 1; i++) {
    const u = (i + 0.5) / (n - 1);
    // This warp gathers leaves into groups while preserving their order and both ends of the shoot.
    const offset = (Math.sin(phase + u * frequency) - Math.sin(phase)) / frequency;
    const t = 0.1 + 0.9 * (u + variation * offset) ** 0.85;
    const side = i % 2 === 0 ? 1 : -1;
    const size = L * (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12))) * (0.9 + rng.next() * 0.2);
    const [x, y] = stemAt(t);
    leaves.push({ x, y, size, ang: stemDir(t) + side * (spread + rng.signed() * (0.18 + 0.32 * variation)), order: t + rng.signed() * 0.15 });
  }
  for (let k = 0; k < p.sideTwigs; k++) {
    const t = 0.2 + (0.5 * (k + 0.5)) / p.sideTwigs;
    const side = k % 2 === 0 ? -1 : 1;
    const [ox, oy] = stemAt(t);
    const a = stemDir(t) + side * (0.7 + rng.signed() * 0.15);
    const len = top * (1 - t) * 0.6 * (1 - variation * pattern.range(0.12, 0.65));
    const ex = ox - Math.sin(a) * len, ey = oy + Math.cos(a) * len;
    woodStroke(layers, [map.P(ox, oy), map.P((ox + ex) / 2, (oy + ey) / 2), map.P(ex, ey)], 0.012 * map.unit, 0.004 * map.unit);
    for (let j = 0; j < 3; j++) {
      const f = 0.4 + j * 0.3;
      const ang = j === 2 ? a : a + (j % 2 ? 1 : -1) * spread * 0.9;
      leaves.push({ x: ox + (ex - ox) * f, y: oy + (ey - oy) * f, size: L * 0.6, ang, order: rng.next() });
    }
  }
  const [tx, ty] = stemAt(1);
  leaves.push({ x: tx, y: ty, size: L * 0.95, ang: stemDir(1) + rng.signed() * 0.1, order: 2 });

  leaves.sort((a, b) => a.order - b.order);
  for (const lf of leaves) {
    const tip = Math.min(1, Math.max(0, lf.order));
    drawBroadleaf(layers, subMapper(map, lf.x, lf.y, lf.ang, lf.size), p, leafAsp, rng,
      { tone: (tip - 0.5) * 0.22, exposure: 0.84 + tip * 0.16 });
  }
}

/**
 * A leafy bough: one card stands in for a whole sub-branch, which is how low-poly crowns stay
 * closed with a few hundred quads. Built like the bough photos such cards are cut from: narrow
 * where it leaves the branch, widest past its middle, a leader with alternating side shoots that
 * fork once more, leaves sitting alternately along every shoot. Below the shoots lies a closed
 * layer of older, shaded leaves (clumpFill): a bough is a mass of leaves with a lobed rim, not a
 * lace one sees through. Seen from afar, a crown of such cards is calm: what shows through the
 * gaps of a lace is the dark inside of the crown, a speckle on every card.
 */
/** @param {ReturnType<typeof cellMapper>} map */
function drawClump(layers, map, p, aspect, rng) {
  const leafAsp = leafAspect({ ...p, kind: 'broadleaf' });
  const L = p.clumpLeafSize;
  const half = aspect / 2 - L * 0.5;
  const y0 = 0.02, y1 = 0.985 - L * 0.5, peak = 0.5;
  // the bough's outline: its half width at height y, with a few lobes where shoots end
  const lobe = Array.from({ length: 4 }, (_, k) => ({ f: 2.2 + k * 1.9 + rng.next(), a: rng.range(0.03, 0.09), ph: rng.range(0, 6.28) }));
  const widthAt = (y, side) => {
    const t = (y - y0) / (y1 - y0);
    if (t <= 0 || t >= 1) return 0;
    const w = t < peak ? (t / peak) ** 0.55 : Math.sqrt(Math.max(0, 1 - ((t - peak) / (1 - peak)) ** 2));
    let k = 1;
    for (const l of lobe) k += l.a * Math.sin(l.f * t * 6.28 + l.ph + side * 1.7);
    return half * w * Math.min(1, k);
  };
  const inside = (x, y, shrink = 0) => Math.abs(x) < widthAt(y, x < 0 ? -1 : 1) - shrink;
  // how far a ray from (x, y) along (dx, dy) can run inside the outline
  const reach = (x, y, dx, dy) => {
    let d = 0;
    while (d < 1.2 && inside(x + dx * (d + 0.02), y + dy * (d + 0.02))) d += 0.02;
    return d;
  };

  // a shoot: polyline from (x, y) heading at `ang` (clockwise from up), bending as it grows
  const shoots = [];
  const shoot = (x, y, ang, len, level) => {
    const bend = rng.signed() * 0.4;
    const pts = [[x, y]], dirs = [ang];
    for (let i = 1; i <= 8; i++) {
      const a = ang + bend * (i / 8);
      const q = pts[i - 1];
      pts.push([q[0] + Math.sin(a) * (len / 8), q[1] + Math.cos(a) * (len / 8)]);
      dirs.push(a);
    }
    const at = (t) => {
      const f = Math.min(7.999, Math.max(0, t * 8)), k = Math.floor(f), u = f - k;
      return { x: pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u, y: pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u, ang: dirs[k] + (dirs[k + 1] - dirs[k]) * u };
    };
    const sh = { pts, at, len, level, rank: rng.next() };
    shoots.push(sh);
    return sh;
  };
  const laterals = (parent, count, from, to, spread, lenK) => {
    const out = [];
    for (let k = 0; k < count; k++) {
      const o = parent.at(from + ((to - from) * (k + 0.5 + rng.signed() * 0.25)) / count);
      const a = o.ang + (k % 2 ? 1 : -1) * (spread + rng.signed() * 0.22);
      const room = reach(o.x, o.y, Math.sin(a), Math.cos(a));
      const len = Math.min(room * rng.range(0.5, 1) ** 0.7, parent.len * lenK);
      if (len > L * 0.6) out.push(shoot(o.x, o.y, a, len, parent.level + 1));
    }
    return out;
  };
  const lead0 = rng.signed() * 0.1;
  const leader = shoot(0, 0.006, lead0, reach(0, 0.03, Math.sin(lead0), Math.cos(lead0)) * rng.range(0.92, 1), 0);
  for (const side of laterals(leader, 9, 0.12, 0.92, 0.82, 0.75)) laterals(side, 3, 0.25, 0.9, 0.75, 0.62);

  const width = [(0.016 + 0.02 * p.twigWidth), (0.008 + 0.012 * p.twigWidth), (0.005 + 0.007 * p.twigWidth)];
  for (const sh of shoots) woodStroke(layers, sh.pts.map((q) => map.P(q[0], q[1])), width[sh.level] * map.unit, 0.003 * map.unit);

  const leaves = [];
  // The closed layer below: older, shaded leaves round every shoot, thinning out toward its tip.
  // Where shoots lie close the layer is closed; between the ends of the shoots it stays open, so
  // the bough's rim is notched as a real one's, not a clean oval.
  const fill = p.clumpFill ?? 0.8;
  if (fill > 0) {
    const step = L * (1.25 - 0.6 * fill);
    // how deep a point lies in the mass: 1 on a shoot, 0 at the reach of its leaves
    const depth = (x, y) => {
      let best = 0;
      for (const sh of shoots) {
        for (let k = 0; k <= 8; k++) {
          const q = sh.pts[k];
          // (the mass hugs the inner part of a shoot: its tip carries its own leaves only)
          const r = L * (sh.level === 0 ? 1.5 : 1.25) * (1 - 0.75 * (k / 8) ** 1.5);
          best = Math.max(best, 1 - Math.hypot(x - q[0], y - q[1]) / r);
        }
      }
      return best;
    };
    for (let row = 0, y = y0 + L * 0.4; y < y1; y += step * 0.86, row++) {
      const w = half + step;
      for (let x = -w + (row % 2) * step * 0.5; x < w; x += step) {
        const px = x + rng.signed() * step * 0.35, py = y + rng.signed() * step * 0.35;
        const jitter = rng.signed() * 0.55, size = L * (0.8 + rng.next() * 0.4), keep = rng.next();
        const d = depth(px, py);
        if (d <= 0 || keep > d * 4) continue;
        const ang = Math.atan2(px, Math.max(0.05, py - 0.12) * 0.8) + jitter;
        // anchored so the blade's middle lies on the point
        leaves.push({ x: px - Math.sin(ang) * size * 0.5, y: py - Math.cos(ang) * size * 0.5, size, ang: -ang, order: -1 + rng.next() * 0.5, tone: -0.16 + rng.signed() * 0.05, shadow: 0 });
      }
    }
  }
  // leaves along the shoots, shared out by shoot length
  const total = shoots.reduce((a, sh) => a + sh.len, 0);
  const n = Math.max(1, p.clumpLeaves);
  for (const sh of shoots) {
    const m = Math.max(2, Math.round((n * sh.len) / total));
    for (let j = 0; j < m; j++) {
      const tip = j === m - 1;
      const t = tip ? 1 : Math.min(0.97, (j + 0.55 + rng.signed() * 0.3) / (m - 0.6));
      if (sh.level === 0 && t < 0.12) continue; // the bare foot of the bough
      const o = sh.at(t);
      const ang = o.ang + (tip ? rng.signed() * 0.25 : (j % 2 ? 1 : -1) * (0.78 + rng.signed() * 0.3));
      const size = L * (0.82 + rng.next() * 0.4) * (1.08 - 0.3 * t);
      // Older leaves sit below the fresh tips. The colour shared by a shoot
      // survives mipmapping when individual leaves disappear.
      const tone = (t - 0.45) * 0.3 + (sh.level - 1) * 0.06 + (sh.rank - 0.5) * 0.22;
      // The shoot arches as a whole. Its leaves turn towards its end,
      // so their normals still give the shoot volume when filtered together.
      const turn = (t - 0.35) * 0.58;
      leaves.push({ x: o.x, y: o.y, size, ang: -ang, order: sh.rank + sh.level * 0.35 + t * 0.4, tone, shadow: 1,
        turnX: Math.sin(o.ang) * turn, turnY: Math.cos(o.ang) * turn });
    }
  }
  leaves.sort((a, b) => a.order - b.order);
  // The order of the shoots also gives their depth. The entire lower
  // layer sees less sky, even between contact shadows.
  for (const lf of leaves) {
    const exposure = lf.order < 0 ? 0.59 : Math.min(1, 0.74 + 0.2 * lf.order);
    drawBroadleaf(layers, subMapper(map, lf.x, lf.y, lf.ang, lf.size), p, leafAsp, rng, { ...lf, exposure });
  }
}

// Narrowest needle drawn, in texels, and the spacing of the needles on one side of a twig, in
// mean needle widths, measured across the needles: 1.6 leaves 0.6 of a width of air.
const NEEDLE_MIN_PX = 1.5;
const NEEDLE_GAP = 1.6;

/** @param {ReturnType<typeof cellMapper>} map */
function drawNeedleShoot(layers, map, p, rng, origin, dir, length, scale, depth) {
  const bend = rng.signed() * 0.08;
  const nx = -dir[1], ny = dir[0];
  const twig = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const off = bend * t * t * length;
    twig.push([origin[0] + dir[0] * length * t + nx * off, origin[1] + dir[1] * length * t + ny * off]);
  }
  const toPx = (q) => map.P(q[0], q[1]);
  woodStroke(layers, twig.map(toPx), (0.012 + 0.018 * p.twigWidth) * map.unit * scale, 0.004 * map.unit * scale);

  const ang = (p.needleAngle * Math.PI) / 180;
  // fir needles are flat and blunt; spruce and pine needles taper to a point
  const tipW = p.kind === 'fir' ? 0.55 : 0.15;
  // Needles are counted per texel, not per shoot. Counted per shoot, a shoot drawn small (each
  // lateral of a fir bough) gets as many needles as one filling the card, they merge into a solid
  // sheet, and the needles on it read as the veins of a leaf. Each needle stays at least
  // NEEDLE_MIN_PX wide, and the needles on one side of a twig keep air between them.
  const width = Math.max(NEEDLE_MIN_PX, (0.008 + 0.016 * p.needleWidth) * map.unit * scale);
  const across = 2 * length * map.unit * Math.max(0.35, Math.sin(ang)); // both sides, across the needles
  const room = across / (NEEDLE_GAP * width * (1 + tipW) * 0.5);
  const count = Math.max(6, Math.round(Math.min(p.needleDensity * 170 * length * scale + 8, room)));
  const tr = rng.fork(7002, layers.shapes++);
  for (let i = 0; i < count; i++) {
    const t = Math.min(1, (i + rng.next() * 0.8) / count);
    const k = Math.min(15, Math.floor(t * 16));
    const f = t * 16 - k;
    const base = [twig[k][0] + (twig[k + 1][0] - twig[k][0]) * f, twig[k][1] + (twig[k + 1][1] - twig[k][1]) * f];
    const front = rng.next() < 0.3;
    const side = i % 2 === 0 ? 1 : -1;
    const a = front ? rng.signed() * 0.35 : side * (ang + rng.signed() * 0.14);
    const ca = Math.cos(a), sa = Math.sin(a);
    const d = [dir[0] * ca - dir[1] * sa, dir[0] * sa + dir[1] * ca];
    let L = p.needleLength * scale * (0.85 + 0.3 * rng.next()) * (1 - 0.45 * t * t) * (0.55 + 0.45 * Math.min(1, t * 6));
    if (front) L *= 0.45;
    const curve = p.needleCurve * L * 0.25 * side;
    const pts = [];
    for (let j = 0; j <= 6; j++) {
      const s = j / 6;
      pts.push(toPx([base[0] + d[0] * L * s - d[1] * curve * s * s, base[1] + d[1] * L * s + d[0] * curve * s * s]));
    }
    const w = width;
    layers.mask.ctx.fillStyle = '#fff';
    taperedStroke(layers.mask.ctx, pts, w, w * tipW);
    layers.veins.ctx.fillStyle = 'rgba(255,255,255,0.8)';
    taperedStroke(layers.veins.ctx, pts, w * 0.4, w * 0.05);
    const tint = rng.next();
    // The shaded base and fresh tips repeat on each shoot within a fir bough.
    // Most needles are only two texels across. Store their roll alongside the
    // pigment so it survives across the whole needle without a second stroke.
    const [x, y] = imageDir(map, d[0], d[1]);
    const roll = tr.signed() * 0.65, pitch = front ? -0.46 : tr.signed() * 0.28;
    const sx = slopeByte(x * pitch - y * roll), sy = slopeByte(y * pitch + x * roll);
    const value = 0.5 + (p.tintShootTips ? (t - 0.5) * 0.62 : 0) + (tint - 0.5) * 0.43;
    const ramp = layers.tint.ctx.createLinearGradient(...pts[0], ...pts[pts.length - 1]);
    ramp.addColorStop(0, `rgb(${byte((value - 0.28) * 255)},${sx},${sy})`);
    ramp.addColorStop(1, `rgb(${byte((value + 0.28) * 255)},${sx},${sy})`);
    layers.tint.ctx.fillStyle = ramp;
    taperedStroke(layers.tint.ctx, pts, w, w * tipW);
  }

  if (depth === 0 && p.sideShoots > 0) {
    for (let k = 0; k < p.sideShoots; k++) {
      const t = 0.15 + (0.6 * (k + 0.5)) / p.sideShoots + rng.signed() * 0.04;
      const idx = Math.min(16, Math.round(t * 16));
      const side = k % 2 === 0 ? 1 : -1;
      const a = side * (0.6 + rng.signed() * 0.12);
      const d = [dir[0] * Math.cos(a) - dir[1] * Math.sin(a), dir[0] * Math.sin(a) + dir[1] * Math.cos(a)];
      drawNeedleShoot(layers, map, p, rng, twig[idx], d, length * (1 - t) * 0.65, scale * 0.75, 1);
    }
  }
}

/** @param {ReturnType<typeof cellMapper>} map */
function drawNeedles(layers, map, p, aspect, rng) {
  drawNeedleShoot(layers, map, p, rng, [0, 0.01], [0, 1], 0.97, 1, 0);
}

/** A whole bough on one card. Each lateral carries several shorter, needle-covered shoots. */
function drawFirBough(layers, map, p, aspect, rng) {
  const bend = rng.signed() * 0.045;
  const stemX = (y) => bend * y * y;
  const stem = Array.from({ length: 13 }, (_, i) => {
    const y = 0.01 + 0.94 * i / 12;
    return map.P(stemX(y), y);
  });
  woodStroke(layers, stem, map.unit * (0.012 + 0.012 * p.twigWidth), map.unit * 0.003);
  const lateralParams = { ...p, sideShoots: 3 };
  for (let i = 0; i < p.sideShoots; i++) {
    for (const side of [-1, 1]) {
      const y = 0.08 + 0.73 * (i + rng.range(0, 0.45)) / p.sideShoots;
      const length = (0.48 - 0.36 * y) * rng.range(0.88, 1.05);
      const angle = side * rng.range(0.74, 1.02);
      const lateral = subMapper(map, stemX(y), y, angle, length);
      drawNeedleShoot(layers, lateral, lateralParams, rng, [0, 0], [0, 1], 0.96, 1, 0);
    }
  }
  // A continuous line of shorter shoots fills the middle and tapers into the terminal bud.
  for (let i = 0; i < 4; i++) {
    const y = 0.08 + 0.21 * i;
    const shoot = subMapper(map, stemX(y), y, rng.signed() * 0.1, 0.25);
    drawNeedleShoot(layers, shoot, p, rng, [0, 0], [0, 1], 1, 1, 1);
  }
}

/** @param {ReturnType<typeof cellMapper>} map */
function drawFrond(layers, map, p, aspect, rng) {
  const toPx = (q) => map.P(q[0], q[1]);
  const rachis = [];
  const bend = rng.signed() * 0.02;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    rachis.push([bend * t * t, 0.005 + t * 0.985]);
  }
  woodStroke(layers, rachis.map(toPx), 0.022 * map.unit, 0.004 * map.unit);

  const n = p.leaflets;
  const ang = (p.leafletAngle * Math.PI) / 180;
  const half = (aspect / 2) * 0.97;
  for (let i = 0; i < n; i++) {
    const s = 0.05 + (0.93 * i) / (n - 1);
    const profile = Math.sin(Math.PI * Math.min(1, s ** 0.85)) ** 0.55 * 0.92 + 0.08;
    for (const side of [1, -1]) {
      if (rng.next() < p.gaps * 0.25) continue;
      const sJ = Math.min(0.995, s + rng.signed() * 0.004 + (side < 0 ? 0.006 : 0));
      const base = [bend * sJ * sJ, 0.005 + sJ * 0.985];
      const a = ang + rng.signed() * 0.05;
      let L = (half / Math.sin(a)) * profile;
      if (rng.next() < p.gaps * 0.3) L *= rng.range(0.45, 0.85);
      const droop = p.leafletDroop * L * 0.35;
      const w = Math.max(0.004, (0.985 / n) * 2.2 * p.leafletWidth);
      const center = [];
      for (let j = 0; j <= 10; j++) {
        const t = j / 10;
        center.push([base[0] + side * Math.sin(a) * L * t, base[1] + Math.cos(a) * L * t - droop * t * t]);
      }
      const widthAt = (t) => w * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.05)) ** 0.6 * (1 - t * 0.35);
      const outline = new Path2D();
      center.forEach((c, j) => {
        const P = toPx([c[0], c[1] + widthAt(j / 10) * 0.5]);
        if (j === 0) outline.moveTo(...P);
        else outline.lineTo(...P);
      });
      for (let j = 10; j >= 0; j--) outline.lineTo(...toPx([center[j][0], center[j][1] - widthAt(j / 10) * 0.5]));
      outline.closePath();
      // a frond is V-shaped: the leaflets of each side rise away from the rachis
      const lift = 0.3 + rng.fork(7003, i, side).next() * 0.2;
      stackShape(layers, outline, map, tintColor(0.3 + rng.next() * 0.4), tiltColor(-side * lift, 0), 0.5);
      const v = layers.veins.ctx;
      v.globalAlpha = 0.7;
      v.strokeStyle = '#fff';
      v.lineWidth = Math.max(0.8, w * 0.12 * map.unit);
      v.beginPath();
      center.forEach((q, k) => (k === 0 ? v.moveTo(...toPx(q)) : v.lineTo(...toPx(q))));
      v.stroke();
      v.globalAlpha = 1;
    }
  }
}

/** @param {ReturnType<typeof cellMapper>} map */
function drawBlades(layers, map, p, aspect, rng) {
  const toPx = (q) => map.P(q[0], q[1]);
  const n = Math.max(1, p.blades);
  for (let b = 0; b < n; b++) {
    const single = n === 1;
    const half = single ? (aspect / 2) * 0.96 : aspect * (0.07 + 0.03 * rng.next());
    const x0 = single ? 0 : rng.signed() * aspect * 0.25;
    const height = single ? 0.985 : rng.range(0.55, 0.98);
    const lean = single ? 0 : rng.signed() * aspect * 0.35;
    const center = [];
    for (let j = 0; j <= 20; j++) {
      const t = j / 20;
      center.push([x0 + lean * t * t, 0.005 + t * height]);
    }
    const hw = (t) => half * (1 - p.bladeTaper * t ** 2.2) * Math.min(1, ((1 - t) / 0.14) ** 0.75);
    const outline = new Path2D();
    center.forEach((c, j) => {
      const P = toPx([c[0] + hw(j / 20), c[1]]);
      if (j === 0) outline.moveTo(...P);
      else outline.lineTo(...P);
    });
    for (let j = 20; j >= 0; j--) outline.lineTo(...toPx([center[j][0] - hw(j / 20), center[j][1]]));
    outline.closePath();
    stackShape(layers, outline, map, tintColor(0.3 + rng.next() * 0.4), tiltColor(0, 0), 0.4);
    const v = layers.veins.ctx;
    v.globalAlpha = 0.6;
    v.strokeStyle = '#fff';
    v.lineWidth = Math.max(0.8, half * 0.18 * map.unit);
    v.beginPath();
    center.forEach((q, k) => (k === 0 ? v.moveTo(...toPx(q)) : v.lineTo(...toPx(q))));
    v.stroke();
    v.globalAlpha = 1;
  }
}

const DRAW = { broadleaf: drawBroadleaf, twig: drawTwig, clump: drawClump, needles: drawNeedles, fir: drawFirBough, frond: drawFrond, blade: drawBlades };

/** Separable box blur (3 passes ≈ gaussian) on a single 8-bit channel. */
function blurChannel(src, size, radius) {
  const a = new Float32Array(src);
  const b = new Float32Array(size * size);
  const r = Math.max(1, Math.round(radius));
  const norm = 1 / (2 * r + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += a[row + Math.min(size - 1, Math.max(0, x))];
      for (let x = 0; x < size; x++) {
        b[row + x] = acc * norm;
        acc += a[row + Math.min(size - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < size; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += b[Math.min(size - 1, Math.max(0, y)) * size + x];
      for (let y = 0; y < size; y++) {
        a[y * size + x] = acc * norm;
        acc += b[Math.min(size - 1, y + r + 1) * size + x] - b[Math.max(0, y - r) * size + x];
      }
    }
  }
  return a;
}

function drawLayers(p, size) {
  const layout = leafLayout(p);
  const needles = KINDS[p.kind] === 1;
  const canvases = {
    mask: makeCanvas(size),
    veins: makeCanvas(size),
    wood: makeCanvas(size),
    occl: makeCanvas(size, '#fff'),
    tint: makeCanvas(size, '#808080'),
    ...(needles ? {} : { tilt: makeCanvas(size, tiltColor(0, 0)) }),
  };
  const layers = { ...canvases, shapes: 0 }; // shapes: running index of the leaves drawn
  const draw = DRAW[p.kind] || drawBroadleaf;
  layout.cells.forEach((cell, k) => {
    const map = cellMapper(cell, layout.aspect, size);
    const rng = new Rng((p.seed * 1013 + k * 7919 + 1) >>> 0);
    const variant = { ...p };
    if (p.kind === 'broadleaf' || p.kind === 'twig' || p.kind === 'clump') variant.width = p.width * (1 + rng.signed() * 0.05);
    // keep each variant inside its own cell
    const x0 = cell.u0 * size - 1, y0 = cell.v0 * size - 1;
    const w = (cell.u1 - cell.u0) * size + 2, h = (cell.v1 - cell.v0) * size + 2;
    for (const l of Object.values(canvases)) {
      l.ctx.save();
      l.ctx.beginPath();
      l.ctx.rect(x0, y0, w, h);
      l.ctx.clip();
    }
    draw(layers, map, variant, layout.aspect, rng);
    for (const l of Object.values(canvases)) l.ctx.restore();
  });

  const get = (l) => l.ctx.getImageData(0, 0, size, size).data;
  const m = get(layers.mask), v = get(layers.veins), w = get(layers.wood), o = get(layers.occl), t = get(layers.tint);
  const n = size * size;
  const maskCh = new Uint8Array(n);
  for (let i = 0; i < n; i++) maskCh[i] = m[i * 4];
  const blurred = blurChannel(maskCh, size, size / 160);
  // A soft crease along the midrib. For thin needles read tint.gb directly;
  // even a one-pixel blur would lose most of their roll.
  const tl = needles ? null : get(layers.tilt);
  const tilt = tl && [0, 1].map((ch) => {
    for (let i = 0; i < n; i++) maskCh[i] = tl[i * 4 + ch];
    return blurChannel(maskCh, size, size / 420);
  });
  const l1 = new Uint8Array(n * 4);
  const l2 = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    l1[i * 4] = m[i * 4];
    l1[i * 4 + 1] = v[i * 4];
    l1[i * 4 + 2] = Math.min(255, blurred[i]);
    l1[i * 4 + 3] = w[i * 4];
    l2[i * 4] = o[i * 4];
    l2[i * 4 + 1] = t[i * 4];
    l2[i * 4 + 2] = tilt ? Math.round(tilt[0][i]) : t[i * 4 + 1];
    l2[i * 4 + 3] = tilt ? Math.round(tilt[1][i]) : t[i * 4 + 2];
  }
  return { l1, l2, layout };
}

// ---------------------------------------------------------------------------
// Stage 2: GPU composite

const COMMON = /* glsl */ `
${GLSL_NOISE}
uniform sampler2D uLayers;
uniform sampler2D uLayers2;
uniform int uKind;
uniform uint uSeed;
uniform float uDryness;
`;

// heavy procedural work, once per pixel -> half-float target
const DATA_FRAG = /* glsl */ `
${COMMON}
float tertiary(vec2 uv) {
  float freq = uKind == 4 ? 110.0 : 48.0;
  vec4 v = pvoronoi(uv * freq, ivec2(int(freq)), uSeed + 3U, 0.9);
  return 1.0 - smoothstep(0.0, 0.07, v.x);
}

vec4 bake(vec2 uv) {
  vec4 L = textureLod(uLayers, uv, 0.0);
  vec4 L2 = textureLod(uLayers2, uv, 0.0);
  float dome = sqrt(L.b);
  float stack = (L2.r - 1.0) * 0.25; // lower leaves sit below the ones covering them
  float tert = tertiary(uv) * L.r;
  float h;
  if (uKind == 1) h = dome * 0.3 + L.g * 0.25 + L.a * (1.0 - L.r) * 0.48;
  else if (uKind == 3) h = dome * 0.35 + L.g * 0.45 + L.a * 0.6 + stack;
  else {
    float pucker = pnoise(uv * 64.0, ivec2(64), uSeed + 9U) * 0.05;
    h = dome * 0.45 - L.g * 0.35 - tert * 0.05 + pucker * L.r + L.a * 0.5 * (1.0 - L.r) + stack;
  }
  float edge = 1.0 - smoothstep(0.12, 0.55, L.b);
  float dn = pfbm(uv, ivec2(5), 5, uSeed + 23U) * 0.5 + 0.5;
  vec4 sp = pvoronoi(uv * 22.0, ivec2(22), uSeed + 29U, 1.0);
  float spot = (1.0 - smoothstep(0.0, 0.05 + 0.1 * sp.y, length(sp.zw))) * step(1.0 - uDryness * 0.35, sp.y);
  // Damage on a shoot follows the exposed margins and the older leaves.
  // A single round spot at atlas scale could otherwise span several leaves.
  if (uKind == 4 || uKind == 1) {
    float damage = 0.42 * edge + 0.32 * (1.0 - L2.g) + 0.42 * dn + 0.16 * spot;
    float dry = smoothstep(1.06 - uDryness, 1.28 - uDryness, damage) * L.r * min(1.0, uDryness * 8.0);
    return vec4(h, tert, dry, dn);
  }
  float dry = clamp(smoothstep(1.0 - uDryness, 1.25 - uDryness, edge * 0.75 + dn * 0.55) + spot, 0.0, 1.0) * step(0.001, uDryness);
  return vec4(h, tert, dry, dn);
}
`;

const SHADE_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D uData;
uniform int uOutput; // 0 albedo, 1 normal, 2 orm, 3 translucency
uniform vec4 uCells[4];
uniform int uCellCount;
uniform vec3 uBase, uTip, uVein;
uniform float uVariation, uRoughness, uNormalStrength, uTranslucency;
uniform bool uTintShootTips;
uniform float uMass;

float leafY(vec2 uv, out float cellRnd) {
  for (int i = 0; i < 4; i++) {
    if (i >= uCellCount) break;
    vec4 c = uCells[i];
    if (uv.x >= c.x && uv.x <= c.z && uv.y >= c.y && uv.y <= c.w) {
      cellRnd = hash12(ivec2(i, 7), uSeed);
      return (c.w - uv.y) / (c.w - c.y);
    }
  }
  cellRnd = 0.5;
  return 0.5;
}

vec4 bake(vec2 uv) {
  vec4 L = textureLod(uLayers, uv, 0.0);
  vec4 L2 = textureLod(uLayers2, uv, 0.0);
  vec4 D = textureLod(uData, uv, 0.0);
  float mask = L.r, vein = L.g, wood = L.a;
  float occl = L2.r, tint = L2.g;
  float tert = D.g, dry = D.b, dn = D.a;
  float alpha = max(mask, wood);

  if (uOutput == 1) {
    float e = 1.0 / uResolution.x;
    float hx = textureLod(uData, uv + vec2(e, 0.0), 0.0).r - textureLod(uData, uv - vec2(e, 0.0), 0.0).r;
    float hy = textureLod(uData, uv + vec2(0.0, e), 0.0).r - textureLod(uData, uv - vec2(0.0, e), 0.0).r;
    float k = uNormalStrength * (uKind == 4 ? 0.0025 : 0.004) / (2.0 * e);
    // per-leaf tilt and fold (neutral = 128), faded out on the woody parts
    vec2 tilt = (L2.ba - 128.0 / 255.0) * (255.0 / 127.0) * min(1.0, uNormalStrength) * mask;
    vec3 n = normalize(vec3(-hx * k + tilt.x, hy * k + tilt.y, 1.0));
    return vec4(n * 0.5 + 0.5, 1.0);
  }

  float cellRnd;
  float ly = leafY(uv, cellRnd);
  float edge = 1.0 - smoothstep(0.12, 0.55, L.b);
  float mott = pfbm(uv, ivec2(6), 3, uSeed + 21U);
  bool spray = uKind == 1 || uKind == 4;
  // Between needles the stem and the older growth are buried. At the ends of
  // the spray the blades stand clear of one another and see the whole sky.
  if (uKind == 1) occl = 1.0 - 0.36 * smoothstep(0.4, 1.0, L.b) * (1.0 - 0.6 * tint);
  float shade = mix(0.5, 1.0, occl);

  if (uOutput == 2) {
    float ao = spray ? (1.0 - 0.12 * vein * mask - 0.05 * tert) * occl
                     : (1.0 - 0.22 * vein * mask - 0.08 * tert) * shade;
    float r = uRoughness + 0.12 * dry - 0.06 * vein + 0.05 * mott;
    if (spray) {
      // Caldera floors foliage roughness at 0.7. Vary it above that floor
      // from exposed waxy tips to the rougher old leaves and stems.
      r = mix(r, 1.0, uMass) + 0.24 * (0.5 - tint) + 0.15 * (1.0 - occl);
      r = mix(r, max(r, 0.9), wood * (1.0 - mask));
    } else {
      r += 0.14 * (0.5 - tint);
      if (wood > 0.5 && mask < 0.5) r = max(r, 0.7);
    }
    return vec4(ao, clamp(r, 0.05, 1.0), 0.0, 1.0);
  }

  if (uOutput == 3) {
    float t = uTranslucency * mask * (1.0 - 0.55 * vein) * (1.0 - 0.75 * dry) * mix(1.0, 0.75, sqrt(L.b)) * sqrt(occl);
    if (uKind == 1) t *= 0.8;
    return vec4(vec3(clamp(t, 0.0, 1.0)), 1.0);
  }

  // in clusters the gradient follows per-leaf tint instead of the card axis
  float fresh = smoothstep(0.12, 0.94, tint);
  float ratio = uKind == 4 ? fresh : smoothstep(0.05, 1.0, ly);
  if (uKind == 1 && uTintShootTips) ratio = fresh * (0.7 + 0.3 * ly);
  vec3 col = mix(uBase, uTip, ratio);
  if (spray) {
    // Keep pigment in albedo so it also colours transmitted light.
    // Caldera takes only the mean of COLOR_0 as sky visibility.
    vec3 pigment = mix(vec3(0.52, 0.63, 1.08), vec3(2.1, 1.84, 1.08), fresh);
    pigment += (cellRnd - 0.5) * vec3(0.6, 0.1, -0.5);
    col *= mix(vec3(1.0), pigment, uVariation);
    if (uKind == 1) col *= 0.72 + 0.32 * occl;
  } else {
    vec3 yellow = col * vec3(1.35, 1.15, 0.55);
    col = mix(col, yellow, clamp(cellRnd * 0.6 + (tint - 0.5), 0.0, 1.0) * uVariation * 0.5);
    col *= 1.0 + (tint - 0.5) * uVariation * 0.35;
  }
  col *= 1.0 + mott * uVariation * 0.25;
  // A vein a single texel wide can cover much of a small blade.
  float veinInk = uKind == 1 ? 0.23 : uKind == 4 ? 0.55 : 0.75;
  vec3 veinCol = uKind == 4 ? uVein * (0.76 + 0.68 * fresh) : uVein;
  col = mix(col, veinCol, vein * veinInk * mask);
  col = mix(col, uVein, tert * (spray ? 0.06 : 0.12));
  col = mix(col, col * vec3(1.18, 1.12, 0.8), edge * 0.35 * mask);
  vec3 dryCol = mix(vec3(0.20, 0.10, 0.03), vec3(0.42, 0.30, 0.08), dn);
  col = mix(col, dryCol, dry * 0.85);
  vec3 woodCol = spray ? uVein * vec3(0.66, 0.42, 0.32) : uVein * 0.7;
  col = mix(col, woodCol, spray ? wood * (1.0 - mask) : min(wood, 1.0 - mask));
  col *= shade;
  // Roll off saturated tips (especially autumn reds) without clipping a single channel.
  float peak = max(col.r, max(col.g, col.b));
  if (spray && peak > 0.75) col *= (1.0 - 0.25 * exp(-4.0 * (peak - 0.75))) / peak;
  return vec4(linearToSrgb(col), alpha);
}
`;

let dataProgram = null;
let shadeProgram = null;

export function bakeLeaf(p) {
  if (!dataProgram) dataProgram = createBakeProgram(DATA_FRAG, { uLayers: { value: null }, uLayers2: { value: null } });
  if (!shadeProgram) shadeProgram = createBakeProgram(SHADE_FRAG, { uLayers: { value: null }, uLayers2: { value: null }, uData: { value: null }, uCells: { value: [] } });
  const size = Number(p.resolution) || 1024;
  const { l1, l2, layout } = drawLayers(p, size);
  const t1 = dataTexture(l1, size, { mipmaps: false });
  const t2 = dataTexture(l2, size, { mipmaps: false });

  const cells = [0, 1, 2, 3].map((i) => {
    const c = layout.cells[i] || layout.cells[0];
    return new THREE.Vector4(c.u0, c.v0, c.u1, c.v1);
  });
  const common = {
    uLayers: t1,
    uLayers2: t2,
    uKind: KINDS[p.kind] ?? 0,
    uSeed: (p.seed * 4099 + 7) >>> 0,
    uCells: cells,
    uCellCount: layout.cells.length,
    uBase: hexToLinear(p.colorBase),
    uTip: hexToLinear(p.colorTip),
    uVein: hexToLinear(p.colorVein),
    uVariation: p.colorVariation,
    uTintShootTips: !!p.tintShootTips,
    uMass: MASS[p.kind] ?? 0,
    uDryness: p.dryness,
    uRoughness: p.roughness,
    uNormalStrength: p.normalStrength,
    uTranslucency: p.translucency,
  };
  common.uData = dataProgram.data({ uLayers: t1, uLayers2: t2, uKind: common.uKind, uSeed: common.uSeed, uDryness: p.dryness }, size);
  const out = {
    size,
    layout,
    albedo: shadeProgram.pixels({ ...common, uOutput: 0 }, size),
    normal: shadeProgram.pixels({ ...common, uOutput: 1 }, size),
    orm: shadeProgram.pixels({ ...common, uOutput: 2 }, size),
    translucency: shadeProgram.pixels({ ...common, uOutput: 3 }, size),
  };
  t1.dispose();
  t2.dispose();
  return out;
}
