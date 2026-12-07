// Species presets, expressed as nested generator specs.

import { makeMaterial } from './document.js';
import { build, lowBark, lowCard, lowClump, roofCard, shingleCard, twigCard, sprigCard } from './presetUtils.js';
import { CATACLYSM_PRESETS } from './cataclysmPresets.js';

// ---------------------------------------------------------------------------

function oak() {
  const bark = makeMaterial('bark', 'Oak Bark', {
    style: 'furrowed', seed: 4, scale: 20, stretch: 6, depth: 0.85, crackWidth: 0.4, warp: 0.6, detail: 0.9, moss: 0.14,
    colorTop: '#847a67', colorCrack: '#271f19', colorVar: '#a8a191', colorMoss: '#4d5e2a', tileSize: 0.85, tileAspect: 1.6,
    normalStrength: 2.2,
  });
  const leaf = makeMaterial('leaf', 'Oak Twig', {
    kind: 'twig', shape: 'obovate', width: 0.56, tip: 0.2, lobes: 5, lobeDepth: 0.45, serration: 0, petiole: 0.06,
    veins: 6, veinAngle: 48, veinStrength: 0.5, twigLeaves: 10, leafScale: 0.36, twigSpread: 54, twigCurve: 0.28, sideTwigs: 2,
    colorBase: '#355a1f', colorTip: '#4a7428', colorVein: '#7f9e4c', colorSubsurface: '#9fbd3a', colorVariation: 0.45,
    dryness: 0.12, roughness: 0.55, translucency: 0.6, variants: 4,
  });
  return build('Oak', [bark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 1337 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 7.8, radius: 0.52, radiusCurve: [[0, 1], [0.3, 0.74], [0.72, 0.42], [1, 0.14]],
        tilt: 2, gnarl: 0.32, gnarlScale: 0.3, flare: 0.85, flareHeight: 1.35, flareLobes: 7, ripple: 0.06, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Limbs',
        params: {
          count: 10, countByLength: false, start: 0.36, end: 0.96, rotationJitter: 24, length: 0.86,
          lengthCurve: [[0, 0.88], [0.42, 1], [0.75, 0.78], [1, 0.42]], lengthVar: 0.16,
          radiusRatio: 0.65, angle: 66, angleCurve: [[0, 1.12], [0.5, 0.88], [0.85, 0.55], [1, 0.3]], angleVar: 8,
          gravity: 0.28, upAttraction: 0.22, outward: 0.22,
          gnarl: 0.65, gnarlScale: 0.4, collar: 0.7, lengthSegments: 14, radialSegments: 10, flex: 0.35,
        },
        children: [{
          type: 'branches', name: 'Branches',
          params: {
            count: 14, start: 0.14, end: 1, phyllotaxy: 'alternate', rotationJitter: 45, length: 0.5,
            lengthCurve: [[0, 1], [1, 0.48]], radiusRatio: 0.54, angle: 56, angleVar: 13, gravity: 0.3,
            upAttraction: 0.12, outward: 0.16, gnarl: 0.65, gnarlScale: 1.1, lengthSegments: 7, radialSegments: 6, flex: 0.5,
          },
          children: [{
            type: 'branches', name: 'Twigs',
            params: {
              count: 9, start: 0.12, end: 1, phyllotaxy: 'lateral', rotationJitter: 30, length: 0.34,
              lengthCurve: [[0, 1], [1, 0.55]], radiusRatio: 0.48, angle: 56, angleVar: 14, gravity: 0.24,
              upAttraction: 0.05, outward: 0.12, gnarl: 0.48, gnarlScale: 2.5, lengthSegments: 3, radialSegments: 4, flex: 0.7, collar: 0.3,
            },
            children: [{
              type: 'leaves', name: 'Leaf clusters',
              // (an oak twig carries its leaf clusters to both sides and one at its tip, all turned up
              // to the light: a flat spray on every twig, none standing across another)
              params: sprigCard(leaf.id, {
                count: 8, start: 0.14, end: 0.95, tipLeaf: true, scaleToParent: false, size: 0.78, angle: 50, fold: -0.3,
                widthSegments: 2, normalBlend: 0.65, cardPuff: 0.38,
              }),
            }],
          }, {
            type: 'leaves', name: 'Inner foliage',
            params: sprigCard(leaf.id, {
              count: 5, start: 0.3, end: 0.95, scaleToParent: false, size: 0.84, angle: 50, fold: -0.3, widthSegments: 2,
              normalBlend: 0.68, cardPuff: 0.38,
            }),
          }],
        }],
      }],
    }],
  });
}

function birch() {
  const bark = makeMaterial('bark', 'Birch Bark', {
    style: 'birch', seed: 9, scale: 4, stretch: 1.5, depth: 0.45, crackWidth: 0.3, warp: 0.3, detail: 0.4, rings: 0.75, moss: 0.05,
    colorTop: '#e6e1d6', colorCrack: '#24211f', colorVar: '#bdb6a8', colorMoss: '#6b7a3a', roughness: 0.7, tileSize: 0.7, tileAspect: 1.2,
  });
  const twigBark = makeMaterial('bark', 'Birch Shoot Bark', {
    style: 'smooth', seed: 19, scale: 5, stretch: 2, depth: 0.3, crackWidth: 0.2, detail: 0.4, rings: 0.5, moss: 0,
    colorTop: '#4e382c', colorCrack: '#261a14', colorVar: '#634838', roughness: 0.65, tileSize: 0.35, tileAspect: 1.2, resolution: 512,
  });
  const leaf = makeMaterial('leaf', 'Birch Twig', {
    kind: 'twig', shape: 'deltoid', width: 0.7, tip: 0.75, serration: 0.55, teeth: 30, petiole: 0.18, veins: 7,
    veinAngle: 42, twigLeaves: 9, leafScale: 0.32, twigSpread: 48, twigCurve: 0.55, sideTwigs: 1, twigWidth: 0.25,
    colorBase: '#4a7428', colorTip: '#5e8c36', colorVein: '#93b558', colorSubsurface: '#b9d14a',
    colorVariation: 0.35, dryness: 0.08, translucency: 0.7,
  });
  return build('Birch', [bark, twigBark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 4242 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 14.5, radius: 0.21, radiusCurve: [[0, 1], [0.5, 0.6], [1, 0.08]], tilt: 5, gnarl: 0.2, gnarlScale: 0.25,
        flare: 0.35, flareHeight: 0.6, flareLobes: 4, ripple: 0.02, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Branches',
        params: {
          count: 24, start: 0.28, end: 0.97, length: 0.38, lengthCurve: [[0, 0.75], [0.35, 1], [1, 0.28]], radiusRatio: 0.44,
          angle: 48, angleCurve: [[0, 1.12], [1, 0.65]], gravity: 0.4, upAttraction: 0.28, outward: 0.18, gnarl: 0.38, gnarlScale: 0.8,
          lengthSegments: 10, radialSegments: 6, flex: 0.55,
        },
        children: [{
          type: 'branches', name: 'Hanging twigs',
          params: {
            count: 13, start: 0.1, end: 1, length: 0.46, lengthCurve: [[0, 1], [1, 0.5]], radiusRatio: 0.38, angle: 38,
            gravity: 1.45, gravityCurve: [[0, 0.3], [1, 1]], upAttraction: 0, outward: 0.08, gnarl: 0.28, gnarlScale: 2,
            lengthSegments: 5, radialSegments: 4, flex: 0.9, collar: 0.2, material: twigBark.id,
          },
          children: [{
            type: 'leaves', name: 'Leaves',
            // (the hanging twigs carry their leaves all along them, hanging too and turned out of the
            // crown, one at every tip)
            params: sprigCard(leaf.id, {
              count: 8, start: 0.1, end: 0.95, phyllotaxy: 'alternate', tipLeaf: true, scaleToParent: false, size: 0.6, angle: 28,
              droop: 0.28, curl: 0.12, faceOut: 0.8, normalBlend: 0.6, cardPuff: 0.45,
            }),
          }],
        }, {
          type: 'leaves', name: 'Crown foliage',
          params: sprigCard(leaf.id, {
            count: 6, start: 0.3, end: 0.95, phyllotaxy: 'alternate', scaleToParent: false, size: 0.64, angle: 34, droop: 0.18,
            curl: 0.1, faceOut: 0.8, normalBlend: 0.65, cardPuff: 0.45,
          }),
        }],
      }],
    }],
  });
}

