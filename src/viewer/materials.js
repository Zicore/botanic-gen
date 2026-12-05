// Viewport materials: three's standard materials + wind (vertex) + canopy normals and card puff +
// the plant light of Caldera, the engine the trees are made for (materials/foliageLight.js).
// The wind math mirrors the exported Godot shaders.

import * as THREE from 'three';
import { FOLIAGE_LIGHT, CALDERA_LEAF_LIGHT, CALDERA_BARK_LIGHT, CALDERA_LEAF_ROUGHNESS } from '../materials/foliageLight.js';

export const windUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 0.5 },
  uWindDir: { value: new THREE.Vector2(1, 0.3).normalize() },
  uTreeHeight: { value: 10 },
};

export const foliageUniforms = {
  uCenterNormals: { value: 1.0 },
  uCardPuff: { value: 1.0 },
  uEdgeFade: { value: 1.0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, // toward the sun, world space
  uShadowLift: { value: 0.5 }, // crownShadowLift of the tree shown
};

// The leaf materials rewrite lines of three's shader chunks. A three upgrade that rewords such a
// line would leave the chunk as it is and change the look without an error: this says so.
function rewrite(chunk, find, replacement, what) {
  if (!chunk.includes(find)) console.warn(`Botanica: a three.js shader chunk has changed, ${what} is not applied (src/viewer/materials.js).`);
  return chunk.replaceAll(find, replacement);
}

// The plant light: three's own lighting with the terms Caldera adds for foliage and bark (see
// materials/foliageLight.js). Three snippets, placed by plantLight() below.
const PLANT_PARS = /* glsl */ `
float botanicaSunSeen = 1.0; // how much of the sun reaches the point, before the shadow's floor
float botanicaOccl = 1.0;    // the baked occlusion of the sky's and the scattered light
`;

// After <color_fragment>, which has multiplied the albedo by the vertex colour: the colour's mean
// is the occlusion, what is left of it a tint.
const PLANT_OCCLUSION = /* glsl */ `
#ifdef USE_COLOR
  botanicaOccl = dot(vColor.rgb, vec3(1.0 / 3.0));
  diffuseColor.rgb /= max(botanicaOccl, 1e-3);
#endif
`;

const directCall = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const shadowCall = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap';

/**
 * <lights_fragment_begin> with the plant light. `face`: for leaves the GLSL expression of the
 * side of the leaf the viewer sees (view space, toward the viewer), which decides whether the sun
 * on it is reflected or comes through it; `transmitted` the colour of what comes through.
 */
function plantLights(light, face = null) {
  const f = (x) => x.toFixed(3);
  let chunk = rewrite(THREE.ShaderChunk.lights_fragment_begin, shadowCall,
    'botanicaSunSeen = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap', 'the shadow share of the plant light');
  chunk = rewrite(chunk, directCall,
    `{
    vec3 botanicaSun = directLight.color;
    float botanicaNl = dot(geometryNormal, directLight.direction);
    float botanicaLit = saturate((botanicaNl + ${f(light.wrap)}) / ${f(1 + light.wrap)});
    // three's own diffuse and highlight, in the sun's shade (a shadow keeps a share of it)
    directLight.color = botanicaSun * mix(${f(light.shadowFloor)}, 1.0, botanicaSunSeen);
    ${directCall}
    reflectedLight.directDiffuse += directLight.color * (botanicaLit - saturate(botanicaNl)) * BRDF_Lambert(material.diffuseColor);
    ${face ? `// the sun through a leaf seen from its shaded side, the more so looking toward the sun, and
    // scattered forward only where the sun reaches the leaf straight
    float botanicaBehind = saturate((-dot(${face}, directLight.direction) + 0.2) / 1.2);
    float botanicaForward = 1.0 + 3.0 * pow(saturate(-dot(geometryViewDir, directLight.direction)), 8.0);
    float botanicaReached = ${f(1 - light.shadowFloor)} * botanicaSunSeen * botanicaForward + ${f(light.shadowFloor)};
    reflectedLight.directDiffuse += botanicaSun * (botanicaBehind * botanicaReached * ${f(light.transmission)}) * BRDF_Lambert(botanicaTransmission);` : ''}
    // the sun scattered from leaf to leaf and thrown back by the ground: in the crown's shade too
    vec3 botanicaUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    reflectedLight.directDiffuse += botanicaSun * ((0.3 * saturate(dot(botanicaUp, directLight.direction)) + 0.08) * ${f(light.scatter)} * botanicaOccl) * BRDF_Lambert(material.diffuseColor);
    botanicaSunSeen = 1.0;
  }`, 'the plant light');
  return chunk;
}

// After <aomap_fragment>: the baked occlusion on the sky's light, and for leaves the sky through
// a leaf seen from below.
const plantAmbient = (light, face = null) => /* glsl */ `
#include <aomap_fragment>
reflectedLight.indirectDiffuse *= botanicaOccl;
reflectedLight.indirectSpecular *= botanicaOccl;
${face ? `#if NUM_HEMI_LIGHTS > 0
{
  vec3 botanicaUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * (${light.transmission.toFixed(3)} * saturate(0.5 - 0.5 * dot(${face}, botanicaUp)) * botanicaOccl) * BRDF_Lambert(botanicaTransmission);
}
#endif` : ''}
`;

/** Patches a material's fragment shader with the plant light. For leaves, `face` as in plantLights. */
export function plantLight(shader, light, face = null) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${PLANT_PARS}`)
    .replace('#include <lights_fragment_begin>', plantLights(light, face))
    .replace('#include <aomap_fragment>', plantAmbient(light, face));
}

