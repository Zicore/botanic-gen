// Temperate woodland, wetland and disturbance variants for Cataclysm.
// Each function returns a fresh, editable graph and a local material library.
import { makeMaterial } from './document.js';
import { build, lowBark, lowCard, lowClump, twigCard, sprigCard } from './presetUtils.js';

function tree(name, seed, bark, leaf, stem, children) {
  return build(name, leaf ? [bark, leaf] : [bark], {
    type: 'tree', id: 'tree', params: { seed },
    children: [{
      type: 'trunk', name: 'Trunk', params: {
        lengthSegments: 10, radialSegments: 7, gnarl: 0.18, flareLobes: 4, sink: 0.14,
        radiusCurve: [[0, 1], [0.22, 0.8], [0.72, 0.42], [1, 0.06]], ...stem, material: bark.id,
      }, children,
    }],
  });
}

function limb(name, params, children = []) {
  return { type: 'branches', name, params: {
    countByLength: false, angleVar: 10, lengthVar: 0.17, lengthSegments: 5, radialSegments: 4, flex: 0.45, ...params,
  }, children };
}

function forks(name, params, children = []) {
  return limb(name, {
    countByLength: true, phyllotaxy: 'alternate', start: 0.18, end: 0.99, length: 0.52, radiusRatio: 0.43,
    lengthCurve: [[0, 1], [1, 0.52]], angle: 49, gnarl: 0.45, collar: 0.25, flex: 0.65, lengthSegments: 3, radialSegments: 3, ...params,
  }, children);
}

function sprays(leaf, name, count, size, params = {}) {
  const shared = { count, size, sizeVar: 0.22, cardPuff: 0.38, normalBlend: 0.72 };
  // Needle tufts keep plain cards. Leafy shoots start on their branch and leave it to the side,
  // turned to the light (sprigCard); hanging species let them droop and face out of the crown.
  if (leaf.params.kind === 'fir') return { type: 'leaves', name, params: lowCard(leaf.id, { ...shared, roll: 50, ...params }) };
  return { type: 'leaves', name, params: sprigCard(leaf.id, { ...shared, start: 0.2, end: 1, scaleToParent: false, ...params }) };
}

// The leafy end of a branch: one card along it from `start` past its tip that bends with it
// (twigCard), so the branch carries its leaves and never ends bare.
function bough(leaf, name, size, params = {}) {
  return { type: 'leaves', name, params: twigCard(leaf.id, { size, cardPuff: 0.38, normalBlend: 0.72, ...params }) };
}

function foliage(name, params) {
  return lowClump(name, { resolution: 512, variants: 2, clumpLeaves: 125, clumpLeafSize: 0.12, ...params });
}

function whitePine() {
  const bark = lowBark('Pine Bark', { style: 'furrowed', scale: 12, stretch: 3.2, colorTop: '#65594c', colorCrack: '#28251f', colorVar: '#8b7461' });
  const leaf = makeMaterial('leaf', 'Pine Shoots', {
    kind: 'fir', resolution: 512, variants: 1, sideShoots: 6, needleLength: 0.28, needleWidth: 0.38, needleAngle: 47,
    needleDensity: 0.72, tintShootTips: true, colorBase: '#254037', colorTip: '#749079', colorVein: '#56543b', colorSubsurface: '#869c61',
  });
  return tree('Eastern White Pine', 6101, bark, leaf, { length: 24, radius: 0.43, tilt: 2, gnarl: 0.08 }, [
    limb('High whorls', { count: 24, start: 0.49, end: 0.99, phyllotaxy: 'whorled', whorlSize: 4, rotationJitter: 24,
      length: 0.29, lengthCurve: [[0.49, 0.74], [0.67, 1], [1, 0.17]], radiusRatio: 0.37, angle: 99, angleCurve: [[0.49, 1], [1, 0.68]],
      gnarl: 0.35, upAttraction: 0.54, gravity: 0.19, radialSegments: 3, lengthSegments: 3 }, [
      forks('Upturned branchlets', { count: 4, length: 0.57, phyllotaxy: 'lateral', angle: 53, upAttraction: 0.65, gravity: 0.06, lengthSegments: 2 }, [
        sprays(leaf, 'Needle tufts', 5, 2.05, { start: 0.12, droop: 0.1, widthScale: 1.1, angle: 33, roll: 29 }),
      ]),
      sprays(leaf, 'Inner shoots', 6, 2.36, { start: 0.14, angle: 28, scaleToParent: true }),
    ]),
    limb('Remaining lower limbs', { count: 4, start: 0.31, end: 0.51, length: 0.16, angle: 97, angleVar: 14, gnarl: 0.38,
      lengthCurve: [[0.31, 0.48], [0.51, 1]], radiusRatio: 0.27, upAttraction: 0.55, lengthSegments: 3, radialSegments: 3 }, [
      sprays(leaf, 'Lower tufts', 4, 1.43, { start: 0.6, angle: 32, roll: 28 }),
    ]),
    sprays(leaf, 'Leader', 13, 1.1, { start: 0.89, angle: 33, sizeCurve: [[0.89, 1], [1, 0.34]] }),
  ]);
}

