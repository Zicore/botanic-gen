// Procedural, seamlessly tiling bark: albedo (sRGB), normal (OpenGL / +Y up), ORM.

import * as THREE from 'three';
import { GLSL_NOISE } from './glsl.js';
import { createBakeProgram, hexToLinear } from './gpu.js';

const STYLES = { furrowed: 0, plated: 1, smooth: 2, birch: 3, fibrous: 4 };


const DATA_FRAG = /* glsl */ `
${GLSL_NOISE}
uniform uint uSeed;
uniform ivec2 uPeriod;
uniform float uDepth, uCrackWidth, uWarp, uDetail, uRings, uAspect;

struct Bark { float h; float crack; float cell; float patchy; };

// period with square cells in world space (the tile is uAspect times taller than wide)
ivec2 isoPeriod(int k) { return ivec2(k, max(1, int(float(k) * uAspect + 0.5))); }

#if STYLE == 0 || STYLE == 1
// Measuring from the seams between warped strips keeps fissures narrow
// even on flat parts of the noise field. Smaller flakes split off the ridges.
Bark bark_scales(vec2 uv, ivec2 P) {
  vec2 flow = vec2(pfbm(uv, ivec2(max(2, P.x / 3), P.y), 4, uSeed + 11U),
                   pfbm(uv, ivec2(P.x, P.y * 2), 4, uSeed + 12U));
  float chip = pfbm(uv, isoPeriod(P.x * 3), 4, uSeed + 77U);
  vec2 p = uv + (uWarp * flow * vec2(1.8, 0.65) + chip * uDetail * vec2(0.18, 0.09)) / vec2(P);
  vec4 strip = pvoronoi(p * vec2(P), P, uSeed, 1.0);
  vec4 flake = pvoronoi(p * vec2(P * 2) + flow * 0.4, P * 2, uSeed + 5U, 1.0);
  float grain = pfbm(p, P * ivec2(7, 4), 3, uSeed + 3U);
  float weather = pfbm(uv, P * 2, 3, uSeed + 15U);
  float w = mix(0.055, 0.29, uCrackWidth) * clamp(1.0 + 1.3 * weather + 0.55 * chip, 0.45, 1.8);
  float split = (1.0 - smoothstep(0.0, w, strip.x)) * smoothstep(-0.4, 0.07, weather);
  float seam = (1.0 - smoothstep(0.0, w * 0.85, flake.x)) * smoothstep(-0.2, 0.35, grain - weather);
  float fissure = max(split, 0.65 * seam);
  float shoulder = smoothstep(0.0, 0.33, strip.x);
  float top = 0.49 + 0.13 * strip.y + 0.07 * flake.y + 0.1 * weather;
#if STYLE == 0
  // Long ridges with splinters running with the grain and short cross breaks.
  float crossGrain = pfbm(p, P * ivec2(1, 10), 3, uSeed + 7U);
  float breaks = smoothstep(0.2, 0.4, crossGrain) * smoothstep(-0.15, 0.22, chip);
  float splinters = smoothstep(0.2, 0.38, grain - 0.35 * chip) * uDetail;
  fissure = max(fissure, 0.65 * max(breaks, splinters));
  top += 0.15 * shoulder + uDetail * (0.23 * grain + 0.17 * chip);
#else
  // Plates peel away from the trunk at one end. Keep the cuts between them fine.
  top += 0.09 * shoulder + strip.w * 0.17 + flake.w * 0.11 + uDetail * (0.12 * grain + 0.22 * chip);
#endif
  float h = top - uDepth * (0.42 * fissure + 0.1 * (1.0 - shoulder));
  float lichen = smoothstep(0.24, 0.39, flow.x + chip * 0.63) * (1.0 - fissure);
  return Bark(clamp(h, 0.0, 1.0), fissure, strip.y * 0.45 + flake.y * 0.55, lichen);
}
#endif

#if STYLE == 2 || STYLE == 3
// Lenticels are slits centred on scattered points. Darkening the Voronoi
// borders here would engrave a polygon mesh on the entire trunk.
float lenticels(vec2 uv, ivec2 P) {
  vec4 l = pvoronoi(uv * vec2(P), P, uSeed + 9U, 0.9);
  vec2 q = abs(l.zw) / vec2(0.12 + 0.36 * fract(l.y * 7.0), 0.05 + 0.085 * l.y);
  return (1.0 - smoothstep(0.45, 1.0, length(q))) * smoothstep(0.36, 0.83, l.y);
}
#endif

#if STYLE == 2
Bark bark_smooth(vec2 uv, ivec2 P) {
  float h = 0.62 + 0.10 * pfbm(uv, ivec2(3, 4), 4, uSeed + 1U) + uDetail * 0.05 * pfbm(uv, P * 6, 3, uSeed + 2U);
  float len = lenticels(uv, P * ivec2(3, 9));
  h -= len * 0.18 * uRings;
  // faint wrinkles
  h += 0.04 * uDepth * pnoise(uv * vec2(P.x * 2, P.y * 12), ivec2(P.x * 2, P.y * 12), uSeed + 4U);
  return Bark(clamp(h, 0.0, 1.0), len * uRings * 0.6, 0.5 + 0.5 * pfbm(uv, ivec2(2, 2), 2, uSeed + 8U), 0.0);
}

#endif

#if STYLE == 3
Bark bark_birch(vec2 uv, ivec2 P) {
  vec2 p = uv;
  p.y += uWarp * 0.08 * pfbm(uv, ivec2(3, 3), 4, uSeed + 11U);
  float grain = pfbm(p, P * ivec2(3, 23), 4, uSeed + 15U);
  float flake = pfbm(p, isoPeriod(P.x * 9), 3, uSeed + 77U);
  float paper = pfbm(p, P * ivec2(1, 5), 4, uSeed + 4U);
  float scar = pfbm(p, ivec2(3, 4), 5, uSeed + 31U) + paper * 0.65 + grain * 0.42 + flake * 0.35;
  scar += 0.34 * (uDepth - 0.5) + 0.15 * (uCrackWidth - 0.35);
  float torn = smoothstep(0.24, 0.41, scar);
  float dash = lenticels(p + vec2(paper * 0.034, grain * 0.007 + flake * 0.002), P * ivec2(2, 9)) * uRings;
  // A raised paper lip before each break exposes the darker, rough inner bark.
  float lip = smoothstep(0.12, 0.26, scar) * (1.0 - torn);
  float h = 0.68 + 0.12 * paper + uDetail * (0.24 * grain + 0.1 * flake) + 0.09 * lip;
  h -= 0.15 * dash + uDepth * torn * (0.48 + 0.32 * flake);
  return Bark(clamp(h, 0.0, 1.0), max(torn, dash), 0.5 + paper, torn);
}

#endif

#if STYLE == 4
Bark bark_fibrous(vec2 uv, ivec2 P) {
  // palm-style: leaf-scar rings over vertical fibres, a few vertical splits
  float fib = pfbm(uv, ivec2(P.x * 9, max(1, P.y / 2)), 4, uSeed + 61U);
  int rings = max(1, P.y * 2);
  float warp = 0.1 * pfbm(uv, ivec2(3, 1), 3, uSeed + 63U);
  float band = fract(uv.y * float(rings) + warp);
  float ridge = smoothstep(0.0, 0.1, band) * (1.0 - smoothstep(0.3, 1.0, band));
  float scar = 1.0 - smoothstep(0.0, 0.06, abs(band - 0.03));
  float split = smoothstep(0.78, 0.95, abs(pnoise(uv * vec2(float(P.x * 3), 2.0), ivec2(P.x * 3, 2), uSeed + 67U)) * 1.6);
  float h = 0.42 + 0.34 * ridge * uRings + 0.2 * fib * uDetail - scar * 0.25 * uRings - split * uDepth * 0.35;
  return Bark(clamp(h, 0.0, 1.0), clamp(split * 0.8 + scar * 0.5 * uRings, 0.0, 1.0), 0.5 + 0.5 * fib, 0.0);
}
#endif

vec4 bake(vec2 uv) {
#if STYLE == 2
  Bark b = bark_smooth(uv, uPeriod);
#elif STYLE == 3
  Bark b = bark_birch(uv, uPeriod);
#elif STYLE == 4
  Bark b = bark_fibrous(uv, uPeriod);
#else
  Bark b = bark_scales(uv, uPeriod);
#endif
  return vec4(b.h, b.crack, b.cell, b.patchy);
}
`;