// What comes through a leaf: its own colour x the material's translucent colour. Caldera takes
// that colour's sRGB numbers as they are and has no translucency map (mask 1): the map and the
// material's translucency scale it here, 1 at the default translucency.
export const transmissionTint = /* glsl */ `
vec3 transmittedLeafColor(vec3 albedo, vec3 pigment, float mask) {
  return albedo * pigment * (mask / 0.42);
}`;

/** The translucent colour as Caldera reads it from the export: the sRGB numbers. */
export const translucentColor = (hex) => new THREE.Color(hex).convertLinearToSRGB();

export const WIND_GLSL = /* glsl */ `
uniform float uTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform float uTreeHeight;
attribute vec2 wind;

vec3 botanicaWind(vec3 p, vec3 n, vec2 w) {
  if (uWindStrength <= 0.0) return p;
  vec3 dir = normalize(vec3(uWindDir.x, 0.0, uWindDir.y));
  float t = uTime;
  float h = max(p.y, 0.0) / max(uTreeHeight, 0.01);
  // (the copies of the forest view move each in its own phase, by where they stand: the Godot
  // shader's instance origin)
  vec3 origin = vec3(0.0);
  #ifdef USE_INSTANCING
    origin = instanceMatrix[3].xyz;
  #endif
  float gust = 0.65 + 0.35 * sin(t * 0.31 + origin.x * 0.05) * sin(t * 0.17 + 1.3 + origin.z * 0.05);
  float phase = dot(p + origin, vec3(0.071, 0.043, 0.067)) * 6.2831;
  // trunk: smooth bend proportional to height²
  float sway = (0.75 + 0.25 * sin(t * 0.9 + phase * 0.1)) * gust;
  vec3 off = dir * (h * h) * sway * uWindStrength * uTreeHeight * 0.025;
  // branches: secondary oscillation, scaled by flex weight
  float br = sin(t * 1.9 + phase) * 0.6 + sin(t * 3.1 + phase * 1.7) * 0.4;
  off += (dir * 0.5 + vec3(0.0, 0.35, 0.0) + vec3(dir.z, 0.0, -dir.x) * 0.4) * br * w.x * uWindStrength * uTreeHeight * 0.012 * gust;
  // leaves: fast flutter along the normal
  float fl = sin(t * 9.0 + phase * 4.0) * 0.6 + sin(t * 13.7 + phase * 7.0) * 0.4;
  off += n * fl * w.y * uWindStrength * 0.035 * (0.5 + gust);
  // keep branch length roughly constant: drop a little as it bends
  off.y -= length(off.xz) * 0.15 * h;
  return p + off;
}
`;