function tulipPoplar() {
  const bark = lowBark('Tulip Poplar Bark', { style: 'furrowed', seed: 12, scale: 20, stretch: 5.2, colorTop: '#726c56', colorCrack: '#363126', colorVar: '#827e69' });
  const leaf = foliage('Tulip Leaves', { shape: 'deltoid', width: 0.91, lobes: 4, lobeDepth: 0.32, tip: 0.12,
    clumpLeaves: 150, clumpLeafSize: 0.135, colorBase: '#345942', colorTip: '#7d9546', colorVein: '#96aa62', colorSubsurface: '#b2ba62' });
  return tree('Tulip Poplar', 6102, bark, leaf, { length: 22, radius: 0.45, tilt: 1, gnarl: 0.07, flare: 0.65 }, [
    limb('Ascending scaffolds', { count: 14, start: 0.44, end: 0.97, length: 0.36, lengthCurve: [[0.44, 0.91], [0.62, 1], [1, 0.25]],
      radiusRatio: 0.48, angle: 46, upAttraction: 0.38, gravity: 0.12, gnarl: 0.25 }, [
      // (a tall crown of ascending limbs whose forks spread their leaves wide and flat: a big card
      // along each fork's outer part and side shoots off it)
      // (the forks lie nearly level, so the cards on them lie flat and look up instead of standing
      // steep; side shoots are folded roofs, so none reads as a line)
      forks('Crown forks', { count: 7, angle: 60, upAttraction: 0.08, gravity: 0.24 }, [
        bough(leaf, 'Fork foliage', 2.2, { start: 0.6, end: 0.62 }),
        sprays(leaf, 'Outer leaves', 5, 1.8, { phyllotaxy: 'lateral', start: 0.15, end: 0.85, angle: 40, widthSegments: 2, fold: -0.45 }),
      ]),
      sprays(leaf, 'Inner canopy', 5, 2.1, { start: 0.45, end: 0.9, angle: 68, widthSegments: 2, fold: -0.45 }),
      bough(leaf, 'Scaffold ends', 2.4, { start: 0.7, end: 0.72 }),
    ]),
    sprays(leaf, 'Top foliage', 8, 2.1, { start: 0.86, end: 0.99, phyllotaxy: 'spiral', angle: 40, faceOut: 0.6, tipLeaf: true }),
  ]);
}