const SHADE_FRAG = /* glsl */ `
${GLSL_NOISE}
uniform sampler2D uData;
uniform int uStyle;
uniform int uOutput; // 0 albedo, 1 normal, 2 orm
uniform uint uSeed;
uniform ivec2 uPeriod;
uniform float uMoss;
uniform vec3 uTop, uCrack, uVar, uMossCol;
uniform float uRoughness, uNormalStrength, uAspect;

struct Bark { float h; float crack; float cell; float patchy; };

// Estimate the occlusion from the height above this texel on either side.
// Keep the radius fixed in bark space across resolutions.
float cavity(vec2 uv, float h) {
  vec2 r = 0.012 / vec2(1.0, uAspect);
  vec4 rim = vec4(texture(uData, uv + vec2(r.x, 0)).r, texture(uData, uv - vec2(r.x, 0)).r,
                  texture(uData, uv + vec2(0, r.y)).r, texture(uData, uv - vec2(0, r.y)).r);
  return dot(max(rim - h, 0.0), vec4(0.25));
}

vec4 bake(vec2 uv) {
  vec4 d = texture(uData, uv);
  Bark b = Bark(d.r, d.g, d.b, d.a);
  if (uOutput == 1) {
    float e = 1.0 / uResolution.x;
    float hx = texture(uData, uv + vec2(e, 0.0)).r - texture(uData, uv - vec2(e, 0.0)).r;
    float hy = texture(uData, uv + vec2(0.0, e)).r - texture(uData, uv - vec2(0.0, e)).r;
    float k = uNormalStrength * (uStyle == 4 ? 0.02 : 0.012) / (2.0 * e);
    // +Y is image-up = decreasing v
    vec3 n = normalize(vec3(-hx * k, hy * k / uAspect, 1.0));
    return vec4(n * 0.5 + 0.5, 1.0);
  }

  float low = pfbm(uv, ivec2(2, 3), 4, uSeed + 91U) * 0.5 + 0.5;
  float fine = pfbm(uv, uPeriod * 6, 3, uSeed + 93U) * 0.5 + 0.5;
  // Fine, isotropic colour and roughness variation even on long strips.
  int freq = min(12 * uPeriod.x, int(uResolution.x * 0.4));
  ivec2 porePeriod = ivec2(freq, min(float(freq) * uAspect, uResolution.y * 0.5));
  float pores = pnoise(uv * vec2(porePeriod), porePeriod, uSeed + 94U);
  float mossMask = 0.0;
  if (uMoss > 0.0) {
    float m = pfbm(uv, ivec2(2, 2), 5, uSeed + 95U) * 0.5 + 0.5 + (1.0 - b.h) * 0.35;
    mossMask = smoothstep(0.94, 1.05, m + uMoss * 0.75 + pores * 0.18) * min(1.0, 8.0 * uMoss);
  }

  if (uOutput == 2) {
    float ao = max(0.32, 1.0 - cavity(uv, b.h) * 1.65 - b.crack * 0.18);
    float r = uRoughness + 0.12 * b.crack + 0.1 * mossMask + 0.16 * (0.45 - fine) + 0.1 * pores;
    if (uStyle == 3) r += 0.06 * b.patchy;
    if (uStyle <= 1) r += 0.12 * (0.5 - b.cell) + 0.05 * b.patchy;
    return vec4(ao, clamp(r, 0.04, 1.0), 0.0, 1.0);
  }

  vec3 col;
  if (uStyle <= 1) {
    // Weathering bleaches the exposed ridges. The normal and the cavity
    // map already shade their steep sides, so keep colour in the seams.
    float worn = smoothstep(0.53, 0.9, b.h + (low - 0.5) * 0.6 + pores * 0.19);
    col = mix(uTop, uVar, worn * (0.35 + 0.35 * b.cell));
    col *= (uStyle == 0 ? 0.72 : 0.88) * (0.7 + 0.6 * b.cell);
    col = mix(col, uCrack, clamp(0.75 * b.crack + 0.35 * (1.0 - smoothstep(0.18, 0.7, b.h)), 0.0, 1.0));
    col = mix(col, uVar * vec3(1.08, 1.18, 1.1), b.patchy * 0.45);
    col *= 0.65 + 0.7 * fine + 0.42 * pores;
  } else if (uStyle == 3) {
    col = mix(uTop, uVar, smoothstep(0.25, 0.93, b.cell + (fine - 0.5) * 0.6));
    col *= clamp(0.79 + (b.h - 0.68) * 1.7 + (fine - 0.5) * 0.5 + 0.18 * pores, 0.42, 1.12);
    col = mix(col, uCrack * (0.65 + 1.4 * fine + 0.5 * pores), smoothstep(0.0, 0.9, b.crack));
  } else {
    col = mix(uCrack, uTop, smoothstep(0.12, 0.85, b.h));
    col = mix(col, uVar, clamp(b.cell * 0.55 + low * 0.45, 0.0, 1.0) * 0.45 * (1.0 - b.crack));
    col = mix(col, uVar * 1.15, smoothstep(0.72, 1.0, b.h) * (0.35 + 0.4 * low) * (1.0 - b.crack));
    col *= 0.88 + 0.24 * fine;
    col *= mix(0.6, 1.0, smoothstep(0.0, 0.55, b.h));
  }
  col = mix(col, uMossCol * (0.65 + 0.7 * fine + pores * 0.5), mossMask * 0.85);
  return vec4(linearToSrgb(col), 1.0);
}
`;