function spruce() {
  const bark = makeMaterial('bark', 'Spruce Bark', {
    style: 'plated', seed: 21, scale: 9, stretch: 1.4, depth: 0.5, crackWidth: 0.22, warp: 0.5, detail: 0.6, moss: 0.12,
    colorTop: '#5c4a3e', colorCrack: '#241914', colorVar: '#6e5a4c', tileSize: 0.6, tileAspect: 1.3,
  });
  const needles = makeMaterial('leaf', 'Spruce Needles', {
    kind: 'needles', needleDensity: 0.9, needleLength: 0.3, needleAngle: 62, needleCurve: 0.25, needleWidth: 0.55, sideShoots: 3,
    colorBase: '#1b3a1f', colorTip: '#2f5534', colorVein: '#4f3d2c', colorSubsurface: '#5f8a3a', colorVariation: 0.25,
    dryness: 0.04, roughness: 0.7, translucency: 0.35, alphaCutoff: 0.4,
  });
  const spray = (count, size) => ({
    count, countByLength: true, start: 0.05, end: 1, phyllotaxy: 'alternate', rotationJitter: 40, size,
    sizeCurve: [[0, 1], [0.7, 0.92], [1, 0.68]], sizeVar: 0.2,
    angle: 30, angleVar: 12, faceUp: 0.55, roll: 50, droop: 0.2, fold: 0.35, curl: 0.2,
    widthSegments: 2, lengthSegments: 2, material: needles.id, normalBlend: 0.55,
  });
  return build('Spruce', [bark, needles], {
    type: 'tree', id: 'tree', params: { seed: 777 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 19, radius: 0.3, radiusCurve: [[0, 1], [0.15, 0.8], [1, 0.04]], tilt: 1, gnarl: 0.08, gnarlScale: 0.2,
        flare: 0.5, flareHeight: 0.9, flareLobes: 5, ripple: 0.03, lengthSegments: 32, radialSegments: 12, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Whorls',
        params: {
          count: 105, countByLength: false, start: 0.07, end: 0.985, phyllotaxy: 'whorled', whorlSize: 5, rotationJitter: 16,
          positionJitter: 0.3, length: 0.21, lengthCurve: [[0, 1], [0.55, 0.58], [1, 0.05]], lengthVar: 0.15,
          radiusRatio: 0.2, radiusCurve: [[0, 1], [1, 0.12]], angle: 84, angleCurve: [[0, 1.12], [0.7, 0.92], [1, 0.62]],
          gravity: 0.45, gravityCurve: [[0, 0.1], [0.6, 0.6], [1, 1]], upAttraction: 0.28, outward: 0.12, flatten: 0.12, gnarl: 0.18, gnarlScale: 0.8,
          lengthSegments: 7, radialSegments: 5, collar: 0.4, flex: 0.45,
        },
        children: [{
          type: 'branches', name: 'Hanging shoots',
          params: {
            count: 12, start: 0.08, end: 0.95, phyllotaxy: 'alternate', rotationJitter: 35, length: 0.34,
            lengthCurve: [[0, 0.8], [0.4, 1], [1, 0.35]], radiusRatio: 0.4, angle: 58, angleVar: 12, gravity: 0.9,
            gravityCurve: [[0, 0.3], [1, 1]], upAttraction: 0, outward: 0.05, flatten: 0.2, gnarl: 0.12, lengthSegments: 3, radialSegments: 3,
            collar: 0.2, flex: 0.75,
          },
          children: [{ type: 'leaves', name: 'Needle sprays (shoots)', params: spray(4, 0.56) }],
        }, {
          type: 'leaves', name: 'Needle sprays',
          params: { ...spray(9, 0.65), angle: 22, faceUp: 0.65 },
        }],
      }],
    }],
  });
}

function willow() {
  const bark = makeMaterial('bark', 'Willow Bark', {
    style: 'furrowed', seed: 14, scale: 16, stretch: 5.5, depth: 0.8, crackWidth: 0.38, warp: 0.65, detail: 0.75, moss: 0.18,
    colorTop: '#7d7362', colorCrack: '#312a22', colorVar: '#9a907a', colorMoss: '#4a6128', tileSize: 0.8, tileAspect: 1.5,
  });
  const shootBark = makeMaterial('bark', 'Willow Shoot', {
    style: 'smooth', seed: 18, scale: 5, stretch: 3, depth: 0.2, crackWidth: 0.2, detail: 0.3, rings: 0.15, moss: 0,
    colorTop: '#7a7238', colorCrack: '#45401e', colorVar: '#8f8644', roughness: 0.65, tileSize: 0.3, resolution: 512,
  });
  const leaf = makeMaterial('leaf', 'Willow Curtain', {
    kind: 'twig', shape: 'lanceolate', width: 0.24, tip: 0.85, serration: 0.15, teeth: 36, petiole: 0.06, veins: 8,
    veinAngle: 38, twigLeaves: 15, leafScale: 0.34, twigSpread: 36, twigCurve: 0.35, sideTwigs: 1, twigWidth: 0.2,
    colorBase: '#4c7328', colorTip: '#769c38', colorVein: '#9ebb56', colorSubsurface: '#bdd64b',
    colorVariation: 0.35, dryness: 0.05, translucency: 0.72,
  });
  return build('Weeping Willow', [bark, shootBark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 8080 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 6.2, radius: 0.48, radiusCurve: [[0, 1], [0.35, 0.75], [0.8, 0.45], [1, 0.22]], tilt: 6, gnarl: 0.45, gnarlScale: 0.35,
        flare: 0.75, flareHeight: 1.2, flareLobes: 6, ripple: 0.06, lengthSegments: 18, radialSegments: 12, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Scaffold limbs',
        params: {
          count: 8, countByLength: false, start: 0.42, end: 0.98, length: 0.95, lengthCurve: [[0, 0.9], [0.5, 1], [1, 0.65]],
          radiusRatio: 0.62, angle: 56, angleCurve: [[0, 1.15], [1, 0.55]], gravity: 0.25, upAttraction: 0.35, outward: 0.3,
          gnarl: 0.6, gnarlScale: 0.45, collar: 0.65, lengthSegments: 12, radialSegments: 8, flex: 0.35,
        },
        children: [{
          type: 'branches', name: 'Arching boughs',
          params: {
            count: 9, start: 0.2, end: 1, phyllotaxy: 'alternate', rotationJitter: 45, length: 0.58,
            lengthCurve: [[0, 0.9], [0.5, 1], [1, 0.6]], radiusRatio: 0.5, angle: 48, gravity: 0.75,
            gravityCurve: [[0, 0.15], [0.5, 0.55], [1, 1]], upAttraction: 0.22, outward: 0.25, gnarl: 0.4, gnarlScale: 1,
            lengthSegments: 7, radialSegments: 5, flex: 0.55,
          },
          children: [{
            type: 'branches', name: 'Weeping curtains',
            params: {
              count: 11, start: 0.15, end: 1, length: 0.85, lengthCurve: [[0, 0.85], [0.5, 1], [1, 0.7]], lengthVar: 0.22,
              radiusRatio: 0.32, angle: 35, gravity: 2.3, gravityCurve: [[0, 0.45], [0.4, 0.9], [1, 1]],
              upAttraction: 0, outward: 0.05, gnarl: 0.18, gnarlScale: 1.8, lengthSegments: 6, radialSegments: 3,
              collar: 0.15, flex: 0.95, material: shootBark.id,
            },
            children: [{
              type: 'leaves', name: 'Willow fronds',
              // (each curtain hangs its fronds all along it, down to its tip, turned out of the crown)
              params: sprigCard(leaf.id, {
                count: 7, start: 0.08, end: 0.95, phyllotaxy: 'alternate', tipLeaf: true, scaleToParent: false, size: 0.74,
                angle: 22, droop: 0.45, curl: 0.15, faceOut: 0.85, lengthSegments: 2, flutter: 0.85, normalBlend: 0.6, cardPuff: 0.45,
              }),
            }],
          }],
        }],
      }],
    }],
  });
}

function maple() {
  const bark = makeMaterial('bark', 'Maple Bark', {
    style: 'smooth', seed: 33, scale: 7, stretch: 2.8, depth: 0.38, crackWidth: 0.22, warp: 0.35, detail: 0.55, rings: 0.2, moss: 0.1,
    colorTop: '#595048', colorCrack: '#26201b', colorVar: '#6e6359', colorMoss: '#4a6328', roughness: 0.78, tileSize: 0.55,
  });
  const leaf = makeMaterial('leaf', 'Autumn Maple Twig', {
    kind: 'twig', seed: 19, shape: 'cordate', width: 0.92, tip: 0.65, lobes: 5, lobeDepth: 0.52, serration: 0.35, teeth: 28,
    petiole: 0.16, veins: 5, veinAngle: 52, veinStrength: 0.55, twigLeaves: 9, leafScale: 0.36, twigSpread: 54, twigCurve: 0.22, sideTwigs: 2,
    colorBase: '#b8291e', colorTip: '#e66820', colorVein: '#d98c2b', colorSubsurface: '#f7a531',
    colorVariation: 0.55, dryness: 0.08, roughness: 0.5, translucency: 0.72, variants: 4,
  });
  return build('Autumn Maple', [bark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 5150, leafTint: 0.16 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        count: 2, length: 5.8, lengthVar: 0.12, radius: 0.28, radiusCurve: [[0, 1], [0.35, 0.72], [1, 0.18]],
        spread: 0.12, splay: 14, tilt: 6, gnarl: 0.42, gnarlScale: 0.4, flare: 0.55, flareHeight: 0.85, flareLobes: 5,
        ripple: 0.04, lengthSegments: 16, radialSegments: 10, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Tiered limbs',
        params: {
          count: 7, countByLength: false, start: 0.32, end: 0.98, length: 0.88, lengthCurve: [[0, 0.95], [0.5, 1], [1, 0.55]],
          radiusRatio: 0.62, angle: 64, angleCurve: [[0, 1.15], [1, 0.5]], gravity: 0.22, upAttraction: 0.24, outward: 0.3,
          flatten: 0.22, gnarl: 0.55, gnarlScale: 0.5, collar: 0.55, lengthSegments: 11, radialSegments: 7, flex: 0.4,
        },
        children: [{
          type: 'branches', name: 'Branches',
          params: {
            count: 9, start: 0.15, end: 1, phyllotaxy: 'opposite', rotationJitter: 35, length: 0.52,
            lengthCurve: [[0, 1], [1, 0.5]], radiusRatio: 0.52, angle: 58, gravity: 0.26, upAttraction: 0.08, outward: 0.2,
            flatten: 0.25, gnarl: 0.45, gnarlScale: 1.2, lengthSegments: 5, radialSegments: 4, flex: 0.65,
          },
          children: [{
            type: 'leaves', name: 'Maple clusters',
            // (a maple's branches carry their leaves in pairs along their length and at the tip, spread
            // flat to the light in tiers)
            params: sprigCard(leaf.id, {
              count: 8, start: 0.12, end: 0.95, phyllotaxy: 'opposite', tipLeaf: true, scaleToParent: false, size: 0.8, angle: 52,
              fold: -0.25, widthSegments: 2, normalBlend: 0.68, cardPuff: 0.45,
            }),
          }],
        }, {
          type: 'leaves', name: 'Canopy fill',
          params: sprigCard(leaf.id, {
            count: 4, start: 0.3, end: 0.95, scaleToParent: false, size: 0.9, angle: 52, fold: -0.25, widthSegments: 2,
            normalBlend: 0.72, cardPuff: 0.45,
          }),
        }],
      }],
    }],
  });
}