function swampOak() {
  const bark = lowBark('Old Oak Bark', { style: 'furrowed', seed: 13, scale: 17, stretch: 5.4, depth: 0.91, moss: 0.23,
    colorTop: '#645b4a', colorCrack: '#25221b', colorVar: '#847a63' });
  const leaf = foliage('Oak Leaves', { shape: 'obovate', width: 0.63, lobes: 5, lobeDepth: 0.39, tip: 0.17, serration: 0,
    clumpWidth: 0.99, clumpLeaves: 150, clumpLeafSize: 0.11, colorBase: '#2b4933', colorTip: '#667c51', colorVein: '#99a56b', colorSubsurface: '#a7b664' });
  return tree('Swamp White Oak', 6103, bark, leaf, { length: 10.5, radius: 0.66, tilt: 6, gnarl: 0.43, flare: 1.05, radialSegments: 9 }, [
    limb('Spreading limbs', { count: 8, start: 0.26, end: 0.92, length: 0.72, lengthCurve: [[0.26, 1], [0.58, 0.95], [1, 0.53]],
      angle: 72, angleCurve: [[0.26, 1.14], [1, 0.63]], gnarl: 0.7, radiusRatio: 0.65, collar: 0.8, radialSegments: 5, lengthSegments: 6 }, [
      // (an oak's crooked forks spread wide and nearly level; each twig and the fork's own end carry
      // a flat leafy card along them, a side shoot between)
      forks('Crooked forks', { count: 7, length: 0.54, gnarl: 0.72, angle: 60, upAttraction: 0.1, gravity: 0.28, phyllotaxy: 'lateral' }, [
        forks('Outer twigs', { count: 2, start: 0.48, length: 0.46, angle: 52, upAttraction: 0.08, gravity: 0.28, lengthSegments: 2 }, [
          bough(leaf, 'Twig foliage', 2.1, { start: 0.1, end: 0.12 }),
        ]),
        bough(leaf, 'Fork foliage', 2.6, { start: 0.42, end: 0.44 }),
        sprays(leaf, 'Side shoots', 6, 1.9, { phyllotaxy: 'lateral', start: 0.12, end: 0.85, angle: 42, widthSegments: 2, fold: -0.45 }),
      ]),
      sprays(leaf, 'Inner canopy', 6, 2.2, { start: 0.3, end: 0.9, angle: 42, widthSegments: 2, fold: -0.45 }),
      // (the limbs' own tips carry a card too: no limb reaches bare out of the crown)
      bough(leaf, 'Limb ends', 2.6, { start: 0.65, end: 0.67 }),
    ]),
    sprays(leaf, 'Crown top', 7, 2.1, { start: 0.84, end: 0.99, phyllotaxy: 'spiral', angle: 45, tipLeaf: true }),
  ]);
}

function redMaple() {
  const bark = lowBark('Maple Bark', { style: 'plated', seed: 17, scale: 11, stretch: 3, depth: 0.5,
    colorTop: '#68655e', colorCrack: '#36332e', colorVar: '#817870' });
  const leaf = foliage('Autumn Maple Leaves', { shape: 'cordate', lobes: 3, lobeDepth: 0.53, width: 0.86, serration: 0.35, tip: 0.7,
    clumpLeaves: 145, colorBase: '#782336', colorTip: '#cf6a2c', colorVein: '#b16439', colorSubsurface: '#e78c41', colorVariation: 0.5 });
  return tree('Autumn Red Maple', 6104, bark, leaf, { length: 11.6, radius: 0.32, tilt: 3 }, [
    limb('Low crown forks', { count: 10, start: 0.24, end: 0.93, length: 0.52, angle: 52, upAttraction: 0.46, radiusRatio: 0.57 }, [
      // (a maple's dense rounded crown: every paired branch leafy along its length, a card on it and
      // side shoots, the crown's top a tuft round the leader)
      forks('Paired branches', { count: 7, phyllotaxy: 'opposite', length: 0.49, angle: 55, upAttraction: 0.12, gravity: 0.22 }, [
        bough(leaf, 'Branch foliage', 2.1, { start: 0.2, end: 0.22 }),
        sprays(leaf, 'Side shoots', 2, 1.6, { phyllotaxy: 'lateral', start: 0.3, end: 0.8 }),
      ]), sprays(leaf, 'Inner foliage', 4, 2.0, { start: 0.3, end: 0.95 }),
    ]),
    sprays(leaf, 'Crown foliage', 6, 1.9, { start: 0.8, end: 0.99, phyllotaxy: 'spiral', angle: 40, faceOut: 0.6, tipLeaf: true }),
  ]);
}

