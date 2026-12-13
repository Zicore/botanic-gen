// Tree generation: document graph -> skeleton (spines) -> mesh buffers.
// Runs inside a Web Worker; output is plain typed arrays.
//
// Conventions (match glTF / Godot):
//   UV v = 0 at the image top, textures use flipY = false.
//   tangent.w is chosen so cross(normal, tangent) * w points to image-up (decreasing v).
//   COLOR_0 = (ao * tint, 1) — Godot multiplies it into albedo automatically.
//   UV2.x   = branch flex weight (0 trunk -> 1 outermost twig tips), normalized.
//   UV2.y   = leaf flutter weight (0 at attachment -> 1 at leaf tip).

import { Vector3 } from 'three';
import { Rng, hashString, hashInts } from '../core/rng.js';
import { createNoise3, createNoiseVec3 } from '../core/noise.js';
import { bakeCurve } from '../core/curve.js';
import { NODE_TYPES, nodeDefaults, materialDefaults, withDefaults } from './schema.js';
import { leafLayout, leafUV } from '../materials/layout.js';

const UP = new Vector3(0, 1, 0);
const DOWN = new Vector3(0, -1, 0);
const DEG = Math.PI / 180;
const GOLDEN = 137.50776 * DEG;
const MAX_SPINES = 40000;
const MAX_LEAVES = 120000;

const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------------
// Mesh builder

class MeshBuilder {
  constructor(key, kind, materialId) {
    this.key = key;
    this.kind = kind;
    this.materialId = materialId;
    this.pos = [];
    this.nrm = [];
    this.rawNrm = [];
    this.cardOff = [];
    this.tan = [];
    this.uv = [];
    this.uv2 = [];
    this.tint = []; // per-vertex rgb multiplier before AO
    this.occl = []; // extra local occlusion factor (crotches), 1 = none
    this.idx = [];
  }
  get vertexCount() {
    return this.pos.length / 3;
  }
  vertex(p, n, t, w, u, v, u2x, u2y, tint, occl = 1, rawN = null, cardOff = null) {
    const rn = rawN || n;
    this.rawNrm.push(rn.x, rn.y, rn.z);
    if (cardOff) this.cardOff.push(cardOff.x, cardOff.y, cardOff.z);
    else this.cardOff.push(0, 0, 0);
    this.pos.push(p.x, p.y, p.z);
    this.nrm.push(n.x, n.y, n.z);
    this.tan.push(t.x, t.y, t.z, w);
    this.uv.push(u, v);
    this.uv2.push(u2x, u2y);
    this.tint.push(tint[0], tint[1], tint[2]);
    this.occl.push(occl);
  }
}

// ---------------------------------------------------------------------------
// Spine: a polyline with radii and rotation-minimizing frames

class Spine {
  constructor(node, parent, parentT) {
    this.node = node;
    this.parent = parent;
    this.parentT = parentT;
    this.pts = [];
    this.rad = [];
    this.T = [];
    this.N = [];
    this.B = [];
    this.s = [];
    this.length = 0;
    this.flexBase = 0;
    this.flexGain = 0;
    this.seed = 0;
    this.material = null;
    this.sink = 0;
    /** @type {Vector3 | null} */
    this.phiFrame = null;
    this.leafMaterial = null;
    this.parentRadius = 0; // parent radius at attachment, for collar + crotch AO
  }

  computeFrames(initialNormal) {
    const n = this.pts.length;
    this.s = [0];
    for (let i = 1; i < n; i++) this.s.push(this.s[i - 1] + this.pts[i].distanceTo(this.pts[i - 1]));
    this.length = this.s[n - 1];

    this.T = this.pts.map((p, i) => {
      const a = this.pts[Math.max(0, i - 1)];
      const b = this.pts[Math.min(n - 1, i + 1)];
      const t = new Vector3().subVectors(b, a);
      return t.lengthSq() > 1e-12 ? t.normalize() : new Vector3(0, 1, 0);
    });

    // initial normal: projected hint, or any perpendicular
    const T0 = this.T[0];
    let N0 = initialNormal ? initialNormal.clone().addScaledVector(T0, -initialNormal.dot(T0)) : null;
    if (!N0 || N0.lengthSq() < 1e-8) {
      N0 = Math.abs(T0.y) < 0.95 ? new Vector3(0, 1, 0).cross(T0) : new Vector3(1, 0, 0).cross(T0);
    }
    N0.normalize();

    // double reflection (Wang et al. 2008)
    this.N = [N0];
    const v1 = new Vector3(), rL = new Vector3(), tL = new Vector3(), v2 = new Vector3();
    for (let i = 0; i < n - 1; i++) {
      v1.subVectors(this.pts[i + 1], this.pts[i]);
      const c1 = v1.dot(v1);
      if (c1 < 1e-14) {
        this.N.push(this.N[i].clone());
        continue;
      }
      rL.copy(this.N[i]).addScaledVector(v1, (-2 / c1) * v1.dot(this.N[i]));
      tL.copy(this.T[i]).addScaledVector(v1, (-2 / c1) * v1.dot(this.T[i]));
      v2.subVectors(this.T[i + 1], tL);
      const c2 = v2.dot(v2);
      const next = rL.clone();
      if (c2 > 1e-14) next.addScaledVector(v2, (-2 / c2) * v2.dot(rL));
      next.addScaledVector(this.T[i + 1], -next.dot(this.T[i + 1])).normalize();
      this.N.push(next);
    }
    this.B = this.T.map((t, i) => new Vector3().crossVectors(t, this.N[i]));
  }

  /** Interpolated sample at normalized arc length t. */
  sample(t) {
    const target = clamp(t, 0, 1) * this.length;
    const s = this.s;
    let i = 0;
    let hi = s.length - 1;
    while (i < hi - 1) {
      const mid = (i + hi) >> 1;
      if (s[mid] <= target) i = mid;
      else hi = mid;
    }
    const seg = s[i + 1] - s[i];
    const f = seg > 1e-9 ? (target - s[i]) / seg : 0;
    const lerpV = (arr) => new Vector3().lerpVectors(arr[i], arr[i + 1], f);
    const T = lerpV(this.T).normalize();
    const N = lerpV(this.N);
    N.addScaledVector(T, -N.dot(T)).normalize();
    return {
      p: lerpV(this.pts),
      r: this.rad[i] + (this.rad[i + 1] - this.rad[i]) * f,
      T,
      N,
      B: new Vector3().crossVectors(T, N),
    };
  }

  flexAt(t) {
    return this.flexBase + this.flexGain * t;
  }
}

// ---------------------------------------------------------------------------
// Growth

function growSpine(spine, o) {
  const n = Math.max(2, o.segments);
  const step = o.length / n;
  const p = o.origin.clone();
  const d = o.dir.clone().normalize();
  const nv = new Vector3();
  const horiz = new Vector3();
  const pts = [p.clone()];
  const inv = 1 / n;
  for (let i = 0; i < n; i++) {
    const t = i * inv;
    if (o.gravity) d.addScaledVector(DOWN, o.gravity * (0.18 + 0.82 * o.gravityCurve(t)) * inv * 1.6);
    if (o.upAttraction) d.addScaledVector(UP, o.upAttraction * inv);
    if (o.outward) {
      horiz.set(p.x, 0, p.z);
      if (horiz.lengthSq() > 1e-4) d.addScaledVector(horiz.normalize(), o.outward * (1 - 0.35 * t) * inv);
    }
    if (o.flatten) {
      horiz.set(d.x, 0, d.z);
      if (horiz.lengthSq() > 1e-6) d.lerp(horiz.normalize(), Math.min(1, o.flatten * inv * 3));
    }
    if (o.gnarl) {
      const g = o.gnarlScale;
      o.noiseVec(p.x * g + o.noiseOffset, p.y * g, p.z * g - o.noiseOffset, nv);
      d.addScaledVector(nv, o.gnarl * inv * 2.2);
    }
    // keep drooping wood above ground
    if (o.groundAvoid && p.y < o.groundAvoid && d.y < 0) d.y *= -0.3;
    d.normalize();
    p.addScaledVector(d, step);
    pts.push(p.clone());
  }
  spine.pts = pts;
  spine.computeFrames(o.initialNormal);
  spine.rad = spine.s.map((s) => o.radiusAt(spine.length > 0 ? s / spine.length : 0, s));
}

/**
 * Child positions along a parent spine.
 * @returns {{ t: number, phi: number, tip?: boolean }[]}
 */