function palm() {
  const bark = makeMaterial('bark', 'Palm Trunk', {
    style: 'fibrous', seed: 5, scale: 4, stretch: 1, depth: 0.6, crackWidth: 0.4, warp: 0.2, detail: 0.5, rings: 0.85, moss: 0,
    colorTop: '#7d705c', colorCrack: '#352b20', colorVar: '#94846b', tileSize: 1.0, tileAspect: 0.9, roughness: 0.9,
  });
  const crown = makeMaterial('bark', 'Palm Crownshaft', {
    style: 'fibrous', seed: 8, scale: 6, stretch: 1, depth: 0.35, crackWidth: 0.3, warp: 0.3, detail: 0.7, rings: 0.35, moss: 0,
    colorTop: '#6b6a3c', colorCrack: '#3a3420', colorVar: '#857a4e', tileSize: 0.6, tileAspect: 1.2, roughness: 0.8,
  });
  const frond = makeMaterial('leaf', 'Palm Frond', {
    kind: 'frond', leaflets: 44, leafletWidth: 0.4, leafletAngle: 58, leafletDroop: 0.35, gaps: 0.2, variants: 2,
    colorBase: '#3e6a2a', colorTip: '#5c8a35', colorVein: '#9bb35a', colorSubsurface: '#a9c84a', colorVariation: 0.3,
    dryness: 0.18, roughness: 0.45, translucency: 0.55,
  });
  const dead = makeMaterial('leaf', 'Dead Frond', {
    kind: 'frond', seed: 23, leaflets: 40, leafletWidth: 0.32, leafletAngle: 35, leafletDroop: 0.8, gaps: 0.55, variants: 2,
    colorBase: '#6e5a37', colorTip: '#8a7448', colorVein: '#a08a5c', colorSubsurface: '#b09050', colorVariation: 0.35,
    dryness: 0.5, roughness: 0.85, translucency: 0.3,
  });
  const fronds = {
    countByLength: false, phyllotaxy: 'spiral', lengthVar: 0.18, width: 1.5, fold: 28, twist: 20,
    upAttraction: 0.1, rachisRadius: 0.04, sheath: 2.4, rachisMaterial: crown.id,
  };
  return build('Palm', [bark, crown, frond, dead], {
    type: 'tree', id: 'tree', params: { seed: 31337 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 11, radius: 0.24, radiusCurve: [[0, 1], [0.1, 0.85], [1, 0.72]], tilt: 14, gravity: -0.08,
        gnarl: 0.15, gnarlScale: 0.15, upAttraction: 0.25, flare: 0.55, flareHeight: 0.6, flareLobes: 0, ripple: 0.02,
        lengthSegments: 32, radialSegments: 14, material: bark.id,
        crownLength: 1.4, crownBulge: 1.45, crownTop: 0.3, crownMaterial: crown.id,
      },
      children: [{
        type: 'fronds', name: 'Fronds',
        params: {
          ...fronds, count: 22, start: 0.975, end: 1, length: 4.2, lengthCurve: [[0, 0.75], [1, 1]], angle: 58, angleVar: 28,
          gravity: 2.1, gravityCurve: [[0, 0.15], [0.5, 0.6], [1, 1]], material: frond.id,
        },
      }, {
        type: 'fronds', name: 'Dead fronds',
        params: {
          ...fronds, count: 7, start: 0.93, end: 0.965, length: 3.4, width: 1.1, angle: 100, angleVar: 15,
          gravity: 4, gravityCurve: [[0, 0.5], [1, 1]], upAttraction: 0, fold: 45, flutter: 0.2, material: dead.id,
        },
      }],
    }],
  });
}

function shrub() {
  const bark = makeMaterial('bark', 'Shrub Bark', {
    style: 'smooth', seed: 13, scale: 6, stretch: 2.5, depth: 0.35, crackWidth: 0.25, detail: 0.5, rings: 0.3,
    colorTop: '#5e5246', colorCrack: '#2d241d', colorVar: '#6f6355', tileSize: 0.4,
  });
  const leaf = makeMaterial('leaf', 'Shrub Twig', {
    kind: 'twig', shape: 'elliptic', width: 0.5, tip: 0.55, serration: 0.15, petiole: 0.08, veins: 6, twigLeaves: 11,
    leafScale: 0.3, twigSpread: 50, twigCurve: 0.2, sideTwigs: 2, colorBase: '#355f26', colorTip: '#4a7a30',
    colorVein: '#7ea150', colorSubsurface: '#8fbf3a', translucency: 0.6, colorVariation: 0.35,
  });
  return build('Shrub', [bark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 99 },
    children: [{
      type: 'trunk', name: 'Stems',
      params: {
        count: 7, length: 1.9, lengthVar: 0.25, radius: 0.035, radiusCurve: [[0, 1], [1, 0.15]], spread: 0.25, splay: 32,
        tilt: 8, gravity: 0.25, gnarl: 0.5, gnarlScale: 1.5, flare: 0.2, flareHeight: 0.15, flareLobes: 0, sink: 0.05,
        lengthSegments: 12, radialSegments: 6, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Branches',
        params: {
          count: 9, start: 0.15, end: 1, length: 0.5, lengthCurve: [[0, 1], [1, 0.45]], radiusRatio: 0.6, angle: 45,
          gravity: 0.35, upAttraction: 0.3, outward: 0.2, gnarl: 0.6, gnarlScale: 3, lengthSegments: 6, radialSegments: 4, flex: 0.7,
        },
        children: [{
          type: 'leaves', name: 'Leaves',
          // (a shrub's twigs are leafy to their tips, the leaves turned out of the dome)
          params: sprigCard(leaf.id, { count: 7, start: 0.1, end: 0.95, phyllotaxy: 'alternate', tipLeaf: true, scaleToParent: false, size: 0.36, angle: 50, faceOut: 0.7, normalBlend: 0.65, cardPuff: 0.45 }),
        }],
      }, {
        type: 'leaves', name: 'Stem leaves',
        params: sprigCard(leaf.id, { count: 6, start: 0.35, end: 0.97, phyllotaxy: 'spiral', scaleToParent: false, tipLeaf: true, size: 0.34, angle: 60, faceOut: 0.7, normalBlend: 0.65, cardPuff: 0.45 }),
      }],
    }],
  });
}

function grass() {
  const blade = makeMaterial('leaf', 'Grass Blade', {
    kind: 'blade', blades: 1, bladeTaper: 0.65, variants: 4, colorBase: '#3f5f22', colorTip: '#8a9a4a', colorVein: '#6f8a3a',
    colorSubsurface: '#a3b84a', colorVariation: 0.35, dryness: 0.2, roughness: 0.6, translucency: 0.6, alphaCutoff: 0.4,
  });
  return build('Grass', [blade], {
    type: 'tree', id: 'tree', params: { seed: 5 },
    children: [{
      type: 'grass', name: 'Clump',
      params: { count: 90, height: 0.55, heightVar: 0.4, spread: 0.22, width: 0.02, lean: 25, curvature: 1.0, material: blade.id },
    }],
  });
}

// ---------------------------------------------------------------------------
// City builder templates: low-poly trees meant to be instanced by the thousand.
// Budget ~1-3k triangles at LOD0. The tricks: only two or three wood levels with
// 3-8 radial segments, and no twig level at all — big single-quad "foliage clump" cards
// (a whole leafy sub-branch per card) sit directly on the branches, with strong canopy
// normals so the crown still shades like a volume. 512px bark keeps many species cheap.
// Wood marked 3-sided and terminal is dropped at the far LOD (see export/lod.js).