function americanElm() {
  const bark = lowBark('Elm Bark', { style: 'furrowed', seed: 25, scale: 19, stretch: 6.3, warp: 0.62, colorTop: '#675e51', colorCrack: '#2b271f', colorVar: '#867965' });
  const leaf = foliage('Elm Leaves', { shape: 'elliptic', width: 0.57, serration: 0.64, teeth: 35,
    colorBase: '#294c3a', colorTip: '#628555', colorVein: '#95a66d', colorSubsurface: '#a9be6a' });
  return tree('American Elm', 6105, bark, leaf, { length: 12.4, radius: 0.46, tilt: 3, flare: 0.85 }, [
    limb('Vase limbs', { count: 9, start: 0.37, end: 0.79, length: 0.85, lengthCurve: [[0, 1], [1, 0.78]], radiusRatio: 0.67,
      angle: 36, gravity: 0.79, gravityCurve: [[0, 0], [0.45, 0.16], [1, 1]], outward: 0.69, upAttraction: 0.09, lengthSegments: 7, radialSegments: 5 }, [
      forks('Arching fans', { count: 8, length: 0.41, start: 0.33, phyllotaxy: 'lateral', angle: 50, upAttraction: 0.12, gravity: 0.64 }, [
        // (the vase's arching fans carry their leaves along the arch and let them hang at its end:
        // a card bending with each fan, pendant shoots off it, all facing out of the crown)
        bough(leaf, 'Fan foliage', 2.4, { start: 0.3, end: 0.32, widthScale: 0.8, lengthSegments: 2, widthSegments: 1, fold: 0, faceOut: 0.6 }),
        sprays(leaf, 'Pendant leaves', 4, 1.7, { start: 0.1, end: 0.8, droop: 0.4, curl: 0.25, faceOut: 0.7 }),
      ]), sprays(leaf, 'Crown mantle', 4, 2.0, { start: 0.5, end: 0.95, faceOut: 0.6 }),
      bough(leaf, 'Limb ends', 2.3, { start: 0.75, end: 0.77, widthScale: 0.85, faceOut: 0.6 }),
    ]),
    sprays(leaf, 'Crown center', 4, 1.7, { start: 0.85, end: 0.99, phyllotaxy: 'spiral', angle: 40, faceOut: 0.7, tipLeaf: true }),
  ]);
}

function riverBirch() {
  const bark = lowBark('Peeling Birch Bark', { style: 'birch', seed: 37, scale: 4, stretch: 1.6, rings: 0.74, depth: 0.58,
    colorTop: '#c7ac8e', colorCrack: '#514135', colorVar: '#e1cbb1', roughness: 0.76, tileSize: 0.62 });
  const leaf = foliage('Birch Leaves', { shape: 'deltoid', width: 0.66, serration: 0.55, clumpWidth: 0.8,
    colorBase: '#415c32', colorTip: '#8b9744', colorVein: '#a5a961', colorSubsurface: '#bbc264' });
  return tree('River Birch', 6106, bark, leaf, { count: 3, length: 11.8, lengthVar: 0.2, radius: 0.15, spread: 0.38, splay: 18,
    tilt: 5, gnarl: 0.24, flare: 0.34, flareLobes: 0, radialSegments: 6 }, [
    limb('Fine lateral branches', { count: 13, start: 0.36, end: 0.995, length: 0.29, lengthCurve: [[0.36, 0.95], [0.6, 1], [1, 0.18]],
      angle: 49, gravity: 0.51, upAttraction: 0.16, gnarl: 0.32, radiusRatio: 0.36, lengthSegments: 3, radialSegments: 3 }, [
      // (fine branches whose outer part hangs: a card bending with it, small drooping shoots off it)
      bough(leaf, 'Branch foliage', 1.7, { start: 0.35, end: 0.37, widthScale: 0.65, lengthSegments: 2, widthSegments: 1, fold: 0, faceOut: 0.7 }),
      sprays(leaf, 'Airy leaf sprays', 8, 1.25, { start: 0.15, end: 0.9, droop: 0.35, curl: 0.2, faceOut: 0.7 }),
    ]), sprays(leaf, 'Stem tips', 4, 1.3, { start: 0.88, end: 0.99, phyllotaxy: 'spiral', angle: 30, faceOut: 0.7, tipLeaf: true }),
  ]);
}

