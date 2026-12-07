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

// Leaf cards laid out as in the Forest Oak, for broadleaved crowns: each lies fairly level and
// looks up, as leaves spread out under the sky, and is folded along its twig like a flat roof, its
// two halves sloping down to the sides (4 triangles a card). No upright cross plane: it stands
// crosswise to a level card and reads as a "+". Fewer, larger cards than flat ones keep the crown
// full for the same triangles.
export const roofCard = (material, params) => boughCard(material, {
  level: 0.7, faceUp: 0.9, faceOut: 0.25, roll: 15, crossPlane: 0, fold: -0.7, deformVar: 0.3,
  widthSegments: 2, lengthSegments: 1, ...params,
});
// The same for boughs that hang (birches, elms, willows) and for columnar crowns: a hanging or
// upright card cannot look up, so it turns its face out of the crown, all its neighbours alike, and
// the cards overlap like shingles instead of crossing each other. Flat (2 triangles a card), no
// cross plane.
export const shingleCard = (material, params) => shellCard(material, {
  faceUp: 0.95, faceOut: 0.85, roll: 12, crossPlane: 0, fold: 0, deformVar: 0.3,
  widthSegments: 1, lengthSegments: 1, ...params,
});

export const lowBark = (name, params) => makeMaterial('bark', name, { resolution: 512, ...params });
export const lowClump = (name, params) => makeMaterial('leaf', name, {
  kind: 'clump', clumpLeaves: 120, clumpLeafSize: 0.11, clumpWidth: 0.9, twigWidth: 0.3,
  colorVariation: 0.4, dryness: 0.06, translucency: 0.55, ...params,
});