function cityLinden() {
  const bark = lowBark('Linden Bark', {
    style: 'furrowed', seed: 31, scale: 14, stretch: 5, depth: 0.55, crackWidth: 0.3, warp: 0.5, detail: 0.6, moss: 0.08,
    colorTop: '#6a6156', colorCrack: '#2a231d', colorVar: '#7d7366', tileSize: 0.7, tileAspect: 1.8,
  });
  const leaf = lowClump('Linden Foliage', {
    shape: 'cordate', width: 0.8, tip: 0.55, serration: 0.35, teeth: 34, petiole: 0.15, veins: 6, veinAngle: 45,
    colorBase: '#3d6624', colorTip: '#557f2e', colorVein: '#86a656', colorSubsurface: '#a6c443',
  });
  return build('City Linden', [bark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 2101 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 9, radius: 0.22, radiusCurve: [[0, 1], [0.3, 0.8], [1, 0.25]], tilt: 2, gnarl: 0.15, gnarlScale: 0.3,
        flare: 0.4, flareHeight: 0.6, flareLobes: 0, ripple: 0.03, sink: 0.15, lengthSegments: 8, radialSegments: 7, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Limbs',
        params: {
          count: 8, countByLength: false, start: 0.33, end: 0.95, length: 0.48, lengthCurve: [[0, 0.85], [0.35, 1], [1, 0.35]],
          lengthVar: 0.15, radiusRatio: 0.55, angle: 52, angleCurve: [[0, 1.15], [1, 0.55]], angleVar: 8, gravity: 0.15,
          upAttraction: 0.35, outward: 0.2, gnarl: 0.35, gnarlScale: 0.5, collar: 0.4, lengthSegments: 5, radialSegments: 5, flex: 0.4,
        },
        children: [{
          type: 'branches', name: 'Branches',
          params: {
            count: 6, start: 0.25, end: 0.95, phyllotaxy: 'alternate', rotationJitter: 50, length: 0.5, lengthCurve: [[0, 1], [1, 0.6]],
            radiusRatio: 0.5, angle: 50, angleVar: 15, gravity: 0.28, upAttraction: 0.14, outward: 0.15, gnarl: 0.4, gnarlScale: 1.2, collar: 0.2,
            lengthSegments: 3, radialSegments: 3, flex: 0.65,
          },
          // (a linden's dense oval crown: every branch leafy along its length, a card on it and two
          // side shoots; the limbs carry shoots inside, the leader a tuft at the top)
          children: [
            { type: 'leaves', name: 'Foliage cards', params: twigCard(leaf.id, { start: 0.15, end: 0.17, size: 2.0 }) },
            // (the side shoots are folded roofs too, so none reads as a line seen from its edge)
            { type: 'leaves', name: 'Side shoots', params: sprigCard(leaf.id, { count: 3, start: 0.2, end: 0.85, size: 1.55, widthSegments: 2, fold: -0.45 }) },
          ],
        }, {
          type: 'leaves', name: 'Inner cards', params: sprigCard(leaf.id, { count: 3, start: 0.35, end: 0.9, scaleToParent: false, size: 1.65, widthSegments: 2, fold: -0.45 }),
        }, {
          // (the limbs' own tips carry a card too: no limb ends bare above its branches)
          type: 'leaves', name: 'Limb ends', params: twigCard(leaf.id, { start: 0.6, end: 0.62, size: 1.8 }),
        }],
      }, {
        type: 'leaves', name: 'Crown top', params: sprigCard(leaf.id, { count: 4, start: 0.86, end: 0.99, phyllotaxy: 'spiral', scaleToParent: false, tipLeaf: true, size: 1.5, angle: 40, faceOut: 0.6 }),
      }],
    }],
  });
}

function cityPlane() {
  const bark = lowBark('Plane Bark', {
    // birch style for its flaking patches: plane camouflage is the same pattern in olive and cream
    style: 'birch', seed: 44, scale: 3, stretch: 1.2, depth: 1, crackWidth: 0.15, warp: 0.7, detail: 0.3, rings: 0, moss: 0,
    colorTop: '#7a7354', colorCrack: '#48422c', colorVar: '#8c8565', roughness: 1, tileSize: 1.2, tileAspect: 1.1, normalStrength: 0.8,
  });
  const leaf = lowClump('Plane Foliage', {
    shape: 'cordate', width: 1.0, tip: 0.6, lobes: 5, lobeDepth: 0.4, serration: 0.1, petiole: 0.2, veins: 5, veinAngle: 55,
    clumpLeaves: 90, clumpLeafSize: 0.14, colorBase: '#3a5f22', colorTip: '#4f772b', colorVein: '#8aa457', colorSubsurface: '#9fbd3f',
  });
  return build('City Plane', [bark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 2202 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 8, radius: 0.36, radiusCurve: [[0, 1], [0.35, 0.78], [1, 0.3]], tilt: 4, gnarl: 0.2, gnarlScale: 0.25,
        flare: 0.45, flareHeight: 0.8, flareLobes: 0, ripple: 0.04, sink: 0.15, lengthSegments: 8, radialSegments: 8, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Limbs',
        params: {
          count: 6, countByLength: false, start: 0.4, end: 0.92, length: 0.85, lengthCurve: [[0, 1], [1, 0.6]], lengthVar: 0.15,
          radiusRatio: 0.62, angle: 55, angleCurve: [[0, 1.1], [1, 0.7]], angleVar: 10, gravity: 0.2, upAttraction: 0.3, outward: 0.2,
          gnarl: 0.5, gnarlScale: 0.35, collar: 0.5, lengthSegments: 6, radialSegments: 6, flex: 0.35,
        },
        children: [{
          type: 'branches', name: 'Branches',
          params: {
            count: 7, start: 0.2, end: 0.95, phyllotaxy: 'alternate', rotationJitter: 50, length: 0.42, lengthCurve: [[0, 1], [1, 0.55]],
            radiusRatio: 0.5, angle: 52, angleVar: 15, gravity: 0.3, upAttraction: 0.14, outward: 0.15, gnarl: 0.5, gnarlScale: 1, collar: 0.2,
            lengthSegments: 3, radialSegments: 3, flex: 0.6,
          },
          // (a plane's broad crown of big leaves: a large card along every branch and two side shoots)
          children: [
            { type: 'leaves', name: 'Foliage cards', params: twigCard(leaf.id, { start: 0.15, end: 0.17, size: 2.3 }) },
            { type: 'leaves', name: 'Side shoots', params: sprigCard(leaf.id, { count: 4, start: 0.2, end: 0.85, size: 1.9 }) },
          ],
        }, {
          type: 'leaves', name: 'Inner cards', params: sprigCard(leaf.id, { count: 4, start: 0.4, end: 0.95, scaleToParent: false, size: 1.9 }),
        }],
      }],
    }],
  });
}

function cityPoplar() {
  const bark = lowBark('Poplar Bark', {
    style: 'furrowed', seed: 52, scale: 10, stretch: 6, depth: 0.6, crackWidth: 0.35, warp: 0.4, detail: 0.5, moss: 0.05,
    colorTop: '#6e695c', colorCrack: '#2b2721', colorVar: '#837d6d', tileSize: 0.6, tileAspect: 2,
  });
  const leaf = lowClump('Poplar Foliage', {
    shape: 'deltoid', width: 0.85, tip: 0.6, serration: 0.4, teeth: 26, petiole: 0.22, veins: 6, veinAngle: 45,
    clumpWidth: 0.75, colorBase: '#3f6a25', colorTip: '#5a8a33', colorVein: '#8eaf55', colorSubsurface: '#b2cf45',
  });
  return build('City Poplar', [bark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 2303 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 16, radius: 0.24, radiusCurve: [[0, 1], [0.3, 0.75], [1, 0.08]], tilt: 1, gnarl: 0.1, gnarlScale: 0.2,
        flare: 0.4, flareHeight: 0.6, flareLobes: 0, ripple: 0.03, sink: 0.15, lengthSegments: 10, radialSegments: 7, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Upright branches',
        params: {
          count: 20, countByLength: false, start: 0.12, end: 0.95, length: 0.2, lengthCurve: [[0, 0.7], [0.35, 1], [1, 0.4]],
          lengthVar: 0.2, radiusRatio: 0.4, angle: 28, angleVar: 8, gravity: 0, upAttraction: 1.1, outward: 0, gnarl: 0.25, gnarlScale: 0.8,
          collar: 0.3, lengthSegments: 3, radialSegments: 3, flex: 0.55,
        },
        // (a column: its short upright branches and the trunk are clad in cards that turn their faces
        // out of the column and overlap like shingles; a card along each branch would stand edge-on)
        children: [{ type: 'leaves', name: 'Foliage cards', params: shingleCard(leaf.id, { count: 6, size: 1.5, angle: 30 }) }],
      }, {
        type: 'leaves', name: 'Trunk cards', params: shingleCard(leaf.id, { count: 14, start: 0.15, size: 1.5, angle: 35 }),
      }],
    }],
  });
}