function willowBark() {
  return lowBark('Willow Bark', { style: 'furrowed', seed: 41, scale: 20, stretch: 4.5, moss: 0.21, depth: 0.8,
    colorTop: '#62583e', colorCrack: '#30281e', colorVar: '#847759' });
}

function blackWillow() {
  const bark = willowBark();
  const leaf = makeMaterial('leaf', 'Willow Sprays', { kind: 'twig', resolution: 512, variants: 2, shape: 'lanceolate',
    width: 0.28, tip: 0.91, sideTwigs: 3, twigLeaves: 18, leafScale: 0.24, twigSpread: 43, twigWidth: 0.23, twigCurve: 0.32, colorBase: '#505d36', colorTip: '#8a9653', colorVein: '#9ba56e', colorSubsurface: '#c0c77c' });
  return tree('Black Willow', 6107, bark, leaf, { length: 8.5, radius: 0.42, tilt: 11, gnarl: 0.51, flare: 0.85 }, [
    limb('Low spreading forks', { count: 10, start: 0.23, end: 0.93, length: 0.68, radiusRatio: 0.58, angle: 61, upAttraction: 0.26,
      gnarl: 0.54, outward: 0.33, lengthSegments: 6, radialSegments: 5 }, [
      forks('Slender switches', { count: 9, length: 0.55, angle: 50, gravity: 1.35, gravityCurve: [[0, 0.22], [1, 1]],
        upAttraction: 0.02, outward: 0.02, flex: 0.87, lengthSegments: 4 }, [
        // (the switches hang: a card along each that hangs with it, trailing shoots off it, facing out)
        bough(leaf, 'Switch foliage', 2.6, { start: 0.15, end: 0.17, lengthSegments: 3, widthSegments: 1, fold: 0, faceOut: 0.8, flutter: 0.84 }),
        sprays(leaf, 'Trailing foliage', 6, 1.5, { widthScale: 1.1, start: 0.12, end: 0.95, angle: 30, droop: 0.6, curl: 0.3, faceOut: 0.8, flutter: 0.84 }),
      ]), sprays(leaf, 'Inner leaves', 4, 1.6, { start: 0.43, end: 0.95, droop: 0.25, faceOut: 0.7 }),
    ]),
    sprays(leaf, 'Crown shoots', 8, 1.4, { start: 0.8, end: 0.99, phyllotaxy: 'spiral', tipLeaf: true, angle: 35, droop: 0.3, faceOut: 0.7 }),
  ]);
}

