// Imperative three.js viewport: physical sky + IBL, shadowed sun, ground, tree meshes,
// debug view modes, skeleton overlay and wind animation.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { createBarkMaterial, createLeafMaterial, barkDepthMaterial, translucentColor, windUniforms, foliageUniforms } from './materials.js';
import { crownShadowLift } from '../materials/foliageLight.js';
import { lodRanges, LOD_COUNT, IMPOSTOR_LEVEL } from '../export/lod.js';
import { createImpostorMesh } from '../impostor/impostor.js';

const DEG = Math.PI / 180;

const DEBUG_VERT = /* glsl */ `
attribute vec4 color;
attribute vec2 wind;
varying vec4 vColor;
varying vec2 vWind;
varying vec2 vUv;
void main() {
  vColor = color; vWind = wind; vUv = uv;
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`;
const DEBUG_FRAG = /* glsl */ `
uniform int uMode;
uniform sampler2D uMap;
uniform float uAlphaTest;
uniform bool uHasMap;
varying vec4 vColor;
varying vec2 vWind;
varying vec2 vUv;
void main() {
  vec4 tex = uHasMap ? texture2D(uMap, vUv) : vec4(1.0);
  if (tex.a < uAlphaTest) discard;
  vec3 c;
  if (uMode == 0) c = tex.rgb * vColor.rgb;
  else if (uMode == 1) c = vColor.rgb;
  else c = vec3(vWind.x, vWind.y, 0.15);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

export class Viewer {
  constructor(container, renderer) {
    this.container = container;
    this.renderer = renderer;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.05, 2000);
    this.camera.position.set(-14, 9, 24);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 6, 0);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.sky = new Sky();
    this.sky.scale.setScalar(1500);
    const su = this.sky.material.uniforms;
    su.turbidity.value = 4;
    su.rayleigh.value = 1.4;
    su.mieCoefficient.value = 0.004;
    su.mieDirectionalG.value = 0.82;
    this.scene.add(this.sky);
    // IBL sky: same atmosphere without the sun disc (the sun is already a directional light)
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1500);
    this.envSky.material.fragmentShader = this.envSky.material.fragmentShader.replace('L0 += ( vSunE * 19000.0 * Fex ) * sundisk;', '');
    for (const k of ['turbidity', 'rayleigh', 'mieDirectionalG']) this.envSky.material.uniforms[k].value = su[k].value;
    this.envSky.material.uniforms.mieCoefficient.value = 0.0015;
    this.skyScene = new THREE.Scene();
    this.skyScene.add(this.envSky);
    // Below the horizon the sky shader paints a bright haze, which lit a crown from below as
    // strongly as from above. The IBL gets the ground the scene has instead.
    const envGround = new THREE.Mesh(new THREE.CircleGeometry(1400, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.55, 0.3) }));
    envGround.rotation.x = -Math.PI / 2;
    envGround.position.y = -1;
    this.skyScene.add(envGround);

    this.sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 2.5; // wider blurs turn the shadows of single leaves into noise
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xe8eefc, 0xb7a586, 0.75);
    this.scene.add(this.hemi);

    this.ground = this.makeGround();
    this.scene.add(this.ground);
    this.blob = this.makeBlobShadow();
    this.scene.add(this.blob);

    this.treeGroup = new THREE.Group();
    this.scene.add(this.treeGroup);
    // one group per LOD level plus the impostor; only filled while the LOD preview is in use
    this.lodGroups = Array.from({ length: LOD_COUNT + 1 }, () => new THREE.Group());
    this.treeGroup.add(...this.lodGroups);
    this.lodResults = [];
    this.activeLod = 0;
    this.lodDistance = null;
    /** @type {{ count: number, radius: number } | null} */
    this.forest = null; // the forest view's copies: how many trees stand, and how far out
    this.onLod = null;
    this.onForest = null; // (trees): the forest view was built with so many trees, 0 when it is off
    this.skeleton = null;

    /** @type {THREE.MeshDepthMaterial | null} */
    this.barkDepth = null;
    this.materials = new Map(); // key -> material
    this.textures = new Map(); // materialId -> { maps, version, params }
    this.view = { mode: 'lit', wind: 0.35, windDir: 20, skeleton: false, ground: true };
    this.debugMaterials = new Map();
    this.framed = false;
    this.timer = new THREE.Timer();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.setSun(35, 42);
    this.renderer.setAnimationLoop(() => this.tick());
  }

  makeGround() {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < size * size; i++) {
      const n = rnd();
      const g = 0.75 + n * 0.35;
      img.data[i * 4] = 86 * g;
      img.data[i * 4 + 1] = 92 * g;
      img.data[i * 4 + 2] = 50 * g;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 2500; i++) {
      ctx.fillStyle = rnd() > 0.5 ? '#2c3a1c' : '#7d8a52';
      ctx.beginPath();
      ctx.arc(rnd() * size, rnd() * size, 2 + rnd() * 10, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(60, 60);
    tex.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(400, 96), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    return mesh;
  }

  makeBlobShadow() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.01;
    mesh.renderOrder = 1;
    return mesh;
  }

  setSun(azimuthDeg, elevationDeg) {
    const phi = (90 - elevationDeg) * DEG;
    const theta = azimuthDeg * DEG;
    const dir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    this.sunDir = dir;
    foliageUniforms.uSunDir.value.copy(dir);
    this.sky.material.uniforms.sunPosition.value.copy(dir);
    this.updateSunPosition();
    // rebuild IBL from the disc-less sky
    this.envSky.material.uniforms.sunPosition.value.copy(dir);
    const rt = this.pmrem.fromScene(this.skyScene, 0, 0.1, 2000);
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt;
    this.scene.environment = rt.texture;
    // The physical sky is HDR and very bright: keep its irradiance in proportion to the sun.
    // Sky and hemisphere fill together give a white surface facing up about a third of what
    // the sun gives it, as on a clear day, so the shaded side of a crown reads as shade.
    this.scene.environmentIntensity = 0.11;
    const warm = THREE.MathUtils.clamp(elevationDeg / 40, 0, 1);
    this.sun.color.setRGB(1, 0.78 + 0.18 * warm, 0.6 + 0.3 * warm);
    this.sun.intensity = 1.0 + 2.4 * THREE.MathUtils.clamp(elevationDeg / 25, 0, 1);
  }

  updateSunPosition() {
    const b = this.bounds;
    const center = b ? new THREE.Vector3().fromArray(b.center) : new THREE.Vector3(0, 5, 0);
    const radius = Math.max(b ? b.radius : 12, this.forest?.radius ?? 0);
    this.sun.position.copy(center).addScaledVector(this.sunDir, radius * 3);
    this.sun.target.position.copy(center);
    const cam = this.sun.shadow.camera;
    const r = radius * 1.15;
    cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
    cam.near = radius * 0.5;
    cam.far = radius * 6;
    cam.updateProjectionMatrix();
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setView(view) {
    const prev = this.view;
    this.view = { ...this.view, ...view };
    windUniforms.uWindStrength.value = this.view.wind;
    const volOn = this.view.leafVolume !== false;
    foliageUniforms.uCenterNormals.value = volOn ? (this.view.centerNormals ?? 1.0) : 0.0;
    foliageUniforms.uCardPuff.value = volOn ? (this.view.leafPuff ?? 0) : 0.0;
    // (cards seen edge-on fade out only where they are turned to the camera: neither is in Caldera)
    foliageUniforms.uEdgeFade.value = foliageUniforms.uCardPuff.value > 0 ? 1.0 : 0.0;
    const a = this.view.windDir * DEG;
    windUniforms.uWindDir.value.set(Math.cos(a), Math.sin(a));
    if (prev.sunAzimuth !== this.view.sunAzimuth || prev.sunElevation !== this.view.sunElevation) {
      if (this.view.sunAzimuth != null) this.setSun(this.view.sunAzimuth, this.view.sunElevation);
    }
    this.ground.visible = this.view.ground;
    this.blob.visible = this.view.ground;
    this.controls.autoRotate = !!this.view.autoRotate;
    this.controls.autoRotateSpeed = 0.6;
    if (this.skeleton) this.skeleton.visible = this.view.skeleton;
    if (!!prev.forest !== !!this.view.forest) {
      this.refreshForest();
      this.frame();
    }
    if (prev.mode !== this.view.mode) this.applyMode();
  }

  /** textures: Map materialId -> { maps, version, params, kind } */
  setTextures(textures) {
    this.textures = textures;
    for (const [key, mat] of this.materials) {
      const materialId = key.split('|')[1];
      const t = textures.get(materialId);
      if (!t) continue;
      if (mat.userData.version === t.version) continue;
      this.assignMaps(mat, t);
    }
    this.applyMode();
  }

  assignMaps(mat, t) {
    const hadMap = !!mat.map;
    mat.map = t.maps.albedo;
    mat.normalMap = t.maps.normal;
    mat.roughnessMap = t.maps.orm;
    mat.aoMap = t.maps.orm;
    mat.color.set(0xffffff);
    if (t.kind === 'leaf') {
      mat.alphaTest = t.params.alphaCutoff;
      mat.userData.uniforms.uTranslucencyMap.value = t.maps.translucency;
      mat.userData.uniforms.uSubsurface.value.copy(translucentColor(t.params.colorSubsurface));
      const depth = mat.userData.depthMaterial;
      depth.map = t.maps.albedo;
      depth.alphaTest = t.params.alphaCutoff;
      depth.needsUpdate = true;
    }
    mat.userData.version = t.version;
    if (!hadMap) mat.needsUpdate = true;
  }

  getMaterial(kind, materialId, noFlip, cardPuff = 0.45) {
    const key = `${kind}|${materialId}`;
    let mat = this.materials.get(key);
    if (!mat) {
      const t = this.textures.get(materialId);
      mat = kind === 'bark' ? createBarkMaterial(null, 'Bark') : createLeafMaterial(null, t?.params, 'Leaves');
      if (t) this.assignMaps(mat, t);
      this.materials.set(key, mat);
    }
    if (kind === 'leaf') {
      mat.userData.uniforms.uNoFlip.value = noFlip;
      mat.userData.uniforms.uMeshPuff.value = cardPuff;
    }
    return mat;
  }

  *meshes() {
    for (const g of this.lodGroups) {
      for (const child of g.children) if (child instanceof THREE.Mesh) yield child;
    }
  }

  fillGroup(group, result) {
    for (const child of [...group.children]) {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
      if (child instanceof THREE.InstancedMesh) child.dispose();
      group.remove(child);
    }
    for (const g of result?.groups || []) {
      const geo = new THREE.BufferGeometry();
      const A = g.attributes;
      geo.setAttribute('position', new THREE.BufferAttribute(A.position, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(A.normal, 3));
      geo.setAttribute('tangent', new THREE.BufferAttribute(A.tangent, 4));
      geo.setAttribute('uv', new THREE.BufferAttribute(A.uv, 2));
      const windAttr = new THREE.BufferAttribute(A.uv1, 2);
      geo.setAttribute('uv1', windAttr);
      geo.setAttribute('wind', windAttr);
      geo.setAttribute('color', new THREE.BufferAttribute(A.color, 4));
      if (A.rawNormal) geo.setAttribute('rawNormal', new THREE.BufferAttribute(A.rawNormal, 3));
      if (A.cardOffset) geo.setAttribute('cardOffset', new THREE.BufferAttribute(A.cardOffset, 3));
      geo.setIndex(new THREE.BufferAttribute(g.index, 1));
      geo.computeBoundingSphere();
      const mat = this.getMaterial(g.kind, g.materialId, g.kind === 'leaf' ? 0.85 : 0, g.cardPuff ?? 0.45);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = g.kind === 'bark' ? 'Bark' : 'Leaves';
      mesh.userData.group = g;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.customDepthMaterial = g.kind === 'leaf' ? mat.userData.depthMaterial : (this.barkDepth ??= barkDepthMaterial());
      group.add(mesh);
    }
  }

  /**
   * The forest view: the tree shown stands in a small wood of copies of itself (turned, of
   * different sizes, same materials and light), to tell what a tree looks like alone from what
   * many of them look like together. The copies show the mesh level the tree shows.
   */
  refreshForest() {
    for (const group of this.lodGroups) {
      for (const child of [...group.children]) {
        if (!(child instanceof THREE.InstancedMesh)) continue;
        child.dispose();
        group.remove(child);
      }
    }
    this.forest = null;
    if (!this.view.forest || !this.bounds || !this.result) {
      this.updateSunPosition();
      this.onForest?.(0);
      return;
    }
    // a jittered grid, as a wood is planted: the crowns touch and overlap; fewer copies of a heavy tree
    const crown = this.result.canopy?.radii;
    const reach = crown ? (crown[0] + crown[2]) / 2 : this.bounds.radius * 0.5;
    const spacing = Math.max(1, reach);
    const want = THREE.MathUtils.clamp(1.5e6 / Math.max(1, this.result.stats?.triangles ?? 3000), 24, 120);
    const rings = Math.floor((Math.sqrt(want + 1) - 1) / 2);
    let seed = 20261205;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const matrices = [];
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let gz = -rings; gz <= rings; gz++) {
      for (let gx = -rings; gx <= rings; gx++) {
        const jx = rnd() - 0.5, jz = rnd() - 0.5, yaw = rnd() * Math.PI * 2, size = 0.8 + 0.35 * rnd(), gap = rnd();
        if ((gx === 0 && gz === 0) || gap < 0.12) continue;
        p.set((gx + jx * 0.8) * spacing, 0, (gz + jz * 0.8) * spacing);
        matrices.push(new THREE.Matrix4().compose(p, q.setFromAxisAngle(up, yaw), s.setScalar(size)));
      }
    }
    this.forest = { count: matrices.length + 1, radius: (rings + 0.6) * spacing + this.bounds.radius };
    for (let level = 0; level < LOD_COUNT; level++) {
      const group = this.lodGroups[level];
      for (const mesh of [...group.children]) {
        if (!(mesh instanceof THREE.Mesh) || mesh instanceof THREE.InstancedMesh) continue;
        const copies = new THREE.InstancedMesh(mesh.geometry, mesh.material, matrices.length);
        matrices.forEach((m, i) => copies.setMatrixAt(i, m));
        copies.name = `${mesh.name} (forest)`;
        copies.userData.group = mesh.userData.group;
        copies.userData.forest = true;
        copies.castShadow = true;
        copies.receiveShadow = true;
        copies.customDepthMaterial = mesh.customDepthMaterial;
        copies.frustumCulled = false; // the copies lie all round: the geometry's own bounds do not hold them
        group.add(copies);
      }
    }
    this.updateSunPosition();
    this.applyMode();
    this.onForest?.(this.forest.count);
  }

  /** Lower LOD result for the preview (level >= 1); null clears it. */
  setLodResult(level, result) {
    this.lodResults[level] = result;
    this.fillGroup(this.lodGroups[level], result);
    if (this.view.forest) this.refreshForest();
    this.applyMode();
  }

  /** Billboard impostor preview from a bake (see impostor/impostor.js); null clears it. */
  setImpostor(bake, opts) {
    const group = this.lodGroups[IMPOSTOR_LEVEL];
    for (const child of [...group.children]) {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
      child.userData.dispose?.();
      group.remove(child);
    }
    this.impostor = bake;
    if (bake) group.add(createImpostorMesh(bake, opts));
  }

  clearLods() {
    for (let l = 1; l < LOD_COUNT; l++) this.setLodResult(l, null);
    this.setImpostor(null);
  }

  /** Picks the visible LOD: fixed, or by camera distance with the exported Godot ranges. */
  updateLod() {
    const want = this.view.lod ?? 0;
    let level = want;
    let dist = null;
    if (want === 'auto' && this.bounds) {
      dist = this.camera.position.distanceTo(new THREE.Vector3().fromArray(this.bounds.center));
      const r = lodRanges(Math.max(0.5, this.bounds.max.y));
      level = r.findIndex((x) => dist < x.end);
      if (level === IMPOSTOR_LEVEL && !this.impostor) level = LOD_COUNT - 1;
    }
    if (this.view.forest && level === IMPOSTOR_LEVEL) level = LOD_COUNT - 1; // the copies are meshes
    const ready = level === IMPOSTOR_LEVEL ? !!this.impostor : level === 0 || !!this.lodResults[level];
    if (!ready) level = 0; // still generating
    this.lodGroups.forEach((g, l) => (g.visible = l === level));
    const moved = dist != null && (this.lodDistance == null || Math.abs(dist - this.lodDistance) > 0.5);
    if (level !== this.activeLod || moved || (dist == null) !== (this.lodDistance == null)) {
      this.activeLod = level;
      this.lodDistance = dist;
      this.onLod?.(level, dist);
    }
  }

  setResult(result, { reframe = false } = {}) {
    if (this.skeleton) {
      this.skeleton.geometry.dispose();
      this.scene.remove(this.skeleton);
      this.skeleton = null;
    }
    this.result = result;
    this.fillGroup(this.lodGroups[0], result);
    if (!result) return;

    if (result.skeleton?.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(result.skeleton, 3));
      this.skeleton = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xff5ab4, depthTest: false, transparent: true, opacity: 0.85 }));
      this.skeleton.renderOrder = 10;
      this.skeleton.visible = this.view.skeleton;
      this.scene.add(this.skeleton);
    }

    if (result.bounds) {
      const min = new THREE.Vector3().fromArray(result.bounds.min);
      const max = new THREE.Vector3().fromArray(result.bounds.max);
      const center = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);
      const radius = Math.max(0.5, min.distanceTo(max) / 2);
      this.bounds = { center: center.toArray(), radius, min, max };
      windUniforms.uTreeHeight.value = Math.max(0.5, max.y);
      const crown = result.canopy?.radii;
      foliageUniforms.uShadowLift.value = crownShadowLift(crown ? (crown[0] + crown[2]) / 2 : radius * 0.5);
      if (this.view.forest) this.refreshForest();
      else this.updateSunPosition();
      // Direct shadows already cover the crown. Anchor contact shading at the stem base.
      const contactDiameter = radius * 0.45;
      this.blob.scale.set(contactDiameter, contactDiameter, 1);
      if (reframe || !this.framed) this.frame();
    }
    this.applyMode();
  }

  frame() {
    if (!this.bounds) return;
    const { center } = this.bounds;
    const c = new THREE.Vector3().fromArray(center);
    // (the forest view: from above, over the whole wood, as a city builder looks at one)
    const radius = this.forest ? (this.forest.radius * 0.8) / Math.min(1, this.camera.aspect) : this.bounds.radius;
    const dist = radius / Math.sin((this.camera.fov * DEG) / 2) * 1.05;
    const dir = (this.forest ? new THREE.Vector3(-0.55, 0.55, 1) : new THREE.Vector3(-0.55, 0.22, 1)).normalize();
    this.camera.position.copy(c).addScaledVector(dir, dist);
    this.camera.near = Math.max(0.01, dist / 500);
    this.camera.far = Math.max(2000, dist * 20);
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(c);
    this.controls.minDistance = radius * 0.05;
    // far enough to reach the billboard range in the LOD preview
    this.controls.maxDistance = Math.max(dist * 6, lodRanges(Math.max(0.5, this.bounds.max.y))[IMPOSTOR_LEVEL].begin * 1.6);
    this.controls.update();
    this.framed = true;
  }

  applyMode() {
    const mode = this.view.mode;
    for (const mesh of this.meshes()) {
      if (mesh.userData.impostor) continue;
      const g = mesh.userData.group;
      const lit = this.getMaterial(g.kind, g.materialId, g.kind === 'leaf' ? 0.85 : 0, g.cardPuff ?? 0.45);
      lit.wireframe = mode === 'wireframe';
      if (mode === 'lit' || mode === 'wireframe') {
        mesh.material = lit;
        continue;
      }
      const key = `${mode}|${g.kind}|${g.materialId}`;
      let dm = this.debugMaterials.get(key);
      if (!dm) {
        dm = new THREE.ShaderMaterial({
          vertexShader: DEBUG_VERT,
          fragmentShader: DEBUG_FRAG,
          uniforms: {
            uMode: { value: { albedo: 0, ao: 1, wind: 2 }[mode] ?? 0 },
            uMap: { value: null },
            uHasMap: { value: false },
            uAlphaTest: { value: g.kind === 'leaf' ? 0.45 : 0 },
          },
          side: g.kind === 'leaf' ? THREE.DoubleSide : THREE.FrontSide,
        });
        this.debugMaterials.set(key, dm);
      }
      dm.uniforms.uMap.value = lit.map;
      dm.uniforms.uHasMap.value = !!lit.map;
      dm.uniforms.uAlphaTest.value = g.kind === 'leaf' ? lit.alphaTest : 0;
      mesh.material = dm;
    }
  }

  tick() {
    this.timer.update();
    const dt = Math.min(0.1, this.timer.getDelta());
    windUniforms.uTime.value += dt;
    this.controls.update();
    this.updateLod();
    this.renderer.render(this.scene, this.camera);
  }

  /** Render a square screenshot (for thumbnails / docs). */
  snapshot(size = 1024) {
    const prev = new THREE.Vector2();
    this.renderer.getSize(prev);
    const aspect = this.camera.aspect;
    this.renderer.setSize(size, size, false);
    this.camera.aspect = 1;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/png');
    this.renderer.setSize(prev.x, prev.y, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    return url;
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