function cityOak() {
  const bark = lowBark('Oak Bark', {
    style: 'furrowed', seed: 4, scale: 16, stretch: 6, depth: 0.85, crackWidth: 0.4, warp: 0.6, detail: 0.7, moss: 0.12,
    colorTop: '#776c5c', colorCrack: '#221a14', colorVar: '#999081', colorMoss: '#4a5c28', tileSize: 0.85, tileAspect: 1.6, normalStrength: 2,
  });
  const leaf = lowClump('Oak Foliage', {
    shape: 'obovate', width: 0.58, tip: 0.2, lobes: 5, lobeDepth: 0.45, serration: 0, petiole: 0.06, veins: 6, veinAngle: 48,
    clumpLeafSize: 0.14, colorBase: '#2d521a', colorTip: '#487326', colorVein: '#7c9c48', colorSubsurface: '#9ec238', dryness: 0.12,
  });
  return build('City Oak', [bark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 2404 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 8.6, radius: 0.5, radiusCurve: [[0, 1], [0.28, 0.76], [0.5, 0.58], [0.8, 0.28], [1, 0.1]], tilt: 4, gnarl: 0.36, gnarlScale: 0.32,
        flare: 0.8, flareHeight: 1.2, flareLobes: 5, ripple: 0.05, sink: 0.2, lengthSegments: 8, radialSegments: 8, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Main boughs',
        params: {
          count: 8, countByLength: false, start: 0.34, end: 0.9, length: 0.72, lengthCurve: [[0, 0.96], [0.5, 1], [1, 0.62]], lengthVar: 0.18,
          radiusRatio: 0.62, angle: 70, angleCurve: [[0, 1.15], [0.55, 0.92], [1, 0.55]], angleVar: 9, gravity: 0.32, upAttraction: 0.22, outward: 0.32,
          gnarl: 0.68, gnarlScale: 0.42, collar: 0.65, lengthSegments: 7, radialSegments: 6, flex: 0.35,
        },
        children: [{
          type: 'branches', name: 'Branches',
          params: {
            count: 7, start: 0.16, end: 1, phyllotaxy: 'lateral', rotationJitter: 22, length: 0.46, lengthCurve: [[0, 1], [1, 0.52]],
            radiusRatio: 0.5, angle: 62, angleVar: 14, gravity: 0.34, upAttraction: 0.04, outward: 0.22, gnarl: 0.65, gnarlScale: 1.0, collar: 0.28,
            lengthSegments: 3, radialSegments: 3, flex: 0.6,
          },
          // (a park oak's wide crown of level boughs: a big flat card along every branch, its side
          // shoots spread to both sides in the same plane)
          children: [
            { type: 'leaves', name: 'Canopy clouds', params: twigCard(leaf.id, { start: 0.12, end: 0.14, size: 2.7, faceOut: 0.6, normalBlend: 0.8, cardPuff: 0.58 }) },
            // (more, smaller side shoots, each a folded roof lying with its branch: none stands as a line)
            { type: 'leaves', name: 'Side clouds', params: sprigCard(leaf.id, { count: 4, start: 0.15, end: 0.9, size: 1.85, angle: 40, faceOut: 0.6, widthSegments: 2, fold: -0.45, normalBlend: 0.8, cardPuff: 0.58 }) },
          ],
        }, {
          type: 'leaves', name: 'Inner clouds', params: sprigCard(leaf.id, { count: 3, start: 0.3, end: 0.9, scaleToParent: false, size: 2.0, angle: 40, faceOut: 0.6, widthSegments: 2, fold: -0.45, normalBlend: 0.8, cardPuff: 0.58 }),
        }, {
          // (each bough's own tip carries a card: no bough ends bare beyond its branches)
          type: 'leaves', name: 'Bough ends', params: twigCard(leaf.id, { start: 0.55, end: 0.57, size: 2.8, faceOut: 0.6, normalBlend: 0.8, cardPuff: 0.58 }),
        }],
      }, {
        type: 'branches', name: 'Crown boughs',
        params: {
          count: 4, countByLength: false, start: 0.74, end: 0.99, length: 0.45, lengthCurve: [[0, 1], [1, 0.65]],
          radiusRatio: 0.5, angle: 58, angleVar: 10, gravity: 0.24, upAttraction: 0.1, outward: 0.18, gnarl: 0.55, gnarlScale: 0.6, collar: 0.5,
          lengthSegments: 4, radialSegments: 4, flex: 0.45,
        },
        children: [
          { type: 'leaves', name: 'Upper dome', params: twigCard(leaf.id, { start: 0.2, end: 0.22, size: 2.5, faceOut: 0.6, normalBlend: 0.82, cardPuff: 0.58 }) },
          { type: 'leaves', name: 'Upper side clouds', params: sprigCard(leaf.id, { count: 4, start: 0.2, end: 0.85, size: 1.7, angle: 40, faceOut: 0.6, widthSegments: 2, fold: -0.45, normalBlend: 0.82, cardPuff: 0.58 }) },
        ],
      }],
    }],
  });
}

function nordmannFir() {
  const bark = lowBark('Fir Bark', {
    style: 'plated', seed: 21, scale: 9, stretch: 2, depth: 0.44, crackWidth: 0.2, warp: 0.45, detail: 0.52, moss: 0.08,
    colorTop: '#6a675b', colorCrack: '#352e24', colorVar: '#807a6c', tileSize: 0.6, tileAspect: 1.4,
  });
  const needles = makeMaterial('leaf', 'Nordmann Fir Bough', {
    kind: 'fir', tintShootTips: true, needleDensity: 0.72, needleLength: 0.135, needleAngle: 69, needleCurve: 0.2, needleWidth: 0.72, sideShoots: 8,
    colorBase: '#244632', colorTip: '#749462', colorVein: '#4b5139', colorSubsurface: '#829367', colorVariation: 0.42,
    dryness: 0.015, roughness: 0.56, translucency: 0.36, alphaCutoff: 0.36, variants: 1, resolution: 512,
  });
  // Size follows height on the trunk: the lowest tier clears the ground and the last tier meets the leader.
  const crownProfile = [[0, 0.79], [0.15, 1], [0.39, 0.93], [0.68, 0.57], [0.88, 0.245], [1, 0.025]];
  const bough = (params) => lowCard(needles.id, {
    countByLength: false, tipLeaf: false, sizeCurve: crownProfile, sizeVar: 0.09, widthScale: 1.1,
    angle: 99, angleVar: 9, faceUp: 1, roll: 23, fold: -0.26, curl: -0.38, twist: 0.15, droop: 0.05,
    lengthSegments: 2, widthSegments: 2, flutter: 0.22, cardPuff: 0.13, normalBlend: 0.63, ...params,
  });
  return build('Nordmann Fir', [bark, needles], {
    type: 'tree', id: 'tree', params: { seed: 2505 },
    children: [{
      type: 'trunk', name: 'Central leader',
      params: {
        length: 13, lengthVar: 0.04, radius: 0.22, radiusCurve: [[0, 1], [0.18, 0.83], [0.74, 0.34], [1, 0.02]],
        tilt: 0.6, gnarl: 0.035, gnarlScale: 0.2, flare: 0.35, flareHeight: 0.6, flareLobes: 0, ripple: 0.02,
        sink: 0.12, lengthSegments: 9, radialSegments: 6, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Whorled boughs',
        params: {
          count: 40, countByLength: false, start: 0.12, end: 0.995, phyllotaxy: 'whorled', whorlSize: 4, rotationJitter: 15,
          positionJitter: 0.33, length: 0.285, lengthCurve: crownProfile, lengthVar: 0.1,
          angle: 108, angleCurve: [[0, 1], [0.45, 0.88], [0.85, 0.75], [1, 0.53]], angleVar: 6,
          gravity: 0.28, gravityCurve: [[0, 1], [1, 0]], upAttraction: 0.30, radiusRatio: 0.28, radiusCurve: [[0, 1], [0.55, 0.58], [1, 0.12]],
          gnarl: 0.06, flex: 0.45, lengthSegments: 2, radialSegments: 3,
        },
        children: [{
          type: 'leaves', name: 'Main needle fans',
          params: bough({ count: 1, start: 0, end: 0.015, size: 4.22, sizeVar: 0.035, sizeCurve: [[0, 1], [1, 1]], scaleToParent: true, follow: true,
            widthScale: 1.18, angle: 1, angleVar: 1, roll: 22, droop: 0, curl: -0.16, widthSegments: 1, lodPolicy: 'keep' }),
        }, {
          type: 'leaves', name: 'Forked sprays',
          params: lowCard(needles.id, { count: 4, tipLeaf: false, start: 0.16, end: 0.95, phyllotaxy: 'lateral', rotationJitter: 27,
            size: 2.02, scaleToParent: true, sizeVar: 0.18, sizeCurve: [[0, 1], [0.7, 0.83], [1, 0.56]], widthScale: 1.08, angle: 54, angleVar: 10,
            faceUp: 0.9, roll: 28, fold: -0.12, droop: 0.03, curl: -0.23, cardPuff: 0.12, normalBlend: 0.58,
            flutter: 0.25, lodPolicy: 'detail' }),
        }],
      }, {
        type: 'leaves', name: 'Short interwhorl boughs',
        params: bough({ count: 72, start: 0.155, end: 0.99, phyllotaxy: 'spiral', rotationJitter: 13,
          size: 3.8, sizeVar: 0.14, widthScale: 1.26, angle: 105, angleVar: 12, roll: 33, curl: -0.35, fold: 0, lengthSegments: 1, widthSegments: 1, lodPolicy: 'detail' }),
      }, {
        type: 'leaves', name: 'Rising inner shoots',
        params: bough({ count: 64, start: 0.11, end: 0.98, size: 3.0, angle: 43, angleVar: 10, roll: 32,
          faceUp: 0.7, widthScale: 1.15, fold: 0, droop: 0, curl: 0.18, lengthSegments: 1, widthSegments: 1 }),
      }, {
        type: 'leaves', name: 'Upright shoots',
        params: bough({ count: 28, start: 0.83, end: 1, tipLeaf: true, size: 0.98, sizeCurve: [[0.83, 1], [0.95, 0.64], [1, 0.28]],
          angle: 58, droop: 0, roll: 22, widthScale: 0.83, lengthSegments: 1, widthSegments: 1 }),
      }],
    }],
  }, 'City Conifer'); // Keep the original node IDs and seeded geometry.
}

function cityPine() {
  const bark = lowBark('Pine Bark', {
    style: 'plated', seed: 27, scale: 7, stretch: 1.6, depth: 0.55, crackWidth: 0.25, warp: 0.5, detail: 0.6, moss: 0.05,
    colorTop: '#7a5136', colorCrack: '#2e1c12', colorVar: '#94603c', tileSize: 0.6, tileAspect: 1.4,
  });
  const needles = makeMaterial('leaf', 'Pine Needles', {
    kind: 'needles', seed: 31, needleDensity: 0.7, needleLength: 0.34, needleAngle: 58, needleCurve: 0.15, needleWidth: 0.5,
    sideShoots: 4, colorBase: '#2a4a26', colorTip: '#4a6e3a', colorVein: '#5a4030', colorSubsurface: '#7a9a45',
    colorVariation: 0.3, dryness: 0.06, roughness: 0.7, translucency: 0.35, alphaCutoff: 0.4,
  });
  return build('City Pine', [bark, needles], {
    type: 'tree', id: 'tree', params: { seed: 2555 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 14, radius: 0.22, radiusCurve: [[0, 1], [0.2, 0.8], [1, 0.12]], tilt: 5, gnarl: 0.18, gnarlScale: 0.2,
        flare: 0.4, flareHeight: 0.6, flareLobes: 0, ripple: 0.03, sink: 0.15, lengthSegments: 10, radialSegments: 6, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Crown limbs',
        params: {
          count: 24, countByLength: false, start: 0.55, end: 0.97, phyllotaxy: 'whorled', whorlSize: 3, rotationJitter: 40,
          positionJitter: 0.5, length: 0.33, lengthCurve: [[0, 0.8], [0.4, 1], [1, 0.35]], lengthVar: 0.25, radiusRatio: 0.35,
          angle: 68, angleCurve: [[0, 1.15], [1, 0.6]], angleVar: 12, gravity: 0.15, upAttraction: 0.45, gnarl: 0.45,
          gnarlScale: 0.6, collar: 0.3, lengthSegments: 3, radialSegments: 3, flex: 0.45,
        },
        children: [{
          type: 'leaves', name: 'Needle cards',
          params: lowCard(needles.id, {
            count: 7, start: 0.15, phyllotaxy: 'alternate', size: 1.8, angle: 40, faceUp: 0.75, roll: 40, droop: 0.05,
            fold: 0.25, normalBlend: 0.65,
          }),
        }],
      }, {
        type: 'leaves', name: 'Leader cards',
        params: lowCard(needles.id, { count: 5, start: 0.86, size: 1.3, angle: 25, faceUp: 0.5, normalBlend: 0.65 }),
      }],
    }],
  });
}