export const FOLIAGE_PUFF_GLSL = /* glsl */ `
uniform float uCenterNormals;
uniform float uCardPuff;
uniform float uMeshPuff;
attribute vec3 rawNormal;
attribute vec3 cardOffset;

${FOLIAGE_LIGHT}
// Turns a leaf card around its own center (p - dP) toward the camera (botanica_puff).
vec3 botanicaPuff(vec3 p, vec3 dP, vec3 cardN, float puff) {
  if (puff <= 0.001 || dot(dP, dP) < 1e-8) return p;
  bool ortho = projectionMatrix[3][3] == 1.0;
  mat4 toView = modelViewMatrix;
  #ifdef USE_INSTANCING
    toView = toView * instanceMatrix;
  #endif
  vec3 camPos = (inverse(toView) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 viewDir = ortho
    ? normalize(vec3(toView[0][2], toView[1][2], toView[2][2]))
    : normalize(camPos - (p - dP));
  vec3 n0 = dot(cardN, cardN) > 0.01 ? normalize(cardN) : vec3(0.0, 1.0, 0.0);
  return p + (botanica_puff(dP, n0, viewDir, puff) - dP);
}
`;

function patchWind(shader) {
  Object.assign(shader.uniforms, windUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${WIND_GLSL}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed = botanicaWind(transformed, objectNormal, wind);`);
}

// A leaf's shadow is looked up some way toward the sun (crownShadowLift), as Caldera does it:
// the sun reaches into the outer shell of a crown, on its lit side as on the side it shines
// through, while boughs further off still shade it. The lookup starts from the card as it lies
// in the shadow map: flat, not turned toward the camera.
const leafShadowCoords = rewrite(
  THREE.ShaderChunk.shadowmap_vertex,
  'worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 )',
  'botanicaWorld( botanicaFlat ) + vec4( uSunDir * uShadowLift, 0.0 )',
  'the shadow lookup of the leaves',
);
const LEAF_SHADOW_PARS = /* glsl */ `
uniform float uShadowLift;
uniform vec3 uSunDir;
vec3 botanicaFlat;
vec4 botanicaWorld(vec3 p) {
  vec4 w = vec4(p, 1.0);
  #ifdef USE_INSTANCING
    w = instanceMatrix * w;
  #endif
  return modelMatrix * w;
}
`;

function patchLeafVertex(shader, extra) {
  Object.assign(shader.uniforms, windUniforms, foliageUniforms, extra);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${LEAF_SHADOW_PARS}\n${WIND_GLSL}\n${FOLIAGE_PUFF_GLSL}`)
    .replace('#include <shadowmap_vertex>', leafShadowCoords)
    .replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
      vec3 botanicaRawN = dot(rawNormal, rawNormal) > 0.01 ? normalize(rawNormal) : objectNormal;
      objectNormal = normalize(mix(botanicaRawN, objectNormal, uCenterNormals));`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      botanicaFlat = botanicaWind(transformed, objectNormal, wind);
      transformed = botanicaPuff(transformed, cardOffset, botanicaRawN, uCardPuff * uMeshPuff);
      transformed = botanicaWind(transformed, objectNormal, wind);`,
    );
}