function fineCrownWillow() {
  const leaf = makeMaterial('leaf', 'Fine Willow Shoots', {
    kind: 'twig', shape: 'lanceolate', resolution: 512, variants: 3, twigLeaves: 21, sideTwigs: 2,
    leafScale: 0.20, width: 0.25, tip: 0.91, twigSpread: 48, twigCurve: 0.46, twigIrregularity: 0.86,
    twigWidth: 0.21, colorBase: '#405c48', colorTip: '#819665', colorVein: '#9eae76', colorSubsurface: '#aebe73',
    normalStrength: 0.78, roughness: 0.65, translucency: 0.64, colorVariation: 0.47,
  });
  return tree('Black Willow (Fine Crown)', 6107, willowBark(), leaf, {
    length: 8.8, radius: 0.43, tilt: 8, gnarl: 0.42, flare: 0.78,
  }, [
    limb('Spreading forks', { count: 10, start: 0.26, end: 0.94, length: 0.65, radiusRatio: 0.6, angle: 58,
      outward: 0.31, upAttraction: 0.32, gnarl: 0.49, lengthSegments: 6, radialSegments: 5 }, [
      forks('Arching switches', { count: 6, countByLength: false, length: 0.54, start: 0.18, angle: 54, lengthVar: 0.18, gravity: 1.25,
        gravityCurve: [[0, 0.12], [0.55, 0.59], [1, 1]], upAttraction: 0.07, outward: 0.12, flex: 0.8, lengthSegments: 4 }, [
        // (arching switches hang their leaves along the arch: a card bending with each, pendant
        // sprays off it, all facing out of the crown like a curtain)
        bough(leaf, 'Switch foliage', 2.5, { start: 0.2, end: 0.22, lengthSegments: 3, widthSegments: 1, fold: 0, faceOut: 0.8, flutter: 0.8 }),
        sprays(leaf, 'Pendant sprays', 5, 1.45, { countByLength: false, start: 0.12, end: 0.95, widthScale: 1.08, sizeVar: 0.32,
          angle: 34, angleVar: 15, droop: 0.5, curl: 0.35, lengthSegments: 2, flutter: 0.8, cardPuff: 0.23, faceOut: 0.8 }),
      ]),
      sprays(leaf, 'Inner foliage', 5, 1.45, { start: 0.35, end: 0.95, angle: 50, droop: 0.18, faceOut: 0.7 }),
    ]),
    limb('Upper fans', { count: 5, start: 0.74, end: 0.98, length: 0.31, lengthCurve: [[0.74, 1], [1, 0.4]],
      radiusRatio: 0.42, angle: 44, gravity: 0.55, upAttraction: 0.16, gnarl: 0.43, lengthSegments: 3, radialSegments: 3 }, [
      bough(leaf, 'Fan foliage', 1.5, { start: 0.2, end: 0.22, lengthSegments: 2, widthSegments: 1, fold: 0, faceOut: 0.7 }),
      sprays(leaf, 'Crown sprays', 5, 1.2, { start: 0.2, end: 0.95, angle: 45, droop: 0.26, curl: 0.25, faceOut: 0.7 }),
    ]),
  ]);
}

function stormSnag() {
  const bark = lowBark('Weathered Wood', { style: 'furrowed', seed: 48, scale: 24, stretch: 7, moss: 0.06, depth: 0.66,
    colorTop: '#817e77', colorCrack: '#39352f', colorVar: '#b1aba0', normalStrength: 1.5 });
  return tree('Storm Snag', 6108, bark, null, { length: 13.5, radius: 0.38, tilt: 7, gnarl: 0.31, flare: 0.63,
    radiusCurve: [[0, 1], [0.4, 0.67], [0.87, 0.27], [1, 0.045]] }, [
    limb('Stripped limbs', { count: 9, start: 0.32, end: 0.94, length: 0.33, lengthVar: 0.39, angle: 59, angleVar: 23,
      radiusRatio: 0.54, gnarl: 1.1, flex: 0.16, gravity: 0.18, lengthSegments: 5, radialSegments: 5 }, [
      // Four sides keep exposed forks visible when LOD2 drops thin, leaf-covered twigs.
      forks('Bare forks', { count: 4, start: 0.38, length: 0.47, lengthVar: 0.35, gnarl: 0.75, radialSegments: 4, flex: 0.25 }),
    ]),
    limb('Snapped stubs', { count: 5, start: 0.18, end: 0.83, length: 0.08, angle: 83, radiusRatio: 0.47,
      lengthVar: 0.32, radiusCurve: [[0, 1], [0.7, 0.65], [1, 0.10]], lengthSegments: 2, radialSegments: 3 }),
  ]);
}

export const CATACLYSM_PRESETS = {
  catWhitePine: { label: 'Eastern White Pine', group: 'cataclysm', build: whitePine },
  catTulipPoplar: { label: 'Tulip Poplar', group: 'cataclysm', build: tulipPoplar },
  catSwampOak: { label: 'Swamp White Oak', group: 'cataclysm', build: swampOak },
  catRedMaple: { label: 'Autumn Red Maple', group: 'cataclysm', build: redMaple },
  catAmericanElm: { label: 'American Elm', group: 'cataclysm', build: americanElm },
  catRiverBirch: { label: 'River Birch', group: 'cataclysm', build: riverBirch },
  catBlackWillow: { label: 'Black Willow', group: 'cataclysm', build: blackWillow },
  catFineCrownWillow: { label: 'Black Willow (Fine Crown)', group: 'cataclysm', build: fineCrownWillow },
  catStormSnag: { label: 'Storm Snag', group: 'cataclysm', build: stormSnag },
};