function cityBirch() {
  const bark = lowBark('Birch Bark', {
    style: 'birch', seed: 9, scale: 4, stretch: 1.5, depth: 0.45, crackWidth: 0.3, warp: 0.3, detail: 0.4, rings: 0.75, moss: 0.05,
    colorTop: '#e6e1d6', colorCrack: '#24211f', colorVar: '#bdb6a8', colorMoss: '#6b7a3a', roughness: 0.7, tileSize: 0.7, tileAspect: 1.2,
  });
  const shootBark = lowBark('Birch Shoot', {
    style: 'smooth', seed: 19, scale: 5, stretch: 2, depth: 0.25, crackWidth: 0.2, detail: 0.4, rings: 0.45, moss: 0,
    colorTop: '#523b2e', colorCrack: '#261a14', colorVar: '#664a3a', roughness: 0.65, tileSize: 0.35,
  });
  const leaf = lowClump('Birch Foliage', {
    shape: 'deltoid', width: 0.7, tip: 0.75, serration: 0.55, teeth: 30, petiole: 0.18, veins: 7, veinAngle: 42,
    clumpLeaves: 140, clumpLeafSize: 0.095, clumpWidth: 0.82, twigWidth: 0.2,
    colorBase: '#4a7428', colorTip: '#5e8c36', colorVein: '#93b558', colorSubsurface: '#b9d14a', colorVariation: 0.35, translucency: 0.7,
  });
  return build('City Birch', [bark, shootBark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 2606 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 12, radius: 0.16, radiusCurve: [[0, 1], [0.5, 0.6], [1, 0.08]], tilt: 5, gnarl: 0.2, gnarlScale: 0.25,
        flare: 0.3, flareHeight: 0.5, flareLobes: 0, ripple: 0.02, sink: 0.12, lengthSegments: 9, radialSegments: 6, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Branches',
        params: {
          count: 18, countByLength: false, start: 0.28, end: 0.96, length: 0.38, lengthCurve: [[0, 0.75], [0.35, 1], [1, 0.32]],
          radiusRatio: 0.45, angle: 50, angleCurve: [[0, 1.1], [1, 0.7]], gravity: 0.65, gravityCurve: [[0, 0.2], [1, 1]],
          upAttraction: 0.22, outward: 0.18, gnarl: 0.35, gnarlScale: 0.8, collar: 0.3, lengthSegments: 4, radialSegments: 3, flex: 0.7,
          material: shootBark.id,
        },
        children: [{
          type: 'leaves', name: 'Hanging cards',
          // (as the forest birch: a card bending down with the outer half of every branch, drooping
          // shoots off it, all turned out of the crown)
          params: twigCard(leaf.id, { start: 0.32, end: 0.34, size: 2.4, widthScale: 0.8, lengthSegments: 2, faceOut: 0.75 }),
        }, {
          type: 'leaves', name: 'Hanging shoots',
          params: sprigCard(leaf.id, { count: 6, start: 0.12, end: 0.9, size: 1.45, angle: 40, droop: 0.45, curl: 0.25, faceOut: 0.75 }),
        }],
      }, {
        type: 'leaves', name: 'Crown top', params: sprigCard(leaf.id, { count: 4, start: 0.86, end: 0.99, phyllotaxy: 'spiral', scaleToParent: false, tipLeaf: true, size: 1.2, angle: 30, droop: 0.15, faceOut: 0.75 }),
      }],
    }],
  });
}

function cityCherry() {
  const bark = lowBark('Cherry Bark', {
    style: 'smooth', seed: 61, scale: 5, stretch: 1.2, depth: 0.3, crackWidth: 0.2, detail: 0.4, rings: 0.6, moss: 0.05,
    colorTop: '#5a3f38', colorCrack: '#2a1c19', colorVar: '#6e4f45', roughness: 0.6, tileSize: 0.5, tileAspect: 1,
  });
  const blossom = lowClump('Cherry Blossom', {
    seed: 17, shape: 'elliptic', width: 0.85, tip: 0.15, serration: 0, petiole: 0.1, veins: 3, veinStrength: 0.15,
    clumpLeaves: 160, clumpLeafSize: 0.08, twigWidth: 0.2,
    colorBase: '#f0889e', colorTip: '#f8bcc8', colorVein: '#b8607f', colorSubsurface: '#ffc9dc', colorVariation: 0.3,
    dryness: 0, roughness: 0.65, translucency: 0.7,
  });
  return build('City Cherry', [bark, blossom], {
    type: 'tree', id: 'tree', params: { seed: 2707, leafTint: 0.08 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 3.2, radius: 0.18, radiusCurve: [[0, 1], [0.5, 0.8], [1, 0.45]], tilt: 6, gnarl: 0.35, gnarlScale: 0.5,
        flare: 0.35, flareHeight: 0.4, flareLobes: 0, ripple: 0.03, sink: 0.1, lengthSegments: 5, radialSegments: 7, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Scaffold limbs',
        params: {
          count: 5, countByLength: false, start: 0.75, end: 1, length: 1.15, lengthCurve: [[0, 1], [1, 0.85]], lengthVar: 0.15,
          radiusRatio: 0.7, angle: 42, angleVar: 10, gravity: 0.15, upAttraction: 0.25, gnarl: 0.55, gnarlScale: 0.6,
          collar: 0.4, lengthSegments: 5, radialSegments: 5, flex: 0.4,
        },
        children: [{
          type: 'branches', name: 'Branches',
          params: {
            count: 6, start: 0.25, end: 1, phyllotaxy: 'alternate', rotationJitter: 50, length: 0.55, lengthCurve: [[0, 1], [1, 0.5]],
            radiusRatio: 0.5, angle: 55, angleVar: 15, gravity: 0.35, upAttraction: 0.15, gnarl: 0.6, gnarlScale: 1.4, collar: 0.2,
            lengthSegments: 3, radialSegments: 3, flex: 0.65,
          },
          // (blossom sits all along a cherry's spreading branches: a card on each, side shoots off it)
          children: [
            { type: 'leaves', name: 'Blossom cards', params: twigCard(blossom.id, { start: 0.15, end: 0.17, size: 1.6 }) },
            { type: 'leaves', name: 'Blossom shoots', params: sprigCard(blossom.id, { count: 3, start: 0.25, end: 0.85, size: 1.3 }) },
          ],
        }, {
          type: 'leaves', name: 'Inner cards', params: sprigCard(blossom.id, { count: 3, start: 0.35, end: 0.95, scaleToParent: false, size: 1.3 }),
        }],
      }],
    }],
  });
}

function cityPalm() {
  const bark = lowBark('Palm Trunk', {
    style: 'fibrous', seed: 5, scale: 4, stretch: 1, depth: 0.6, crackWidth: 0.4, warp: 0.2, detail: 0.5, rings: 0.85, moss: 0,
    colorTop: '#7d705c', colorCrack: '#352b20', colorVar: '#94846b', tileSize: 1.0, tileAspect: 0.9, roughness: 0.9,
  });
  const crown = lowBark('Palm Crownshaft', {
    style: 'fibrous', seed: 8, scale: 6, stretch: 1, depth: 0.35, crackWidth: 0.3, warp: 0.3, detail: 0.7, rings: 0.35, moss: 0,
    colorTop: '#6b6a3c', colorCrack: '#3a3420', colorVar: '#857a4e', tileSize: 0.6, tileAspect: 1.2, roughness: 0.8,
  });
  const frond = makeMaterial('leaf', 'Palm Frond', {
    kind: 'frond', leaflets: 40, leafletWidth: 0.4, leafletAngle: 58, leafletDroop: 0.35, gaps: 0.2, variants: 2,
    colorBase: '#3e6a2a', colorTip: '#5c8a35', colorVein: '#9bb35a', colorSubsurface: '#a9c84a', colorVariation: 0.3,
    dryness: 0.18, roughness: 0.45, translucency: 0.55, resolution: 512,
  });
  return build('City Palm', [bark, crown, frond], {
    type: 'tree', id: 'tree', params: { seed: 2808 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 10, radius: 0.22, radiusCurve: [[0, 1], [0.1, 0.85], [1, 0.72]], tilt: 8, gravity: -0.05,
        gnarl: 0.12, gnarlScale: 0.15, upAttraction: 0.2, flare: 0.5, flareHeight: 0.5, flareLobes: 0, ripple: 0.02, sink: 0.15,
        lengthSegments: 8, radialSegments: 7, material: bark.id, crownLength: 1.2, crownBulge: 1.4, crownTop: 0.3, crownMaterial: crown.id,
      },
      children: [{
        type: 'fronds', name: 'Fronds',
        params: {
          count: 14, countByLength: false, start: 0.975, end: 1, phyllotaxy: 'spiral', length: 3.8, lengthCurve: [[0, 0.75], [1, 1]],
          lengthVar: 0.18, width: 1.6, angle: 58, angleVar: 25, fold: 28, twist: 20, gravity: 2, gravityCurve: [[0, 0.15], [0.5, 0.6], [1, 1]],
          upAttraction: 0.1, rachisRadius: 0.04, sheath: 2, rachisMaterial: crown.id, lengthSegments: 6, widthSegments: 1, material: frond.id,
        },
      }],
    }],
  });
}