export function createBarkMaterial(maps, name = 'Bark') {
  const mat = new THREE.MeshStandardMaterial({
    name,
    map: maps?.albedo ?? null,
    normalMap: maps?.normal ?? null,
    roughnessMap: maps?.orm ?? null,
    aoMap: maps?.orm ?? null,
    aoMapIntensity: 0.9,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    color: maps ? 0xffffff : 0x6b5a48,
  });
  mat.onBeforeCompile = (shader) => {
    patchWind(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${PLANT_OCCLUSION}`);
    plantLight(shader, CALDERA_BARK_LIGHT);
  };
  mat.customProgramCacheKey = () => 'botanica-bark-v3';
  return mat;
}

export function createLeafMaterial(maps, params, name = 'Leaves', { noFlip = 0.85, cardPuff = 0.45 } = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    specularIntensity: 0.5,
    name,
    map: maps?.albedo ?? null,
    normalMap: maps?.normal ?? null,
    roughnessMap: maps?.orm ?? null,
    aoMap: maps?.orm ?? null,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    side: THREE.DoubleSide,
    alphaTest: params?.alphaCutoff ?? 0.45,
    alphaToCoverage: true,
    envMapIntensity: 0.4,
    color: maps ? 0xffffff : 0x4a7a30,
  });
  const extra = {
    uTranslucencyMap: { value: maps?.translucency ?? null },
    uTranslucency: { value: 1.0 },
    uSubsurface: { value: translucentColor(params?.colorSubsurface ?? '#a8c43c') },
    uNoFlip: { value: noFlip },
    uMeshPuff: { value: cardPuff },
    uEdgeFade: foliageUniforms.uEdgeFade,
  };
  mat.userData.uniforms = extra;
  mat.onBeforeCompile = (shader) => {
    patchLeafVertex(shader, extra);
    const normalBegin = rewrite(
      THREE.ShaderChunk.normal_fragment_begin,
      'normal *= faceDirection;',
      'normal *= (uNoFlip * uCenterNormals) > 0.5 ? 1.0 : faceDirection;',
      'the canopy normals on back faces',
    );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uTranslucencyMap;
        uniform float uTranslucency;
        uniform vec3 uSubsurface;
        uniform float uNoFlip;
        uniform float uCenterNormals;
        uniform float uEdgeFade;
        ${transmissionTint}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${PLANT_OCCLUSION}
        // the card's geometric normal, toward the viewer (the shading normal is canopy-blended)
        vec3 botanicaFace = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        if (dot(botanicaFace, vViewPosition) < 0.0) botanicaFace = -botanicaFace;
        vec3 botanicaTransmission = vec3(0.0);
        #ifdef USE_MAP
          botanicaTransmission = transmittedLeafColor(diffuseColor.rgb, uSubsurface, texture2D(uTranslucencyMap, vMapUv).r * uTranslucency);
        #endif`,
      )
      .replace(
        '#include <alphatest_fragment>',
        `#ifdef USE_MAP
          // mip-aware alpha (same as the Godot shader): keeps foliage from thinning out with distance
          vec2 botanicaTs = vec2(textureSize(map, 0));
          vec2 botanicaDx = dFdx(vMapUv * botanicaTs), botanicaDy = dFdy(vMapUv * botanicaTs);
          float botanicaLod = max(0.0, 0.5 * log2(max(dot(botanicaDx, botanicaDx), dot(botanicaDy, botanicaDy))));
          diffuseColor.a *= 1.0 + botanicaLod * 0.25;
          // a card seen edge-on is a streak of stretched texels: let it dissolve instead
          diffuseColor.a *= mix(1.0, smoothstep(0.0, 0.18, dot(botanicaFace, normalize(vViewPosition))), uEdgeFade);
        #endif
        #include <alphatest_fragment>`,
      )
      .replace('#include <normal_fragment_begin>', normalBegin)
      // the normal turned to the face one sees (mirrored in the leaf's plane where it points to the
      // other side, keeping its bend round the crown): the sun on that face is reflected
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal - botanicaFace * (2.0 * min(dot(normal, botanicaFace), 0.0)));`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.roughness = max(material.roughness, ${CALDERA_LEAF_ROUGHNESS.toFixed(2)});`);
    plantLight(shader, CALDERA_LEAF_LIGHT, 'botanicaFace');
  };
  mat.customProgramCacheKey = () => 'botanica-leaf-v13';

  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: maps?.albedo ?? null,
    alphaTest: params?.alphaCutoff ?? 0.45,
    side: THREE.DoubleSide,
  });
  // the shadow comes from the cards as they lie, not turned toward the light
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, windUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed = botanicaWind(transformed, normal, wind);`);
  };
  depth.customProgramCacheKey = () => 'botanica-leaf-depth-v6';
  mat.userData.depthMaterial = depth;
  return mat;
}

export function barkDepthMaterial() {
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, windUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed = botanicaWind(transformed, normal, wind);`);
  };
  return depth;
}