function spawnPositions(P, parentLength, refLength, rng) {
  let count = P.count * (P.countByLength && refLength > 0 ? parentLength / refLength : 1);
  let n = rng.round(Math.max(0, count));
  if (n === 0) return [];

  const out = [];
  const span = P.end - P.start;
  const phi0 = rng.range(0, Math.PI * 2);
  const jitterRot = () => rng.signed() * P.rotationJitter * DEG;
  const tAt = (g, G) => {
    const u = (g + 0.5 + rng.signed() * 0.5 * P.positionJitter) / G;
    return clamp(P.start + span * u, Math.min(P.start, P.end), Math.max(P.start, P.end));
  };

  switch (P.phyllotaxy) {
    case 'whorled': {
      const k = Math.max(2, P.whorlSize);
      const G = Math.max(1, Math.round(n / k));
      for (let g = 0; g < G; g++) {
        const t = tAt(g, G);
        const off = phi0 + g * (Math.PI / k) + rng.signed() * 0.3;
        for (let j = 0; j < k; j++) out.push({ t, phi: off + (j / k) * Math.PI * 2 + jitterRot() });
      }
      break;
    }
    case 'opposite': {
      const G = Math.max(1, Math.round(n / 2));
      for (let g = 0; g < G; g++) {
        const t = tAt(g, G);
        const off = phi0 + g * Math.PI * 0.5;
        out.push({ t, phi: off + jitterRot() }, { t, phi: off + Math.PI + jitterRot() });
      }
      break;
    }
    default: {
      for (let g = 0; g < n; g++) {
        let phi;
        // B is across the branch, perpendicular to the plane in which it forks.
        if (P.phyllotaxy === 'lateral') phi = Math.PI / 2 + (g + (phi0 < Math.PI ? 0 : 1)) * Math.PI;
        else if (P.phyllotaxy === 'alternate') phi = phi0 + g * Math.PI;
        else if (P.phyllotaxy === 'random') phi = rng.range(0, Math.PI * 2);
        else phi = phi0 + g * GOLDEN;
        out.push({ t: tAt(g, n), phi: phi + jitterRot() });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Main entry

export function generateTree(doc) {
  const t0 = performance.now();
  const warnings = [];

  const materials = new Map();
  for (const m of doc.materials || []) {
    materials.set(m.id, { ...m, params: withDefaults(m.params, materialDefaults(m.kind)) });
  }
  const firstOfKind = (kind) => (doc.materials || []).find((m) => m.kind === kind)?.id ?? null;

  const nodes = new Map();
  for (const n of doc.nodes || []) {
    if (!NODE_TYPES[n.type]) continue;
    nodes.set(n.id, { ...n, params: withDefaults(n.params, nodeDefaults(n.type)) });
  }
  const children = new Map();
  for (const n of nodes.values()) {
    if (!n.parent || !nodes.has(n.parent)) continue;
    if (!children.has(n.parent)) children.set(n.parent, []);
    children.get(n.parent).push(n);
  }
  const root = [...nodes.values()].find((n) => n.type === 'tree');
  if (!root) return emptyResult(t0, ['Graph has no Tree node.']);

  const G = root.params;
  const scale = G.scale;
  const quality = G.quality;
  // LOD variants share the full-quality skeleton and leaf layout; only meshing gets coarser
  // (see export/lod.js), so switching levels never moves branches or cards.
  const lod = { mesh: 1, keep: 1, grow: 1, ...doc.lod };
  const meshQuality = quality * lod.mesh;
  const treeSeed = G.seed >>> 0;
  const noiseVec = createNoiseVec3(treeSeed);
  const noise3 = createNoise3(treeSeed + 17);

  const builders = new Map();
  const builder = (kind, materialId) => {
    const key = `${kind}:${materialId ?? 'none'}`;
    if (!builders.has(key)) builders.set(key, new MeshBuilder(key, kind, materialId));
    return builders.get(key);
  };

  const spinesByNode = new Map();
  let spineCount = 0;
  let leafCount = 0;
  let spinesCapped = false;
  let leavesCapped = false;
  const skeleton = [];

  const nodeRng = (node, ...salt) => new Rng(hashInts(treeSeed, hashString(node.id), ...salt));

  // ---- skeleton pass: grow every wood/frond spine top-down
  const growNode = (node, parentSpines) => {
    if (node.enabled === false) return;
    const P = node.params;
    const spines = [];

    if (node.type === 'trunk') {
      const rng = nodeRng(node);
      const radiusCurve = bakeCurve(P.radiusCurve);
      const gravityCurve = bakeCurve(P.gravityCurve);
      for (let k = 0; k < P.count; k++) {
        const r = rng.fork(k);
        const spine = new Spine(node, null, 0);
        const base = new Vector3();
        if (P.spread > 0) {
          const ang = r.range(0, Math.PI * 2);
          const rad = Math.sqrt(r.next()) * P.spread * scale;
          base.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
        }
        const dir = new Vector3(0, 1, 0);
        const outward = base.lengthSq() > 1e-6 ? base.clone().normalize() : new Vector3(Math.cos(r.range(0, 7)), 0, Math.sin(r.range(0, 7)));
        if (P.count > 1 && P.splay > 0) dir.applyAxisAngle(new Vector3().crossVectors(UP, outward).normalize(), P.splay * DEG * r.range(0.6, 1.2));
        if (P.tilt > 0) {
          const az = r.range(0, Math.PI * 2);
          dir.applyAxisAngle(new Vector3(Math.cos(az), 0, Math.sin(az)), P.tilt * DEG * r.range(0.4, 1));
        }
        dir.normalize();
        const length = r.vary(P.length, P.lengthVar) * scale;
        const radius = P.radius * scale * r.range(0.92, 1.08);
        const sink = P.sink * scale;
        const origin = base.clone().addScaledVector(dir, -sink);
        const total = length + sink;
        growSpine(spine, {
          origin,
          dir,
          length: total,
          segments: Math.round(P.lengthSegments * quality),
          gravity: P.gravity,
          gravityCurve,
          upAttraction: P.upAttraction,
          gnarl: P.gnarl,
          gnarlScale: P.gnarlScale / scale,
          noiseVec,
          noiseOffset: r.range(0, 500),
          radiusAt: (t, s) => radius * radiusCurve(Math.max(0, (s - sink) / length)),
        });
        spine.seed = r.seed;
        spine.material = P.material ?? firstOfKind('bark');
        spine.sink = sink;
        spine.flexBase = 0;
        spine.flexGain = 0;
        spines.push(spine);
      }
    } else if (node.type === 'branches' || node.type === 'fronds') {
      const isFrond = node.type === 'fronds';
      const lengthCurve = bakeCurve(P.lengthCurve);
      const angleCurve = bakeCurve(P.angleCurve);
      const gravityCurve = bakeCurve(P.gravityCurve);
      const radiusCurve = isFrond ? null : bakeCurve(P.radiusCurve);
      const refLength = Math.max(1e-6, ...parentSpines.map((s) => s.length));

      parentSpines.forEach((parent, pi) => {
        const rng = nodeRng(node, pi, parent.seed);
        const positions = spawnPositions(P, parent.length, refLength, rng);
        positions.forEach((pos, ci) => {
          if (spineCount >= MAX_SPINES) {
            spinesCapped = true;
            return;
          }
          const r = rng.fork(ci);
          const at = parent.sample(pos.t);
          const R = at.N.clone().multiplyScalar(Math.cos(pos.phi)).addScaledVector(at.B, Math.sin(pos.phi));
          const theta = (P.angle * angleCurve(pos.t) + r.signed() * P.angleVar) * DEG;
          const dir = at.T.clone().multiplyScalar(Math.cos(theta)).addScaledVector(R, Math.sin(theta)).normalize();

          let length;
          if (isFrond) length = r.vary(P.length, P.lengthVar) * lengthCurve(pos.t) * scale;
          else length = parent.length * P.length * lengthCurve(pos.t) * r.vary(1, P.lengthVar);
          if (length < 0.01 * scale) return;

          const spine = new Spine(node, parent, pos.t);
          const parentR = at.r;
          spine.parentRadius = parentR;
          const nominal = isFrond ? P.length * scale : parent.length * P.length;
          const segs = Math.max(2, Math.round(P.lengthSegments * quality * clamp(0.35 + 0.65 * (length / Math.max(nominal, 1e-6)), 0.35, 1.3)));

          let radiusAt;
          if (isFrond) {
            const rr = Math.min(P.rachisRadius * scale, parentR * 0.9);
            const sheath = P.sheath || 0;
            radiusAt = (t) => rr * (1 - 0.75 * t) * (1 + sheath * Math.max(0, 1 - t / 0.14) ** 2);
          } else {
            const baseR = Math.min(parentR * P.radiusRatio, parentR * 0.92);
            const collarLen = parentR * 2.5;
            radiusAt = (t, s) => {
              const r0 = Math.max(baseR * radiusCurve(t), 0.0006 * scale);
              if (s >= collarLen || P.collar <= 0) return r0;
              const surfS = parentR * 0.55;
              if (s < surfS) {
                const insideR = Math.min(r0, parentR * 0.82);
                const peakR = Math.min(r0 * (1 + P.collar * 0.85), parentR * 0.96);
                return insideR + (peakR - insideR) * smoothstep(0, surfS, s);
              }
              const fall = 1 - (s - surfS) / Math.max(collarLen - surfS, 1e-6);
              return r0 * (1 + P.collar * 0.85 * fall * fall);

            };
          }

          growSpine(spine, {
            origin: at.p,
            dir,
            length,
            segments: segs,
            gravity: P.gravity,
            gravityCurve,
            upAttraction: P.upAttraction,
            outward: isFrond ? 0 : (P.outward ?? 0),
            flatten: P.flatten || 0,
            gnarl: P.gnarl,
            gnarlScale: (P.gnarlScale ?? 0.8) / scale,
            noiseVec,
            noiseOffset: r.range(0, 500),
            initialNormal: at.T,
            groundAvoid: 0.15 * scale,
            radiusAt,
          });
          spine.seed = r.seed;
          spine.phiFrame = R;
          spine.material = (isFrond ? P.rachisMaterial : P.material) ?? parent.material;
          spine.leafMaterial = isFrond ? P.material ?? firstOfKind('leaf') : null;
          spine.flexBase = parent.flexAt(pos.t);
          spine.flexGain = isFrond ? 0.6 : (P.flex ?? 0.5) * clamp(length / (3 * scale), 0.35, 1.2);
          spines.push(spine);
          spineCount++;
        });
      });
    } else {
      return; // leaves & grass are meshed directly, no spines
    }

    spinesByNode.set(node.id, spines);
    for (const s of spines) {
      for (let i = 0; i < s.pts.length - 1; i++) skeleton.push(s.pts[i].x, s.pts[i].y, s.pts[i].z, s.pts[i + 1].x, s.pts[i + 1].y, s.pts[i + 1].z);
    }
    for (const child of children.get(node.id) || []) {
      if (child.type === 'branches' || child.type === 'fronds') growNode(child, spines);
    }
  };

  for (const child of children.get(root.id) || []) {
    if (child.type === 'trunk') growNode(child, []);
  }

  // ---- mesh pass: wood
  for (const [nodeId, spines] of spinesByNode) {
    const node = nodes.get(nodeId);
    if (!spines.length) continue;
    const P = node.params;
    if (node.type === 'fronds') {
      for (const s0 of spines) {
        const s = decimateSpine(s0, lod.mesh);
        if (P.rachisRadius > 0) meshTube(s, node, builder('bark', s.material), { noise3, scale, quality: meshQuality, G, materials, radialMax: 5 });
        meshFrond(s, node, builder('leaf', s.leafMaterial), { scale, quality: meshQuality, G, materials });
        leafCount++;
      }
      continue;
    }
    if (node.hideWood) continue; // LOD: spines still carry leaves, the tubes are skipped
    const maxR = Math.max(...spines.map((s) => s.rad[0] || 0));
    for (const s of spines) {
      meshTube(decimateSpine(s, lod.mesh), node, builder('bark', s.material), { noise3, scale, quality: meshQuality, G, materials, maxR });
      if (node.type === 'trunk' && P.crownLength > 0) {
        const crown = crownSpine(s, P, scale);
        if (crown) meshTube(decimateSpine(crown, lod.mesh), { type: 'crown', params: { radialSegments: P.radialSegments, ripple: 0.025, rippleScale: 4 } }, builder('bark', crown.material), { noise3, scale, quality: meshQuality, G, materials });
      }
    }
  }

  // ---- collision proxy: low-poly trunk tubes
  const collision = { pos: [], idx: [] };
  for (const [nodeId, spines] of spinesByNode) {
    const node = nodes.get(nodeId);
    if (node.type !== 'trunk') continue;
    for (const s of spines) if (s.rad[0] >= 0.03 * scale) meshCollisionTube(s, node.params, collision, scale);
  }

  // ---- the crown the leaves will fill, from the wood that carries them: its middle and half axes.
  // crownOut gives the direction out of it at a point.
  const crownBox = { min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) };
  for (const node of nodes.values()) {
    if (node.type !== 'leaves' || node.enabled === false || !isNodeActive(node, nodes)) continue;
    for (const s of spinesByNode.get(node.parent) || []) {
      for (const t of [node.params.start, 0.5 * (node.params.start + node.params.end), node.params.end]) {
        const p = s.sample(clamp(t, 0, 1)).p;
        crownBox.min.min(p);
        crownBox.max.max(p);
      }
    }
  }
  const crownMid = new Vector3().addVectors(crownBox.min, crownBox.max).multiplyScalar(0.5);
  const crownAxes = new Vector3().subVectors(crownBox.max, crownBox.min).multiplyScalar(0.5).max(new Vector3(0.05, 0.05, 0.05));
  const crownOut = (p, out) => {
    out.set((p.x - crownMid.x) / (crownAxes.x * crownAxes.x), (p.y - crownMid.y) / (crownAxes.y * crownAxes.y), (p.z - crownMid.z) / (crownAxes.z * crownAxes.z));
    return out.lengthSq() > 1e-12 ? out.normalize() : out.set(0, 1, 0);
  };

  // ---- mesh pass: leaves
  for (const node of nodes.values()) {
    if (node.type !== 'leaves' || node.enabled === false) continue;
    if (!isNodeActive(node, nodes)) continue;
    const parentSpines = spinesByNode.get(node.parent) || [];
    if (!parentSpines.length) continue;
    const matId = node.params.material ?? firstOfKind('leaf');
    const mat = materials.get(matId);
    if (!mat) {
      warnings.push(`Leaves "${node.name}" has no leaf material.`);
      continue;
    }
    const b = builder('leaf', matId);
    const added = meshLeaves(node, parentSpines, b, mat, { scale, quality: meshQuality, G, treeSeed, budget: MAX_LEAVES - leafCount, keep: lod.keep, grow: lod.grow, crownOut, normalGain: lod.mesh < 1 ? 1.3 : 1 });
    leafCount += added.count;
    if (added.capped) leavesCapped = true;
  }

  // ---- grass
  for (const node of nodes.values()) {
    if (node.type !== 'grass' || node.enabled === false || node.parent !== root.id) continue;
    const matId = node.params.material ?? firstOfKind('leaf');
    const mat = materials.get(matId);
    if (!mat) {
      warnings.push(`Grass "${node.name}" has no leaf material.`);
      continue;
    }
    leafCount += meshGrass(node, builder('leaf', matId), mat, { scale, quality: meshQuality, G, treeSeed });
  }

  if (spinesCapped) warnings.push(`Branch limit reached (${MAX_SPINES}). Reduce counts.`);
  if (leavesCapped) warnings.push(`Leaf limit reached (${MAX_LEAVES}). Reduce counts.`);

  // ---- post: canopy normals, AO, flex normalization
  const result = finalize([...builders.values()], G);
  result.stats.spines = spineCount + [...spinesByNode.values()].reduce((a, s) => a + (s[0]?.node.type === 'trunk' ? s.length : 0), 0);
  result.stats.leaves = leafCount;
  result.stats.ms = Math.round(performance.now() - t0);
  result.skeleton = new Float32Array(skeleton);
  result.collision = { position: new Float32Array(collision.pos), index: new Uint32Array(collision.idx) };
  result.warnings = warnings;
  return result;
}

function meshCollisionTube(spine, P, out, scale) {
  const radial = 8;
  const n = spine.pts.length;
  const steps = Math.min(12, n - 1);
  const base = out.pos.length / 3;
  const flareH = (P.flareHeight ?? 1) * scale;
  const sink = spine.sink || 0;
  const rows = [];
  for (let k = 0; k <= steps; k++) rows.push(Math.round((k / steps) * (n - 1)));
  for (const i of rows) {
    const p = spine.pts[i], N = spine.N[i], B = spine.B[i];
    const fall = Math.max(0, 1 - Math.max(spine.s[i] - sink, 0) / flareH) ** 2.2;
    const r = spine.rad[i] * (1 + (P.flare ?? 0) * fall * 0.8);
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      out.pos.push(
        p.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * r,
        p.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * r,
        p.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * r,
      );
    }
  }
  for (let k = 0; k < steps; k++) {
    for (let j = 0; j < radial; j++) {
      const a = base + k * radial + j;
      const b = base + k * radial + ((j + 1) % radial);
      out.idx.push(a, b, a + radial, b, b + radial, a + radial);
    }
  }
  // top cap
  const top = base + steps * radial;
  for (let j = 1; j < radial - 1; j++) out.idx.push(top, top + j, top + j + 1);
}

/** Swollen head at the top of a stem: resampled top section plus a short overshoot. */
function crownSpine(stem, P, scale) {
  const len = Math.min(P.crownLength * scale, stem.length * 0.9);
  if (len < 0.01) return null;
  const over = len * P.crownTop;
  const total = len + over;
  const t0 = 1 - len / stem.length;
  const base = stem.sample(t0);
  const tip = stem.sample(1);
  const n = 14;
  const crown = new Spine(stem.node, null, 0);
  for (let i = 0; i <= n; i++) {
    const d = (i / n) * total;
    if (d <= len) crown.pts.push(stem.sample(t0 + (d / len) * (1 - t0)).p);
    else crown.pts.push(tip.p.clone().addScaledVector(tip.T, d - len));
  }
  crown.computeFrames(base.N);
  const profile = bakeCurve([[0, 1], [0.45, P.crownBulge], [0.8, P.crownBulge * 0.85], [1, 0.25]]);
  crown.rad = crown.s.map((d) => base.r * profile(crown.length > 0 ? d / crown.length : 0));
  crown.seed = stem.seed ^ 0xc0c0;
  crown.material = P.crownMaterial ?? stem.material;
  return crown;
}

/** The same spine with fewer rings (evenly spaced, ends kept): coarser tubes on the same path. */
function decimateSpine(spine, q) {
  const n = spine.pts.length;
  const segs = Math.min(n - 1, Math.max(2, Math.round((n - 1) * q)));
  if (segs >= n - 1) return spine;
  const cum = new Float32Array(n);
  const r0 = Math.max(spine.rad[0], 1e-4);
  for (let i = 1; i < n; i++) {
    const bend = 1 - clamp(spine.T[i - 1].dot(spine.T[i]), -1, 1);
    const taper = Math.abs(spine.rad[i] - spine.rad[i - 1]) / r0;
    const baseBoost = i <= 2 ? 0.55 : 0;
    cum[i] = cum[i - 1] + 0.35 + bend * 3.5 + taper * 1.8 + baseBoost;
  }
  const total = cum[n - 1];
  const idx = [0];
  for (let k = 1; k < segs; k++) {
    const target = (k / segs) * total;
    let best = idx[k - 1] + 1;
    const maxAllowed = n - (segs - k);
    while (best < maxAllowed && cum[best] < target) best++;
    if (best > idx[k - 1] + 1 && best <= maxAllowed && target - cum[best - 1] < cum[best] - target) best--;
    idx.push(Math.min(maxAllowed, Math.max(idx[k - 1] + 1, best)));
  }
  idx.push(n - 1);
  const d = Object.assign(Object.create(Spine.prototype), spine);
  for (const key of ['pts', 'rad', 'T', 'N', 'B', 's']) d[key] = idx.map((i) => spine[key][i]);
  return d;
}

function isNodeActive(node, nodes) {
  let cur = node;
  while (cur) {
    if (cur.enabled === false) return false;
    cur = cur.parent ? nodes.get(cur.parent) : null;
  }
  return true;
}

function emptyResult(t0, warnings) {
  return { groups: [], skeleton: new Float32Array(0), stats: { vertices: 0, triangles: 0, ms: Math.round(performance.now() - t0) }, warnings, bounds: null };
}

// ---------------------------------------------------------------------------
// Tube meshing (trunks, branches, rachises)

function meshTube(spine, node, b, ctx) {
  const P = node.params;
  const { noise3, scale, quality, G, materials } = ctx;
  const isTrunk = node.type === 'trunk';
  const mat = materials.get(spine.material);
  const tileSize = (mat?.params.tileSize ?? 1) * scale;
  const tileAspect = mat?.params.tileAspect ?? 1.5;

  const n = spine.pts.length;
  const baseR = spine.rad[Math.min(1, n - 1)];
  let radial = Math.round((P.radialSegments ?? 6) * quality);
  if (ctx.maxR) radial = Math.round(radial * clamp(0.45 + 0.55 * Math.sqrt(baseR / ctx.maxR), 0.45, 1));
  if (ctx.radialMax) radial = Math.min(radial, ctx.radialMax);
  radial = Math.max(3, radial);

  const rng = new Rng(spine.seed ^ 0xa5a5);
  const uTiles = Math.max(1, Math.round((2 * Math.PI * baseR) / tileSize));
  const u0 = rng.int(8) / 8;
  const v0 = rng.range(0, 8);
  const vScale = 1 / (tileSize * tileAspect);
  const tint = barkTint(rng, G.barkTint);
  // A slight spiral in the grain keeps e.g. a birch scar from recurring in a
  // vertical column. Shift the whole ring together to keep the seam closed.
  // Use arc length so coarsening the mesh leaves the pattern in place.
  const spiral = isTrunk && mat?.params.style !== 'fibrous'
    ? (spine.seed & 1 ? 1 : -1) * (mat?.params.warp ?? 0) * Math.min(0.5, 0.22 * tileAspect)
    : 0;

  const ripple = P.ripple ?? (isTrunk ? 0 : 0.03);
  const rippleScale = (P.rippleScale ?? 3) / scale;
  const lobePhase = rng.range(0, Math.PI * 2);
  const flareH = (P.flareHeight ?? 1) * scale;
  const sink = spine.sink || 0;

  // ring positions
  const ringW = radial + 1;
  const grid = new Array(n * ringW);
  const radialDir = new Array(n * ringW);
  const tmp = new Vector3();
  for (let i = 0; i < n; i++) {
    const p = spine.pts[i], N = spine.N[i], B = spine.B[i];
    const sVis = spine.s[i] - sink;
    for (let j = 0; j < ringW; j++) {
      const a = ((j % radial) / radial) * Math.PI * 2;
      const dir = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      let r = spine.rad[i];
      if (isTrunk && P.flare > 0) {
        const fall = Math.max(0, 1 - Math.max(sVis, 0) / flareH) ** 2.2;
        if (fall > 0) {
          let lobe = 1;
          if (P.flareLobes > 0) {
            const g = (0.5 + 0.5 * Math.cos(P.flareLobes * a + lobePhase)) ** 2.5;
            tmp.copy(dir).multiplyScalar(2.1);
            const irregular = 0.65 + 0.35 * noise3(tmp.x + spine.seed % 97, tmp.y, tmp.z);
            lobe = 1 - P.flareLobeDepth + P.flareLobeDepth * g * 1.8 * irregular;
          }
          r *= 1 + P.flare * fall * lobe;
        }
      }
      if (ripple > 0) {
        tmp.copy(p).addScaledVector(dir, r).multiplyScalar(rippleScale);
        r *= 1 + ripple * noise3(tmp.x, tmp.y, tmp.z);
      }
      grid[i * ringW + j] = p.clone().addScaledVector(dir, r);
      radialDir[i * ringW + j] = dir;
    }
  }

  // crotch occlusion near the attachment
  const crotchLen = spine.parentRadius * 3;

  const base = b.vertexCount;
  const dA = new Vector3(), dS = new Vector3(), nrm = new Vector3(), tan = new Vector3();
  for (let i = 0; i < n; i++) {
    const ip = Math.max(0, i - 1), inx = Math.min(n - 1, i + 1);
    const v = v0 + spine.s[i] * vScale;
    const u = u0 + (v - v0) * spiral;
    const flex = spine.flexAt(spine.length > 0 ? spine.s[i] / spine.length : 0);
    const occl = crotchLen > 0 ? 0.55 + 0.45 * smoothstep(spine.parentRadius * 0.9, crotchLen, spine.s[i]) : 1;
    for (let j = 0; j < ringW; j++) {
      const jj = j % radial;
      const jPrev = (jj - 1 + radial) % radial, jNext = (jj + 1) % radial;
      dA.subVectors(grid[i * ringW + jNext], grid[i * ringW + jPrev]);
      dS.subVectors(grid[inx * ringW + jj], grid[ip * ringW + jj]);
      nrm.crossVectors(dA, dS);
      if (nrm.lengthSq() < 1e-14) nrm.copy(radialDir[i * ringW + j]);
      nrm.normalize();
      if (crotchLen > 0 && spine.phiFrame && spine.s[i] < spine.parentRadius * 2.1) {
        const weld = (1 - smoothstep(spine.parentRadius * 0.3, spine.parentRadius * 2.1, spine.s[i])) * 0.5;
        nrm.lerp(spine.phiFrame, weld).normalize();
      }


      tan.copy(dA).addScaledVector(nrm, -dA.dot(nrm));
      if (tan.lengthSq() < 1e-14) tan.crossVectors(spine.T[i], nrm);
      tan.normalize();
      b.vertex(grid[i * ringW + j], nrm, tan, -1, u + (j / radial) * uTiles, v, flex, 0, tint, occl);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = base + i * ringW + j;
      const c = a + ringW;
      b.idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
}

function barkTint(rng, amount) {
  const k = 1 + rng.signed() * amount;
  return [k, k * (1 + rng.signed() * amount * 0.3), k * (1 + rng.signed() * amount * 0.3)];
}

function leafTint(rng, amount) {
  const bright = 1 + rng.signed() * amount;
  const warm = rng.signed() * amount * 0.8;
  return [bright * (1 + warm * 0.6), bright * (1 + warm * 0.15), bright * (1 - warm * 0.7)];
}

// ---------------------------------------------------------------------------
// Leaf cards

function buildLeafTemplates(P, aspect, quality, rng) {
  const ws = Math.max(1, Math.round(P.widthSegments * Math.min(1, quality)));
  const ls = Math.max(1, Math.round(P.lengthSegments * Math.min(1, quality)));
  const width = aspect * P.widthScale;
  const variants = [];
  for (let k = 0; k < 6; k++) {
    const vary = (x) => x * (1 + rng.signed() * P.deformVar);
    const fold = vary(P.fold);
    const curl = vary(P.curl) * 1.3;
    const twist = vary(P.twist) * rng.signed() * 0.9;
    const verts = [];
    for (let iy = 0; iy <= ls; iy++) {
      const y = iy / ls;
      for (let ix = 0; ix <= ws; ix++) {
        const span = ls >= 2 ? (iy === 0 ? 0.56 : iy === ls ? 0.74 : 1) : 1;

        const xn = (ix / ws - 0.5) * span; // silhouette-fitted card span
        let x = xn * width;
        // (a card on its branch folds about its axis: with no middle column, its inner columns stay
        // on the axis, or the fold would lift the whole card off the twig)
        const inner = P.follow && ws % 2 ? span * 0.5 / ws : 0;
        let z = (Math.abs(xn) - inner) * width * fold * 0.6;
        // curl along length (positive -> tip bends below the blade)
        // arc with curvature `curl`; the blade offset z rides along the arc normal
        let yy = y, zz = z;
        if (Math.abs(curl) > 1e-3) {
          const ang = curl * y;
          const rho = 1 / curl;
          yy = (rho + z) * Math.sin(ang);
          zz = -rho * (1 - Math.cos(ang)) + z * Math.cos(ang);
        }
        // twist around the length axis
        const ta = twist * y;
        const xr = x * Math.cos(ta) - zz * Math.sin(ta);
        const zr = x * Math.sin(ta) + zz * Math.cos(ta);
        verts.push({ x: xr, y: yy, z: zr, lx: xn * aspect, ly: y });
      }
    }
    const idx = [];
    let plain = 0; // vertices of the card alone, where it has a cross plane
    const row = ws + 1;
    for (let iy = 0; iy < ls; iy++) {
      for (let ix = 0; ix < ws; ix++) {
        const a = iy * row + ix;
        idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
    }
    // The cross plane: the bough's profile, a second quad through the card's axis at right angles
    // to it. A bough has depth: seen along its face the card alone is a line, and the plane fills
    // it. Only at full mesh quality: the lower LODs keep one plane a card.
    if (P.crossPlane > 0 && quality >= 0.75) {
      plain = verts.length;
      const base = verts.length;
      const h = width * P.crossPlane * (1 + rng.signed() * 0.15);
      const ends = [0, 1].map((y) => {
        // the card's axis at its foot and its tip, and the direction out of its face there
        const ang = Math.abs(curl) > 1e-3 ? curl * y : 0;
        const p = Math.abs(curl) > 1e-3 ? { y: Math.sin(ang) / curl, z: -(1 - Math.cos(ang)) / curl } : { y, z: 0 };
        return { p, n: { y: Math.sin(ang), z: Math.cos(ang) } };
      });
      for (const [e, end] of ends.entries()) {
        for (const side of [-1, 1]) {
          // (more of the bough's leaves lie above its twig than below)
          const off = h * (side * 0.5 + 0.18);
          // (it shows the middle strip of the bough's picture, as wide as the plane is high: the
          // leaves keep their proportions)
          const lx = side * 0.5 * aspect * Math.min(1, h / width);
          verts.push({ x: 0, y: end.p.y + end.n.y * off, z: end.p.z + end.n.z * off, lx, ly: e, cross: true, tan: new Vector3(0, end.n.y, end.n.z) });
        }
      }
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    // smooth normals + tangents (+x direction)
    const nrm = verts.map(() => new Vector3());
    const e1 = new Vector3(), e2 = new Vector3(), fn = new Vector3();
    for (let t = 0; t < idx.length; t += 3) {
      const A = verts[idx[t]], Bv = verts[idx[t + 1]], C = verts[idx[t + 2]];
      e1.set(Bv.x - A.x, Bv.y - A.y, Bv.z - A.z);
      e2.set(C.x - A.x, C.y - A.y, C.z - A.z);
      fn.crossVectors(e1, e2);
      nrm[idx[t]].add(fn);
      nrm[idx[t + 1]].add(fn);
      nrm[idx[t + 2]].add(fn);
    }
    const tan = verts.map((v, vi) => {
      if (v.tan) return v.tan;
      const ix = vi % row, iy = Math.floor(vi / row);
      const a = verts[iy * row + Math.max(0, ix - 1)], c = verts[iy * row + Math.min(ws, ix + 1)];
      return new Vector3(c.x - a.x, c.y - a.y, c.z - a.z).normalize();
    });
    nrm.forEach((n) => n.normalize());
    variants.push({ verts, idx, nrm, tan, plain, plainIdx: plain ? idx.length - 6 : idx.length });
  }
  return variants;
}

function meshLeaves(node, parentSpines, b, mat, ctx) {
  const P = node.params;
  const { scale, quality, G } = ctx;
  const layout = leafLayout(mat.params);
  // A card that follows its branch takes the branch's bend instead of its own curl.
  const tplParams = P.follow ? { ...P, curl: 0 } : P;
  const templates = buildLeafTemplates(tplParams, layout.aspect, quality, new Rng(hashInts(ctx.treeSeed, hashString(node.id), 99)));
  const sizeCurve = bakeCurve(P.sizeCurve);
  const refLength = Math.max(1e-6, ...parentSpines.map((s) => s.length));
  let count = 0;
  let seq = 0; // every candidate card, kept or not: seeds stay stable across LOD subsets
  let capped = false;
  const keepAll = P.lodPolicy === 'keep';
  const keep = keepAll ? 1 : ctx.keep;
  const grow = keepAll ? 1 : ctx.grow;

  const X = new Vector3(), Dv = new Vector3(), Nv = new Vector3(), pos = new Vector3();
  const wp = new Vector3(), wn = new Vector3(), rawWn = new Vector3(), wt = new Vector3();
  const cardCenter = new Vector3(), cardOff = new Vector3(), clusterN = new Vector3();

  parentSpines.forEach((parent, pi) => {
    const rng = new Rng(hashInts(ctx.treeSeed, hashString(node.id), pi, parent.seed));
    const positions = spawnPositions(P, parent.length, refLength, rng);
    if (P.tipLeaf) positions.push({ t: 1, phi: rng.range(0, Math.PI * 2), tip: true });
    const boughTint = leafTint(rng.fork(881), G.leafTint);
    const midAt = parent.sample(clamp(0.5 * (P.start + P.end), 0, 1));
    const clusterCenter = midAt.p.clone().addScaledVector(midAt.T, P.size * scale * 0.25);
    const relativeLength = parent.length / refLength;
    let parentScale = 1;
    if (P.scaleToParent) parentScale = relativeLength;
    else if (P.countByLength) parentScale = 0.62 + 0.38 * Math.sqrt(relativeLength);

    for (const sp of positions) {
      if (count >= ctx.budget) {
        capped = true;
        return;
      }
      const k = seq++;
      // low-discrepancy subset: kept cards spread evenly along every parent
      if (keep < 1 && ((k * 0.6180339887498949) % 1) >= keep) continue;
      const r = rng.fork(k);
      const at = parent.sample(sp.t);
      const R = at.N.clone().multiplyScalar(Math.cos(sp.phi)).addScaledVector(at.B, Math.sin(sp.phi));
      const theta = ((sp.tip ? P.angle * 0.25 : P.angle) + r.signed() * P.angleVar) * DEG;
      Dv.copy(at.T).multiplyScalar(Math.cos(theta)).addScaledVector(R, Math.sin(theta));
      // Lie level: the card's long axis bends toward the horizontal, keeping where it points, as
      // the leaves of a real crown spread their blades out under the sky. Only a card that lies
      // fairly level can turn its face up: its face is always at right angles to its axis.
      if (P.level > 0) {
        if (Dv.x * Dv.x + Dv.z * Dv.z < 1e-4) Dv.set(R.x, Dv.y, R.z);
        Dv.y *= 1 - P.level * r.range(0.8, 1);
        Dv.normalize();
      }
      if (P.droop) Dv.addScaledVector(DOWN, P.droop * r.range(0.6, 1.2));
      Dv.normalize();

      // What the card turns its face to: the sky or, with faceOut, the outside of the crown, as the
      // leaves of a real crown turn to the light outside it. From outside one then looks onto the
      // cards rather than along them, and neighbouring cards are lit alike, not each its own way.
      let light = UP;
      if (P.faceOut > 0) light = ctx.crownOut(at.p, clusterN).lerp(UP, 1 - P.faceOut).normalize().clone();

      // facing: blend from "away from the stem" toward the light (the sky, or the outside of the crown),
      // about the card's axis D; the roll turns it about that axis
      const rollAngle = P.roll > 0 ? r.signed() * P.roll * DEG : 0;
      const face = (D, outX, outN) => {
        const away = R.clone().addScaledVector(D, -R.dot(D));
        const sky = light.clone().addScaledVector(D, -light.dot(D));
        if (away.lengthSq() < 1e-6) away.copy(at.N);
        away.normalize();
        if (sky.lengthSq() > 1e-6) {
          sky.normalize();
          outN.copy(away).lerp(sky, P.faceUp);
        } else outN.copy(away);
        if (outN.lengthSq() < 1e-6) outN.copy(away);
        outN.normalize();
        if (rollAngle) outN.applyAxisAngle(D, rollAngle);
        outX.crossVectors(D, outN).normalize();
        outN.crossVectors(outX, D).normalize();
      };
      face(Dv, X, Nv);

      const size0 = Math.max(0.001, P.size * sizeCurve(sp.t) * parentScale * r.vary(1, P.sizeVar) * scale);
      const size = size0 * grow;
      pos.copy(at.p).addScaledVector(R, sp.tip ? 0 : at.r).addScaledVector(Dv, P.offset * scale);
      // grow around the card's middle, not its base, so the crown keeps its silhouette
      pos.addScaledVector(Dv, -size0 * (grow - 1) * 0.5);
      if (sp.tip) pos.addScaledVector(at.T, 0);

      // Follow the branch: the card's length runs along its parent's spine, every row of it on the
      // wood and turned to the light about the wood's own direction there, so the twig drawn on the
      // card lies on the branch however the branch bends. The card lies on the wood, not through it,
      // and reaches well past the wood's end (the needles thin out over the card's last tenth): no
      // branch reaches out of its needles.
      let rowFrame = null;
      if (P.follow && !sp.tip) {
        const L = parent.length;
        const s0 = sp.t * L + P.offset * scale - size0 * (grow - 1) * 0.5;
        const len = Math.max(size, Math.min(size * 1.35, (L - sp.t * L) / 0.88));
        const rows = new Map();
        rowFrame = (y) => {
          let f = rows.get(y);
          if (f) return f;
          const s = s0 + y * len;
          const a = parent.sample(L > 0 ? s / L : 0);
          if (s < 0) a.p.addScaledVector(a.T, s);
          else if (s > L) a.p.addScaledVector(a.T, s - L);
          f = { p: a.p, D: a.T, X: new Vector3(), N: new Vector3() };
          face(f.D, f.X, f.N);
          f.p.addScaledVector(f.N, s < L ? a.r : 0);
          rows.set(y, f);
          return f;
        };
      }

      const tpl = templates[r.int(templates.length)];
      const cellIndex = r.int(layout.cells.length);
      const cell = layout.cells[cellIndex];
      // (the cross plane shows another of the atlas' boughs than the card it crosses)
      const crossCell = layout.cells[(cellIndex + 1) % layout.cells.length];
      // The tint is the bough's (the parent's), a card's own share of it small: boughs lighter and
      // darker read as the crown's form, cards lighter and darker side by side as a flicker.
      const own = leafTint(r, G.leafTint);
      const tint = [0, 1, 2].map((c) => boughTint[c] * (1 + (own[c] - 1) * 0.3));
      const flexBase = parent.flexAt(sp.t);
      const flutter = P.flutter;
      const base = b.vertexCount;
      if (rowFrame) cardCenter.copy(rowFrame(0.42).p);
      else cardCenter.copy(pos).addScaledVector(Dv, 0.42 * size);
      // (the lower levels of detail are seen from afar: their cards take more of the crown's normal)
      const nb = Math.min(1, (P.normalBlend ?? 0.55) * ctx.normalGain);

      // (a share of the cards without their cross plane: their own stream, the others' values stay)
      const crossed = tpl.plain > 0 && (P.crossShare >= 1 || r.fork(613).next() < P.crossShare);
      const vertCount = crossed ? tpl.verts.length : tpl.plain || tpl.verts.length;
      const idxCount = crossed ? tpl.idx.length : tpl.plainIdx;
      for (let vi = 0; vi < vertCount; vi++) {
        const v = tpl.verts[vi];
        // (a card that follows its branch: the frame of its row; its template is flat along its length)
        const row = rowFrame ? rowFrame(v.ly) : null;
        const fX = row ? row.X : X, fD = row ? row.D : Dv, fN = row ? row.N : Nv;
        if (row) wp.copy(row.p).addScaledVector(fX, v.x * size).addScaledVector(fD, (v.y - v.ly) * size).addScaledVector(fN, v.z * size);
        else wp.copy(pos).addScaledVector(X, v.x * size).addScaledVector(Dv, v.y * size).addScaledVector(Nv, v.z * size);
        const tn = tpl.nrm[vi], tt = tpl.tan[vi];
        wn.set(0, 0, 0).addScaledVector(fX, tn.x).addScaledVector(fD, tn.y).addScaledVector(fN, tn.z).normalize();
        rawWn.copy(v.cross ? fX : fN); // the flat normal of the plane the vertex lies in
        cardOff.subVectors(wp, cardCenter);
        wt.set(0, 0, 0).addScaledVector(fX, tt.x).addScaledVector(fD, tt.y).addScaledVector(fN, tt.z);
        if (nb > 0) {
          const rx = (v.lx / Math.max(0.1, layout.aspect)) * 2;
          const ry = (v.ly - 0.45) * 2;
          wn.addScaledVector(wt, rx * 0.36 * nb).addScaledVector(fD, ry * 0.26 * nb).normalize();
          clusterN.subVectors(wp, clusterCenter);
          if (clusterN.lengthSq() > 1e-6) {
            clusterN.normalize();
            if (wn.dot(clusterN) < 0) wn.negate();
            wn.lerp(clusterN, nb * 0.42).normalize();
          }
        }
        wt.addScaledVector(wn, -wt.dot(wn)).normalize();
        const [u, vv] = leafUV(v.cross ? crossCell : cell, layout.aspect, v.lx, v.ly);
        b.vertex(wp, wn, wt, 1, u, vv, flexBase, flutter * v.ly, tint, 1, rawWn, cardOff);
      }
      for (let k = 0; k < idxCount; k++) b.idx.push(base + tpl.idx[k]);
      // (a cross plane shows the bough's leaves a second time: they shade the crown once)
      b.leafArea = (b.leafArea ?? 0) + size * size;
      b.meshArea = (b.meshArea ?? 0) + size * size * (crossed ? 1 + P.crossPlane : 1);
      b.normalBlend = Math.max(b.normalBlend ?? 0, P.normalBlend);
      b.cardPuff = Math.max(b.cardPuff ?? 0, P.cardPuff ?? 0.45);
      b.cardSize = Math.max(b.cardSize ?? 0, P.size * scale);
      count++;
    }
  });
  return { count, capped };
}

// ---------------------------------------------------------------------------
// Fronds: ribbon along a spine

function meshFrond(spine, node, b, ctx) {
  const P = node.params;
  const { scale, materials, G } = ctx;
  const mat = materials.get(spine.leafMaterial);
  if (!mat) return;
  const layout = leafLayout(mat.params);
  const widthCurve = bakeCurve(P.widthCurve);
  const rng = new Rng(spine.seed ^ 0x5151);
  const cell = layout.cells[rng.int(layout.cells.length)];
  const ws = Math.max(2, Math.round(P.widthSegments / 1) * 2);
  const n = spine.pts.length;
  const foldA = P.fold * DEG;
  const twistTotal = rng.signed() * P.twist * DEG;
  const tint = leafTint(rng, G.leafTint);

  const grid = [];
  const S = new Vector3(), U = new Vector3();
  for (let i = 0; i < n; i++) {
    const t = spine.length > 0 ? spine.s[i] / spine.length : 0;
    const T = spine.T[i];
    S.crossVectors(T, UP);
    if (S.lengthSq() < 1e-4) S.copy(spine.B[i]);
    S.normalize();
    S.applyAxisAngle(T, twistTotal * t);
    U.crossVectors(S, T).normalize();
    const w = P.width * widthCurve(t) * scale * 0.5;
    for (let k = 0; k <= ws; k++) {
      const x = (k / ws) * 2 - 1;
      const p = spine.pts[i].clone()
        .addScaledVector(S, x * w * Math.cos(foldA))
        .addScaledVector(U, Math.abs(x) * w * Math.sin(foldA) + spine.rad[i] * 0.8);
      grid.push({ p, x, t });
    }
  }
  const row = ws + 1;
  const base = b.vertexCount;
  const dX = new Vector3(), dS = new Vector3(), nrm = new Vector3(), tan = new Vector3();
  for (let i = 0; i < n; i++) {
    const ip = Math.max(0, i - 1), inx = Math.min(n - 1, i + 1);
    const flex = spine.flexAt(grid[i * row].t);
    for (let k = 0; k <= ws; k++) {
      const kp = Math.max(0, k - 1), kn = Math.min(ws, k + 1);
      dX.subVectors(grid[i * row + kn].p, grid[i * row + kp].p);
      dS.subVectors(grid[inx * row + k].p, grid[ip * row + k].p);
      nrm.crossVectors(dX, dS);
      if (nrm.lengthSq() < 1e-14) nrm.copy(UP);
      nrm.normalize();

      tan.copy(dX).addScaledVector(nrm, -dX.dot(nrm));
      if (tan.lengthSq() < 1e-14) tan.set(1, 0, 0);
      tan.normalize();
      const g = grid[i * row + k];
      const [u, v] = leafUV(cell, layout.aspect, g.x * layout.aspect * 0.5, g.t);
      b.vertex(g.p, nrm, tan, 1, u, v, flex, P.flutter * Math.abs(g.x) * (0.4 + 0.6 * g.t), tint);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < ws; k++) {
      const a = base + i * row + k;
      b.idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  b.normalBlend = Math.max(b.normalBlend ?? 0, P.normalBlend);
}

// ---------------------------------------------------------------------------
// Grass blades

function meshGrass(node, b, mat, ctx) {
  const P = node.params;
  const { scale, quality, G } = ctx;
  const layout = leafLayout(mat.params);
  const rng = new Rng(hashInts(ctx.treeSeed, hashString(node.id)));
  const segs = Math.max(1, Math.round(P.lengthSegments * Math.min(1.5, quality)));
  const p = new Vector3(), d = new Vector3(), S = new Vector3(), nrm = new Vector3(), tan = new Vector3();
  const dX = new Vector3(), dS = new Vector3();

  for (let k = 0; k < P.count; k++) {
    const r = rng.fork(k);
    const ang = r.range(0, Math.PI * 2);
    const rad = Math.sqrt(r.next()) * P.spread * scale;
    const basePos = new Vector3(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
    const outward = rad > 1e-4 ? basePos.clone().normalize() : new Vector3(Math.cos(ang), 0, Math.sin(ang));
    const h = r.vary(P.height, P.heightVar) * scale;
    const w = P.width * scale * r.range(0.8, 1.2);
    const lean = (P.lean * (0.3 + 0.7 * (P.spread > 0 ? rad / (P.spread * scale) : 1)) + r.signed() * P.leanVar) * DEG;
    const axis = new Vector3().crossVectors(UP, outward).normalize();
    const twist = r.signed() * P.twist * DEG;
    const cell = layout.cells[r.int(layout.cells.length)];
    const tint = leafTint(r, G.leafTint);

    // spine
    const pts = [];
    p.copy(basePos);
    d.copy(UP).applyAxisAngle(axis, lean);
    const step = h / segs;
    for (let i = 0; i <= segs; i++) {
      pts.push(p.clone());
      const t = i / segs;
      d.copy(UP).applyAxisAngle(axis, lean + P.curvature * t * t * 1.1);
      p.addScaledVector(d, step);
    }
    const side = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const T = new Vector3().subVectors(pts[Math.min(segs, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      S.copy(axis).applyAxisAngle(T, twist * t);
      side.push(S.clone());
    }
    const base = b.vertexCount;
    const verts = [];
    for (let i = 0; i <= segs; i++) {
      for (let x = -1; x <= 1; x += 2) verts.push(pts[i].clone().addScaledVector(side[i], x * w * 0.5));
    }
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const ip = Math.max(0, i - 1), inx = Math.min(segs, i + 1);
      for (let xi = 0; xi < 2; xi++) {
        dX.subVectors(verts[i * 2 + 1], verts[i * 2]);
        dS.subVectors(verts[inx * 2 + xi], verts[ip * 2 + xi]);
        nrm.crossVectors(dX, dS).normalize();
        nrm.lerp(UP, P.normalUp).normalize();
        tan.copy(dX).addScaledVector(nrm, -dX.dot(nrm)).normalize();
        const x = xi === 0 ? -1 : 1;
        const [u, v] = leafUV(cell, layout.aspect, x * layout.aspect * 0.5, t);
        b.vertex(verts[i * 2 + xi], nrm, tan, 1, u, v, 0, P.flutter * t * t, tint);
      }
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2;
      b.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return P.count;
}

// ---------------------------------------------------------------------------
// Sky visibility: how much of the sky a point in the crown still sees through the foliage.
//
// The leaf area of every card is splatted into a coarse grid; from each cell, rays toward the
// upper hemisphere add up the leaf area they cross (Beer-Lambert, as for a real canopy). This
// is what SpeedTree bakes per vertex by ray casting, at the cost of a few thousand grid cells:
// outer leaves stay bright, the underside and the core of the crown get dark, and so does a
// bough that hangs below another one.

// Rays over the upper hemisphere, weighted alike: leaves face every way. The low ring matters
// under a crown, which is lit from its sides, below the leaves over it.
const SKY_DIRS = (() => {
  const dirs = [{ x: 0, y: 1, z: 0, w: 0.16 }];
  for (const [el, w, turn] of [[50 * DEG, 0.07, 0.4], [16 * DEG, 0.07, 0.9]]) {
    for (let k = 0; k < 6; k++) {
      const az = (k / 6) * Math.PI * 2 + turn;
      dirs.push({ x: Math.cos(el) * Math.cos(az), y: Math.sin(el), z: Math.cos(el) * Math.sin(az), w });
    }
  }
  return dirs;
})();

function bakeSkyVisibility(builders, min, max) {
  const ext = [max.x - min.x, max.y - min.y, max.z - min.z];
  const cell = Math.max(Math.max(...ext) / 20, 1e-3);
  // one empty cell of padding on every side
  const n = ext.map((e) => clamp(Math.ceil(e / cell) + 2, 3, 28));
  const [nx, ny, nz] = n;
  const o = [min.x - cell, min.y - cell, min.z - cell];
  const at = (ix, iy, iz) => (iz * ny + iy) * nx + ix;
  let dens = new Float32Array(nx * ny * nz);
  let leafArea = 0;

  // optical depth per meter: leaf area per volume x mean projection of randomly turned
  // leaves (0.5) x the share of a card its texture covers (about half). Cards overlap far
  // more than real leaves do, which the last factor takes back out.
  const k = (0.5 * 0.5 * 0.55) / (cell * cell * cell);
  for (const b of builders) {
    if (b.kind !== 'leaf') continue;
    const P = b.pos, I = b.idx;
    const share = b.meshArea > 0 ? b.leafArea / b.meshArea : 1;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, c = I[t + 1] * 3, d = I[t + 2] * 3;
      const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2];
      const vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
      leafArea += area;
      const mx = (P[a] + P[c] + P[d]) / 3, my = (P[a + 1] + P[c + 1] + P[d + 1]) / 3, mz = (P[a + 2] + P[c + 2] + P[d + 2]) / 3;
      // big cards span several cells: spread the area over the centroid and three inner points
      for (let s = 0; s < 4; s++) {
        const q = s === 0 ? -1 : I[t + s - 1] * 3;
        const x = q < 0 ? mx : (mx + P[q]) * 0.5, y = q < 0 ? my : (my + P[q + 1]) * 0.5, z = q < 0 ? mz : (mz + P[q + 2]) * 0.5;
        const ix = clamp(Math.floor((x - o[0]) / cell), 0, nx - 1);
        const iy = clamp(Math.floor((y - o[1]) / cell), 0, ny - 1);
        const iz = clamp(Math.floor((z - o[2]) / cell), 0, nz - 1);
        dens[at(ix, iy, iz)] += area * 0.25 * k * share;
      }
    }
  }
  if (leafArea <= 0) return () => 1;

  // one box-blur pass per axis: cards are larger than the points they were splatted at
  for (let axis = 0; axis < 3; axis++) {
    const out = new Float32Array(dens.length);
    const step = axis === 0 ? 1 : axis === 1 ? nx : nx * ny;
    const len = n[axis];
    for (let i = 0; i < dens.length; i++) {
      const pos = axis === 0 ? i % nx : axis === 1 ? Math.floor(i / nx) % ny : Math.floor(i / (nx * ny));
      out[i] = (dens[i] * 2 + (pos > 0 ? dens[i - step] : 0) + (pos < len - 1 ? dens[i + step] : 0)) * 0.25;
    }
    dens = out;
  }

  const vis = new Float32Array(dens.length);
  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        let sum = 0;
        for (const d of SKY_DIRS) {
          // start one cell out: a card does not hide the sky from itself
          let x = ix + 0.5 + d.x, y = iy + 0.5 + d.y, z = iz + 0.5 + d.z, depth = 0;
          while (x >= 0 && y < ny && z >= 0 && x < nx && z < nz) {
            depth += dens[at(x | 0, y | 0, z | 0)];
            x += d.x; y += d.y; z += d.z;
          }
          sum += d.w * Math.exp(-depth * cell);
        }
        vis[at(ix, iy, iz)] = sum;
      }
    }
  }

  // trilinear lookup between cell centers
  return (px, py, pz) => {
    const fx = clamp((px - o[0]) / cell - 0.5, 0, nx - 1.001), fy = clamp((py - o[1]) / cell - 0.5, 0, ny - 1.001), fz = clamp((pz - o[2]) / cell - 0.5, 0, nz - 1.001);
    const ix = fx | 0, iy = fy | 0, iz = fz | 0;
    const tx = fx - ix, ty = fy - iy, tz = fz - iz;
    const i = at(ix, iy, iz);
    const row = nx, slab = nx * ny;
    const a = vis[i] + (vis[i + 1] - vis[i]) * tx;
    const b = vis[i + row] + (vis[i + row + 1] - vis[i + row]) * tx;
    const c = vis[i + slab] + (vis[i + slab + 1] - vis[i + slab]) * tx;
    const d = vis[i + slab + row] + (vis[i + slab + row + 1] - vis[i + slab + row]) * tx;
    const lo = a + (b - a) * ty, hi = c + (d - c) * ty;
    return lo + (hi - lo) * tz;
  };
}

// ---------------------------------------------------------------------------
// Finalize: canopy-normal blending, vertex AO, flex normalization, typed arrays

function finalize(builders, G) {
  // canopy ellipsoid from foliage (fallback: everything)
  const box = { min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) };
  const all = { min: box.min.clone(), max: box.max.clone() };
  let foliageVerts = 0;
  for (const b of builders) {
    const target = b.kind === 'leaf' ? box : null;
    for (let i = 0; i < b.pos.length; i += 3) {
      const x = b.pos[i], y = b.pos[i + 1], z = b.pos[i + 2];
      all.min.set(Math.min(all.min.x, x), Math.min(all.min.y, y), Math.min(all.min.z, z));
      all.max.set(Math.max(all.max.x, x), Math.max(all.max.y, y), Math.max(all.max.z, z));
      if (target) {
        target.min.set(Math.min(target.min.x, x), Math.min(target.min.y, y), Math.min(target.min.z, z));
        target.max.set(Math.max(target.max.x, x), Math.max(target.max.y, y), Math.max(target.max.z, z));
        foliageVerts++;
      }
    }
  }
  const canopy = foliageVerts > 0 ? box : all;
  const center = new Vector3().addVectors(canopy.min, canopy.max).multiplyScalar(0.5);
  const radii = new Vector3().subVectors(canopy.max, canopy.min).multiplyScalar(0.5).max(new Vector3(0.05, 0.05, 0.05));
  // the canopy "core" sits a little low: light comes from above
  center.y -= radii.y * 0.1;

  let maxFlex = 1e-6;
  for (const b of builders) for (let i = 0; i < b.uv2.length; i += 2) maxFlex = Math.max(maxFlex, b.uv2[i]);

  const groups = [];
  let vertices = 0, triangles = 0;
  const q = new Vector3(), hullN = new Vector3(), n = new Vector3(), t = new Vector3();
  const aoK = G.aoStrength;
  const groundY = Math.max(0, all.min.y);
  const skyAt = bakeSkyVisibility(builders, all.min, all.max);

  for (const b of builders) {
    const count = b.vertexCount;
    if (!count) continue;
    const blend = b.kind === 'leaf' ? b.normalBlend ?? 0 : 0;
    const color = new Float32Array(count * 4);
    const nrm = new Float32Array(b.nrm);
    const tan = new Float32Array(b.tan);
    const uv2 = new Float32Array(b.uv2);

    for (let v = 0; v < count; v++) {
      const px = b.pos[v * 3], py = b.pos[v * 3 + 1], pz = b.pos[v * 3 + 2];
      q.set((px - center.x) / radii.x, (py - center.y) / radii.y, (pz - center.z) / radii.z);

      if (blend > 0) {
        hullN.set(q.x / radii.x, q.y / radii.y, q.z / radii.z);
        if (hullN.lengthSq() > 1e-10) {
          hullN.normalize();
          n.set(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
          // keep the card's facing hemisphere so lighting does not invert on the back side
          if (blend >= 0.25 && n.dot(hullN) < 0) n.negate();
          n.lerp(hullN, blend * 0.68);
          // The underside of a crown is lit by the sky's horizon and the ground, and its leaves
          // hang with their faces outward: normals that point down turn toward the side
          // (SpeedTree's "range"), or the lower half of every crown goes black.
          if (n.y < 0) n.y *= 1 - 0.7 * Math.min(1, blend * 1.5);
          n.normalize();
          nrm[v * 3] = n.x; nrm[v * 3 + 1] = n.y; nrm[v * 3 + 2] = n.z;
          t.set(tan[v * 4], tan[v * 4 + 1], tan[v * 4 + 2]);
          t.addScaledVector(n, -t.dot(n));
          if (t.lengthSq() > 1e-10) {
            t.normalize();
            tan[v * 4] = t.x; tan[v * 4 + 1] = t.y; tan[v * 4 + 2] = t.z;
          }
        }
      }

      // occlusion: the less sky a point sees through the foliage, the darker
      const sky = skyAt(px, py, pz);
      let occ = 1 - sky;
      // (Wood stands upright: half of the light round it comes from the ground and the horizon,
      // which a crown overhead does not hide. The engine darkens all of it by this value.)
      if (b.kind === 'bark') occ = occ * 0.55 + (1 - smoothstep(groundY, groundY + 0.6, py)) * 0.25;
      // (The engine takes this as the occlusion of the sky's and the scattered light, not of the
      // sun's: at full strength the inside and the underside of a crown are dark against its
      // sunlit shell, which is what makes it read as a crown from afar.)
      let ao = 1 - aoK * clamp(occ, 0, 0.9);
      ao *= 1 - aoK * (1 - b.occl[v]);

      if (b.kind === 'leaf') {
        // and that light is green: the shade inside a crown is more saturated, not grey
        const sunLift = smoothstep(0.45, 0.95, sky);
        const aoR = Math.pow(ao, 1.3) * (0.97 + 0.06 * sunLift);
        const aoG = Math.pow(ao, 0.86) * (0.99 + 0.04 * sunLift);
        const aoB = Math.pow(ao, 1.35) * (1.02 - 0.04 * sunLift);
        color[v * 4] = clamp(b.tint[v * 3] * aoR, 0, 1);
        color[v * 4 + 1] = clamp(b.tint[v * 3 + 1] * aoG, 0, 1);
        color[v * 4 + 2] = clamp(b.tint[v * 3 + 2] * aoB, 0, 1);
      } else {
        color[v * 4] = clamp(b.tint[v * 3] * ao, 0, 1);
        color[v * 4 + 1] = clamp(b.tint[v * 3 + 1] * ao, 0, 1);
        color[v * 4 + 2] = clamp(b.tint[v * 3 + 2] * ao, 0, 1);
      }
      color[v * 4 + 3] = 1;

      uv2[v * 2] = clamp(uv2[v * 2] / maxFlex, 0, 1);
    }

    const index = count > 65535 ? new Uint32Array(b.idx) : new Uint16Array(b.idx);
    groups.push({
      key: b.key,
      kind: b.kind,
      materialId: b.materialId,
      cardPuff: b.cardPuff ?? 0.45,
      cardSize: b.cardSize ?? 0.5,
      attributes: {
        position: new Float32Array(b.pos),
        normal: nrm,
        tangent: tan,
        uv: new Float32Array(b.uv),
        uv1: uv2,
        color,
        ...(b.kind === 'leaf'
          ? {
              rawNormal: new Float32Array(b.rawNrm),
              cardOffset: new Float32Array(b.cardOff),
            }
          : {}),
      },
      index,
    });
    vertices += count;
    triangles += b.idx.length / 3;
  }

  return {
    groups,
    stats: { vertices, triangles, drawCalls: groups.length },
    bounds: { min: all.min.toArray(), max: all.max.toArray() },
    canopy: { center: center.toArray(), radii: radii.toArray() },
  };
}