function citySapling() {
  const bark = lowBark('Sapling Bark', {
    style: 'smooth', seed: 71, scale: 5, stretch: 2.5, depth: 0.3, crackWidth: 0.2, detail: 0.4, rings: 0.2, moss: 0,
    colorTop: '#6b5e4e', colorCrack: '#30271f', colorVar: '#7c6e5c', tileSize: 0.3,
  });
  const leaf = lowClump('Sapling Foliage', {
    shape: 'ovate', width: 0.6, tip: 0.55, serration: 0.3, petiole: 0.12, veins: 6, clumpLeaves: 70, clumpLeafSize: 0.14,
    colorBase: '#456f28', colorTip: '#5f8f34', colorVein: '#8fb158', colorSubsurface: '#b0cf45',
  });
  return build('City Sapling', [bark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 2909 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 4.2, radius: 0.055, radiusCurve: [[0, 1], [1, 0.25]], tilt: 2, gnarl: 0.1, gnarlScale: 0.4,
        flare: 0.2, flareHeight: 0.2, flareLobes: 0, ripple: 0.01, sink: 0.08, lengthSegments: 5, radialSegments: 5, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Branches',
        params: {
          count: 7, countByLength: false, start: 0.5, end: 0.95, length: 0.3, lengthCurve: [[0, 1], [1, 0.5]], lengthVar: 0.2,
          radiusRatio: 0.5, angle: 52, angleVar: 10, gravity: 0.2, upAttraction: 0.2, gnarl: 0.3, gnarlScale: 1.5, collar: 0.2,
          lengthSegments: 3, radialSegments: 3, flex: 0.8,
        },
        // A young tree's few branches each carry their leaves along their whole length: a card
        // on the branch and two side shoots, one leafy spray a branch.
        children: [
          { type: 'leaves', name: 'Branch foliage', params: twigCard(leaf.id, { size: 1.25 }) },
          { type: 'leaves', name: 'Side shoots', params: sprigCard(leaf.id, { count: 2, size: 0.75 }) },
        ],
      }, {
        // (the leader ends in a tuft of shoots round its tip, facing out)
        type: 'leaves', name: 'Leader shoots', params: sprigCard(leaf.id, { count: 3, start: 0.84, end: 0.97, phyllotaxy: 'spiral', scaleToParent: false, tipLeaf: true, size: 0.7, angle: 35, faceOut: 0.8 }),
      }],
    }],
  });
}

function cityShrub() {
  const bark = lowBark('Shrub Bark', {
    style: 'smooth', seed: 13, scale: 6, stretch: 2.5, depth: 0.35, crackWidth: 0.25, detail: 0.5, rings: 0.3,
    colorTop: '#5e5246', colorCrack: '#2d241d', colorVar: '#6f6355', tileSize: 0.4,
  });
  const leaf = lowClump('Shrub Foliage', {
    shape: 'elliptic', width: 0.5, tip: 0.55, serration: 0.15, petiole: 0.08, veins: 6, clumpLeaves: 150, clumpLeafSize: 0.09,
    colorBase: '#335c25', colorTip: '#47762f', colorVein: '#7ea150', colorSubsurface: '#8fbf3a',
    colorVariation: 0.35,
  });
  return build('City Shrub', [bark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 3010 },
    children: [{
      type: 'trunk', name: 'Stems',
      params: {
        count: 5, length: 1.3, lengthVar: 0.25, radius: 0.03, radiusCurve: [[0, 1], [1, 0.2]], spread: 0.2, splay: 38,
        tilt: 8, gravity: 0.2, gnarl: 0.4, gnarlScale: 1.5, flare: 0, flareLobes: 0, sink: 0.05, lengthSegments: 4, radialSegments: 3,
        material: bark.id,
      },
      children: [{
        type: 'leaves', name: 'Foliage cards',
        // A round shrub: every stem is leafy from low down to its tip, the leaves turned out of the
        // dome. A card along each stem and shoots round it, all facing out, overlap like shingles.
        params: twigCard(leaf.id, { start: 0.3, end: 0.32, size: 1.1, faceOut: 0.8, normalBlend: 0.85 }),
      }, {
        type: 'leaves', name: 'Shoots',
        params: sprigCard(leaf.id, { count: 7, start: 0.15, end: 0.95, phyllotaxy: 'spiral', size: 1.1, angle: 68, droop: 0.12, faceOut: 0.8, normalBlend: 0.85 }),
      }],
    }],
  });
}

// Forest templates: for woods of many thousand instanced trees that are also seen from close by
// (a camera walking among them). Same budget idea as the city trees. The oak's boughs spread level
// and carry roof-folded level cards (roofCard); the birch's leaves sit along its arching branches
// (twigCard, sprigCard). The fir carries a fan of needle shoots on each bough card.

function forestOak() {
  const bark = lowBark('Oak Bark', {
    style: 'furrowed', seed: 4, scale: 16, stretch: 6, depth: 0.85, crackWidth: 0.4, warp: 0.6, detail: 0.7, moss: 0.12,
    colorTop: '#776c5c', colorCrack: '#221a14', colorVar: '#999081', colorMoss: '#4a5c28', tileSize: 0.85, tileAspect: 1.6, normalStrength: 2,
  });
  const leaf = lowClump('Oak Foliage', {
    shape: 'obovate', width: 0.58, tip: 0.2, lobes: 5, lobeDepth: 0.45, serration: 0, petiole: 0.06, veins: 6, veinAngle: 48,
    clumpLeaves: 230, clumpLeafSize: 0.074, clumpWidth: 0.95, colorBase: '#2a4d19', colorTip: '#466f25', colorVein: '#7c9c48',
    colorSubsurface: '#9ec238', colorVariation: 0.45, dryness: 0.1,
  });
  // The boughs spread wide and their branches fork to the sides, nearly level, so the level
  // cards continue them instead of bending off the tip of a steep twig.
  // Few large roof-folded bough cards that lie fairly level and look up (roofCard), on boughs that
  // spread level themselves.
  const card = (params) => roofCard(leaf.id, { normalBlend: 0.75, cardPuff: 0.5, ...params });
  return build('Forest Oak', [bark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 3404 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 9.5, radius: 0.42, radiusCurve: [[0, 1], [0.28, 0.76], [0.5, 0.58], [0.8, 0.28], [1, 0.1]], tilt: 4, gnarl: 0.32, gnarlScale: 0.32,
        flare: 0.7, flareHeight: 1.1, flareLobes: 5, ripple: 0.05, sink: 0.2, lengthSegments: 8, radialSegments: 7, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Main boughs',
        params: {
          count: 9, countByLength: false, start: 0.38, end: 0.9, length: 0.62, lengthCurve: [[0, 0.96], [0.5, 1], [1, 0.62]], lengthVar: 0.18,
          radiusRatio: 0.6, angle: 70, angleCurve: [[0, 1.15], [0.55, 0.92], [1, 0.55]], angleVar: 9, gravity: 0.32, upAttraction: 0.08, outward: 0.3,
          gnarl: 0.6, gnarlScale: 0.42, collar: 0.6, lengthSegments: 6, radialSegments: 5, flex: 0.35,
        },
        children: [{
          type: 'branches', name: 'Branches',
          params: {
            count: 8, start: 0.16, end: 1, phyllotaxy: 'lateral', rotationJitter: 22, length: 0.44, lengthCurve: [[0, 1], [1, 0.52]],
            radiusRatio: 0.5, angle: 62, angleVar: 14, gravity: 0.34, upAttraction: 0.04, outward: 0.22, gnarl: 0.6, gnarlScale: 1.0, collar: 0.28,
            lengthSegments: 3, radialSegments: 3, flex: 0.6,
          },
          children: [{ type: 'leaves', name: 'Foliage', params: card({ count: 6, size: 2.0, sizeVar: 0.25 }) }],
        }, {
          type: 'leaves', name: 'Inner foliage', params: card({ count: 4, start: 0.3, size: 1.8, tipLeaf: false }),
        }],
      }, {
        type: 'branches', name: 'Crown boughs',
        params: {
          count: 5, countByLength: false, start: 0.76, end: 0.99, length: 0.42, lengthCurve: [[0, 1], [1, 0.65]],
          radiusRatio: 0.5, angle: 60, angleVar: 10, gravity: 0.24, upAttraction: 0.1, outward: 0.18, gnarl: 0.5, gnarlScale: 0.6, collar: 0.5,
          lengthSegments: 4, radialSegments: 4, flex: 0.45,
        },
        children: [{ type: 'leaves', name: 'Upper crown', params: card({ count: 8, start: 0.2, size: 1.9 }) }],
      }],
    }],
  });
}