const dataPrograms = new Map();
let shadeProgram = null;

export function bakeBark(p) {
  const style = STYLES[p.style] ?? 0;
  if (!dataPrograms.has(style)) dataPrograms.set(style, createBakeProgram(DATA_FRAG, {}, { STYLE: style }));
  if (!shadeProgram) shadeProgram = createBakeProgram(SHADE_FRAG, { uData: { value: null } });
  const size = Number(p.resolution) || 1024;
  const px = Math.max(1, Math.round(p.scale));
  const py = Math.max(1, Math.round((p.scale * p.tileAspect) / p.stretch));
  const seed = (p.seed * 7919 + 13) >>> 0;
  const period = new THREE.Vector2(px, py);
  const data = dataPrograms.get(style).data({
    uSeed: seed, uPeriod: period, uDepth: p.depth, uCrackWidth: p.crackWidth, uWarp: p.warp, uDetail: p.detail, uRings: p.rings,
    uAspect: p.tileAspect,
  }, size);
  const common = {
    uData: data,
    uStyle: style,
    uSeed: seed,
    uPeriod: period,
    uMoss: p.moss,
    uTop: hexToLinear(p.colorTop),
    uCrack: hexToLinear(p.colorCrack),
    uVar: hexToLinear(p.colorVar),
    uMossCol: hexToLinear(p.colorMoss),
    uRoughness: p.roughness,
    uNormalStrength: p.normalStrength,
    uAspect: p.tileAspect,
  };
  return {
    size,
    albedo: shadeProgram.pixels({ ...common, uOutput: 0 }, size),
    normal: shadeProgram.pixels({ ...common, uOutput: 1 }, size),
    orm: shadeProgram.pixels({ ...common, uOutput: 2 }, size),
  };
}
