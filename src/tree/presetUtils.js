import { makeNode, makeMaterial, autoLayout, normalizeDoc } from './document.js';

export function build(name, materials, spec, idNamespace = name) {
  const nodes = [];
  // stable ids: generator seeds derive from node ids, so presets must not use random ids
  const prefix = idNamespace.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  materials.forEach((m, i) => {
    const id = `${prefix}_mat${i}`;
    const walkFix = (s) => {
      for (const k of Object.keys(s.params || {})) if (s.params[k] === m.id) s.params[k] = id;
      (s.children || []).forEach(walkFix);
    };
    walkFix(spec);
    m.id = id;
  });
  const walk = (s, parentId) => {
    const node = makeNode(s.type, parentId, s.params || {}, { id: s.id ?? `${prefix}_${s.type}${nodes.length}`, name: s.name });
    nodes.push(node);
    (s.children || []).forEach((c) => walk(c, node.id));
  };
  walk(spec, null);
  return autoLayout(normalizeDoc({ name, nodes, materials }));
}

export const lowCard = (material, params) => ({
  start: 0.2, end: 1, phyllotaxy: 'spiral', rotationJitter: 40, sizeVar: 0.25, angle: 45, angleVar: 15, faceUp: 0.55,
  roll: 40, droop: 0.05, fold: 0.15, curl: 0.12, widthSegments: 1, lengthSegments: 1, normalBlend: 0.8, material, ...params,
});

// Bough cards of a broadleaved crown: they turn their faces out of the crown, as leaves turn to
// the light. From outside one looks onto the cards and their neighbours are lit alike, so the
// crown reads as a mass of leaves, close by and across a wood.
export const shellCard = (material, params) => lowCard(material, { faceOut: 0.5, faceUp: 0.8, roll: 38, ...params });
// The same for the trees one walks under: at LOD0 the card is arched along its length and a cross
// plane gives the bough depth from its side (6 triangles a card; the lower LODs keep flat quads).
// No preset uses the cross plane any more: next to level cards it reads as a "+" (see roofCard).
export const boughCard = (material, params) => shellCard(material, {
  lengthSegments: 2, widthSegments: 1, curl: 0.4, fold: 0, crossPlane: 0.55, ...params,
});

// The Forest Oak's cards: each lies fairly level and looks up, folded along its twig like a flat
// roof (4 triangles a card), no upright cross plane. 'Lie level' turns a card away from its twig,
// so this suits only boughs that spread level themselves, as the oak's do; on rising twigs the
// cards would float off them as boards. Other broadleaves use twigCard and sprigCard.
export const roofCard = (material, params) => boughCard(material, {
  level: 0.7, faceUp: 0.9, faceOut: 0.25, roll: 15, crossPlane: 0, fold: -0.7, deformVar: 0.3,
  widthSegments: 2, lengthSegments: 1, ...params,
});
// For columnar crowns: an upright card cannot look up, so it turns its face out of the column,
// all its neighbours alike, and the cards overlap like shingles instead of crossing each other.
// Flat (2 triangles a card), no cross plane.
export const shingleCard = (material, params) => shellCard(material, {
  faceUp: 0.95, faceOut: 0.85, roll: 12, crossPlane: 0, fold: 0, deformVar: 0.3,
  widthSegments: 1, lengthSegments: 1, ...params,
});

// Foliage that sits on its wood, as in the bough cards of good game trees: one card per branch
// runs along it from its foot past its tip and bends with it (follow), the twig painted on the
// card lying on the branch. The card's ridge is the branch and its halves slope down to both
// sides (a flat roof, fold < 0); it turns its face to the sky and, at the crown's rim, out of the
// crown (faceOut). No branch ends bare and no card floats free of its twig.
export const twigCard = (material, params) => lowCard(material, {
  count: 1, countByLength: false, start: 0, end: 0.02, tipLeaf: false, scaleToParent: true, follow: true,
  angle: 0, angleVar: 0, faceUp: 0.9, faceOut: 0.45, roll: 10, fold: -0.45, deformVar: 0.25, curl: 0, twist: 0, droop: 0,
  sizeVar: 0.1, widthSegments: 2, lengthSegments: 1, lodPolicy: 'keep', ...params,
});
// Side shoots of such a bough: a few smaller cards leave the branch to both sides in the plane it
// forks in (lateral), each a shoot of its own starting on the wood, so the bough is one flat spray.
export const sprigCard = (material, params) => lowCard(material, {
  start: 0.25, end: 0.85, phyllotaxy: 'lateral', rotationJitter: 18, tipLeaf: false, scaleToParent: true,
  angle: 45, angleVar: 10, faceUp: 0.9, faceOut: 0.45, roll: 12, fold: -0.35, droop: 0.04, curl: 0.12, twist: 0.05,
  sizeVar: 0.2, widthSegments: 1, lengthSegments: 1, ...params,
});

export const lowBark = (name, params) => makeMaterial('bark', name, { resolution: 512, ...params });
export const lowClump = (name, params) => makeMaterial('leaf', name, {
  kind: 'clump', clumpLeaves: 120, clumpLeafSize: 0.11, clumpWidth: 0.9, twigWidth: 0.3,
  colorVariation: 0.4, dryness: 0.06, translucency: 0.55, ...params,
});