function forestFir() {
  const bark = lowBark('Silver Fir Bark', {
    style: 'plated', seed: 21, scale: 12, stretch: 2.6, depth: 0.42, crackWidth: 0.2, warp: 0.42, detail: 0.5, moss: 0.08,
    colorTop: '#736e63', colorCrack: '#38332e', colorVar: '#867e71', tileSize: 0.7, tileAspect: 1.6,
  });
  const needles = makeMaterial('leaf', 'Fir Bough', {
    kind: 'fir', needleDensity: 0.78, needleLength: 0.17, needleAngle: 68, needleCurve: 0.15, needleWidth: 0.62, sideShoots: 7,
    colorBase: '#244532', colorTip: '#4c744e', colorVein: '#596648', colorSubsurface: '#77965c', colorVariation: 0.34,
    dryness: 0.02, roughness: 0.66, translucency: 0.32, alphaCutoff: 0.36, resolution: 512, variants: 1,
  });
  const bough = (params) => lowCard(needles.id, {
    countByLength: false, scaleToParent: true, start: 0, end: 0.035, count: 1, tipLeaf: false,
    size: 4.5, widthScale: 1.08, sizeVar: 0.08, angle: 3, angleVar: 4, faceUp: 1, roll: 24,
    fold: -0.68, curl: -0.08, droop: 0.03, twist: 0.2, flutter: 0.16,
    lengthSegments: 2, widthSegments: 2, cardPuff: 0.12, normalBlend: 0.5, ...params,
  });
  const limbs = {
    countByLength: false, length: 0.27, lengthCurve: [[0, 0.83], [0.21, 1], [0.52, 0.78], [0.8, 0.43], [1, 0.035]],
    lengthVar: 0.10, radiusRatio: 0.22, radiusCurve: [[0, 1], [1, 0.09]], angle: 91,
    angleCurve: [[0, 1.14], [0.43, 1.08], [0.8, 1.0], [1, 0.63]], angleVar: 5,
    gravity: 0.32, gravityCurve: [[0, 1], [0.6, 0.3], [1, 0]], upAttraction: 0.38, outward: 0.12, gnarl: 0.09,
    collar: 0.25, lengthSegments: 2, radialSegments: 3, flex: 0.4,
  };
  return build('Silver Fir', [bark, needles], {
    type: 'tree', id: 'tree', params: { seed: 4505 },
    children: [{
      type: 'trunk', name: 'Central leader',
      params: {
        length: 16, radius: 0.26, radiusCurve: [[0, 1], [0.2, 0.81], [0.7, 0.39], [1, 0.024]], tilt: 0.8, gnarl: 0.035,
        flare: 0.36, flareHeight: 0.7, flareLobes: 0, ripple: 0.02, sink: 0.15, lengthSegments: 9, radialSegments: 6, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Scaffold whorls',
        params: { ...limbs, count: 72, start: 0.15, end: 1, phyllotaxy: 'whorled', whorlSize: 4, positionJitter: 0.32, rotationJitter: 13 },
        children: [{
          type: 'leaves', name: 'Layered boughs', params: bough({ size: 5.05, follow: true, lodPolicy: 'keep' }),
        }, {
          type: 'leaves', name: 'Outer branchlets',
          params: bough({ count: 4, countByLength: true, start: 0.12, end: 0.88, phyllotaxy: 'lateral', rotationJitter: 22,
            size: 2.22, sizeCurve: [[0, 1], [1, 0.64]], angle: 43, angleVar: 8, roll: 32, faceUp: 0.83,
            widthSegments: 1, lengthSegments: 1, droop: 0.12, lodPolicy: 'detail' }),
        }],
      }, {
        type: 'branches', name: 'Between whorls',
        params: { ...limbs, count: 17, start: 0.19, end: 0.98, length: 0.19, angle: 77, phyllotaxy: 'spiral', rotationJitter: 27 },
        children: [{ type: 'leaves', name: 'Short boughs', params: bough({ size: 3.65, roll: 27, follow: true }) }],
      }, {
        type: 'leaves', name: 'Leader shoots',
        params: lowCard(needles.id, { count: 15, start: 0.92, size: 0.47, sizeCurve: [[0, 1], [0.93, 1], [1, 0.46]],
          angle: 39, angleVar: 10, faceUp: 0.45, roll: 18, droop: 0, flutter: 0.2, cardPuff: 0.12 }),
      }],
    }],
  });
}

function forestBirch() {
  const bark = lowBark('Birch Bark', {
    style: 'birch', seed: 9, scale: 4, stretch: 1.5, depth: 0.45, crackWidth: 0.3, warp: 0.3, detail: 0.4, rings: 0.75, moss: 0.05,
    colorTop: '#e6e1d6', colorCrack: '#24211f', colorVar: '#bdb6a8', colorMoss: '#6b7a3a', roughness: 0.7, tileSize: 0.7, tileAspect: 1.2,
  });
  const shootBark = lowBark('Birch Shoot', {
    style: 'smooth', seed: 19, scale: 5, stretch: 2, depth: 0.25, crackWidth: 0.2, detail: 0.4, rings: 0.45, moss: 0,
    colorTop: '#523b2e', colorCrack: '#261a14', colorVar: '#664a3a', roughness: 0.65, tileSize: 0.35,
  });
  const leaf = lowClump('Birch Foliage', {
    shape: 'deltoid', width: 0.7, tip: 0.75, serration: 0.55, teeth: 30, petiole: 0.18, veins: 7, veinAngle: 42,
    clumpLeaves: 160, clumpLeafSize: 0.085, clumpWidth: 0.85, twigWidth: 0.2,
    colorBase: '#3f6623', colorTip: '#557f31', colorVein: '#8aab52', colorSubsurface: '#b9d14a', colorVariation: 0.4, translucency: 0.7,
  });
  // A birch's leaves hang from the outer half of its arching branches. Each branch carries a card
  // along that half that bends down with it (twigCard), and hanging shoots leave it to both sides
  // (sprigCard, drooping). All turn their faces out of the crown, so the hanging foliage overlaps
  // like shingles and no card stands across another.
  const shared = { normalBlend: 0.75, cardPuff: 0.5, faceOut: 0.75 };
  return build('Forest Birch', [bark, shootBark, leaf], {
    type: 'tree', id: 'tree', params: { seed: 3606 },
    children: [{
      type: 'trunk', name: 'Trunk',
      params: {
        length: 13, radius: 0.17, radiusCurve: [[0, 1], [0.5, 0.6], [1, 0.08]], tilt: 4, gnarl: 0.18, gnarlScale: 0.25,
        flare: 0.3, flareHeight: 0.5, flareLobes: 0, ripple: 0.02, sink: 0.12, lengthSegments: 9, radialSegments: 6, material: bark.id,
      },
      children: [{
        type: 'branches', name: 'Branches',
        params: {
          count: 22, countByLength: false, start: 0.32, end: 0.96, length: 0.34, lengthCurve: [[0, 0.75], [0.35, 1], [1, 0.32]],
          radiusRatio: 0.45, angle: 48, angleCurve: [[0, 1.1], [1, 0.7]], gravity: 0.65, gravityCurve: [[0, 0.2], [1, 1]],
          upAttraction: 0.22, outward: 0.18, gnarl: 0.35, gnarlScale: 0.8, collar: 0.3, lengthSegments: 4, radialSegments: 3, flex: 0.7,
          material: shootBark.id,
        },
        children: [{
          type: 'leaves', name: 'Branch foliage',
          params: twigCard(leaf.id, { ...shared, start: 0.35, end: 0.37, size: 2.5, widthScale: 0.75, lengthSegments: 2 }),
        }, {
          type: 'leaves', name: 'Hanging shoots',
          params: sprigCard(leaf.id, { ...shared, count: 17, start: 0.12, end: 0.92, size: 1.35, angle: 40, droop: 0.45, curl: 0.25 }),
        }],
      }, {
        type: 'leaves', name: 'Leader shoots',
        params: sprigCard(leaf.id, { ...shared, count: 5, start: 0.88, end: 0.99, phyllotaxy: 'spiral', scaleToParent: false, tipLeaf: true, size: 0.9, angle: 30, droop: 0.15 }),
      }],
    }],
  });
}

export const PRESETS = {
  oak: { label: 'Oak', build: oak },
  birch: { label: 'Birch', build: birch },
  spruce: { label: 'Spruce', build: spruce },
  willow: { label: 'Weeping Willow', build: willow },
  maple: { label: 'Autumn Maple', build: maple },
  palm: { label: 'Palm', build: palm },
  shrub: { label: 'Shrub', build: shrub },
  grass: { label: 'Grass', build: grass },

  cityLinden: { label: 'Street Linden', group: 'city', build: cityLinden },
  cityPlane: { label: 'Plane Tree', group: 'city', build: cityPlane },
  cityOak: { label: 'Park Oak', group: 'city', build: cityOak },
  cityPoplar: { label: 'Columnar Poplar', group: 'city', build: cityPoplar },
  cityBirch: { label: 'Birch', group: 'city', build: cityBirch },
  cityCherry: { label: 'Cherry Blossom', group: 'city', build: cityCherry },
  cityConifer: { label: 'Nordmann Fir', group: 'city', build: nordmannFir },
  cityPine: { label: 'Pine', group: 'city', build: cityPine },
  cityPalm: { label: 'Boulevard Palm', group: 'city', build: cityPalm },
  citySapling: { label: 'Young Tree', group: 'city', build: citySapling },
  cityShrub: { label: 'Round Shrub', group: 'city', build: cityShrub },

  forestOak: { label: 'Oak', group: 'forest', build: forestOak },
  forestSpruce: { label: 'Silver Fir', group: 'forest', build: forestFir },
  forestBirch: { label: 'Birch', group: 'forest', build: forestBirch },

  ...CATACLYSM_PRESETS,
};
