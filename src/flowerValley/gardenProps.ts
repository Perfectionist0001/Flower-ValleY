/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  PLAZA_CENTER,
  WORLD_TILE,
  createBarkTexture,
  createStoneTexture,
  createWoodTexture,
  endlessHeight,
  endlessNormal,
  getTileLanePoint,
  pathDistance,
  wrapCoord,
} from './terrain';
import { createRadialGlowTexture } from './atmosphere';
import { GardenColliders } from './physics';
import { GpuMeadowUniforms } from './gpuShaders';
import {
  createBlossomClusterTexture,
  createLeafClusterTexture,
  createSurfaceBumpTexture,
} from './naturalTextures';
import { createRoseHeadGeometry } from './botanical';

export interface GardenPropsBundle {
  group: THREE.Group;
  colliders: GardenColliders;
  updateWrap: (playerX: number, playerZ: number, nightFactor: number, elapsed: number) => void;
  dispose: () => void;
}

function makeRng(seed = 1337): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createCrossedCardGeometry(size = 1.0): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const configs: { rx: number; ry: number; rz: number; ty: number; scale: number }[] = [
    { rx: 0.16, ry: 0.0, rz: 0.08, ty: 0.0, scale: 1.0 },
    { rx: -0.14, ry: Math.PI * 0.52, rz: -0.06, ty: 0.04, scale: 0.96 },
    { rx: -1.18, ry: Math.PI * 0.25, rz: 0.22, ty: 0.14, scale: 0.92 },
  ];

  for (const cfg of configs) {
    const plane = new THREE.PlaneGeometry(size * cfg.scale, size * cfg.scale, 2, 2);
    const pos = plane.getAttribute('position');
    // Gently cup/arch each botanical card so foliage catches light with real 3D curvature
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const r2 = (px * px + py * py) / Math.max(0.01, size * size * 0.25);
      pos.setZ(i, -r2 * size * 0.13);
    }
    plane.rotateX(cfg.rx);
    plane.rotateY(cfg.ry);
    plane.rotateZ(cfg.rz);
    plane.translate(0, cfg.ty * size, 0);
    plane.computeVertexNormals();
    parts.push(plane);
  }

  const merged = mergeSimpleGeos(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

function createOrganicRockGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      Math.sin(x * 3.1 + z * 2.2) * 0.15 +
      Math.cos(y * 2.8 - x * 1.9) * 0.12;
    // Flat grounded underside, natural weathered boulder top
    const wy = y < 0 ? y * 0.42 : y * 0.68;
    pos.setXYZ(i, x * (1 + n), wy * (1 + n * 0.4), z * (0.85 + n));
  }
  geo.computeVertexNormals();
  return geo;
}

function createFlagstoneGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.62, 0.7, 0.11, 8, 1);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const wobble = 1.0 + Math.sin(a * 3.0 + 0.5) * 0.11 + Math.cos(a * 5.0) * 0.06;
    pos.setXYZ(i, x * wobble, y, z * wobble);
  }
  geo.computeVertexNormals();
  return geo;
}

function mergeSimpleGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIdx = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.getAttribute('normal')) ni.computeVertexNormals();
    totalVerts += ni.getAttribute('position').count;
    return ni;
  });

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (const g of nonIdx) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    const count = p.count;
    for (let i = 0; i < count; i++) {
      const i3 = (offset + i) * 3;
      const i2 = (offset + i) * 2;
      pos[i3] = p.getX(i);
      pos[i3 + 1] = p.getY(i);
      pos[i3 + 2] = p.getZ(i);
      norm[i3] = n.getX(i);
      norm[i3 + 1] = n.getY(i);
      norm[i3 + 2] = n.getZ(i);
      if (u) {
        uv[i2] = u.getX(i);
        uv[i2 + 1] = u.getY(i);
      }
    }
    offset += count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

function createTreeTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.35, 0),
    new THREE.Vector3(0.08, 1.3, 0.04),
    new THREE.Vector3(-0.06, 2.7, -0.05),
    new THREE.Vector3(0.04, 3.85, 0.03),
  ]);
  const trunk = new THREE.TubeGeometry(trunkCurve, 10, 0.34, 8, false);
  const tPos = trunk.getAttribute('position');
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const y = tPos.getY(i);
    const z = tPos.getZ(i);
    const t = THREE.MathUtils.clamp((y + 0.35) / 4.2, 0, 1);
    const c = trunkCurve.getPoint(t);
    const scale = t < 0.18 ? 1.55 - t * 2.2 : THREE.MathUtils.lerp(1.15, 0.42, (t - 0.18) / 0.82);
    tPos.setXYZ(i, c.x + (x - c.x) * scale, y, c.z + (z - c.z) * scale);
  }
  trunk.computeVertexNormals();
  parts.push(trunk);

  const boughConfigs = [
    { angle: 0.3, reach: 1.65, topY: 5.2, r: 0.17 },
    { angle: 2.35, reach: 1.85, topY: 4.9, r: 0.16 },
    { angle: 4.5, reach: 1.55, topY: 5.35, r: 0.15 },
    { angle: 1.3, reach: 1.25, topY: 5.6, r: 0.12 },
  ];
  for (const cfg of boughConfigs) {
    const ex = Math.cos(cfg.angle) * cfg.reach;
    const ez = Math.sin(cfg.angle) * cfg.reach;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 2.95, 0),
      new THREE.Vector3(ex * 0.52, 3.85, ez * 0.52),
      new THREE.Vector3(ex, cfg.topY, ez),
    ]);
    const bough = new THREE.TubeGeometry(curve, 6, cfg.r, 6, false);
    const bPos = bough.getAttribute('position');
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i);
      const y = bPos.getY(i);
      const z = bPos.getZ(i);
      const t = THREE.MathUtils.clamp((y - 2.95) / (cfg.topY - 2.95), 0, 1);
      const c = curve.getPoint(t);
      const scale = THREE.MathUtils.lerp(1.0, 0.45, t);
      bPos.setXYZ(i, c.x + (x - c.x) * scale, y, c.z + (z - c.z) * scale);
    }
    bough.computeVertexNormals();
    parts.push(bough);
  }

  const merged = mergeSimpleGeos(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

function createGardenBenchGroup(
  woodMat: THREE.MeshStandardMaterial,
  ironMat: THREE.MeshStandardMaterial,
  castShadow: boolean,
): THREE.Group {
  const bench = new THREE.Group();
  const seatGeo = new THREE.BoxGeometry(1.78, 0.055, 0.13);
  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(seatGeo, woodMat);
    slat.position.set(0, 0.46, -0.15 + i * 0.155);
    slat.castShadow = castShadow;
    slat.receiveShadow = true;
    bench.add(slat);
  }
  const backGeo = new THREE.BoxGeometry(1.78, 0.12, 0.048);
  for (let i = 0; i < 2; i++) {
    const slat = new THREE.Mesh(backGeo, woodMat);
    slat.position.set(0, 0.7 + i * 0.17, -0.27 - i * 0.04);
    slat.rotation.x = -0.22;
    slat.castShadow = castShadow;
    slat.receiveShadow = true;
    bench.add(slat);
  }
  const legGeo = new THREE.BoxGeometry(0.06, 0.48, 0.06);
  const backPostGeo = new THREE.BoxGeometry(0.055, 0.56, 0.055);
  const crossGeo = new THREE.BoxGeometry(0.055, 0.055, 0.48);
  const armGeo = new THREE.BoxGeometry(0.065, 0.04, 0.5);

  for (const sx of [-0.74, 0.74]) {
    const frontLeg = new THREE.Mesh(legGeo, ironMat);
    frontLeg.position.set(sx, 0.23, 0.18);
    frontLeg.castShadow = castShadow;
    bench.add(frontLeg);
    const backLeg = new THREE.Mesh(legGeo, ironMat);
    backLeg.position.set(sx, 0.23, -0.2);
    backLeg.castShadow = castShadow;
    bench.add(backLeg);
    const backPost = new THREE.Mesh(backPostGeo, ironMat);
    backPost.position.set(sx, 0.68, -0.26);
    backPost.rotation.x = -0.22;
    backPost.castShadow = castShadow;
    bench.add(backPost);
    const seatBar = new THREE.Mesh(crossGeo, ironMat);
    seatBar.position.set(sx, 0.42, -0.01);
    bench.add(seatBar);
    const arm = new THREE.Mesh(armGeo, ironMat);
    arm.position.set(sx, 0.64, -0.01);
    arm.castShadow = castShadow;
    bench.add(arm);
    const armFront = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.05), ironMat);
    armFront.position.set(sx, 0.54, 0.2);
    bench.add(armFront);
  }
  return bench;
}

// Handcrafted carved limestone birdbath with calm sky-reflective water & animated ripple ring
function createBirdbathGroup(
  stoneMat: THREE.MeshStandardMaterial,
  castShadow: boolean,
): { group: THREE.Group; ripple: THREE.Mesh; disposables: { dispose: () => void }[] } {
  const group = new THREE.Group();
  const baseGeo = new THREE.CylinderGeometry(0.42, 0.52, 0.14, 14);
  const base = new THREE.Mesh(baseGeo, stoneMat);
  base.position.y = 0.07;
  base.castShadow = castShadow;
  base.receiveShadow = true;
  group.add(base);

  const pedGeo = new THREE.CylinderGeometry(0.14, 0.2, 0.68, 12);
  const ped = new THREE.Mesh(pedGeo, stoneMat);
  ped.position.y = 0.45;
  ped.castShadow = castShadow;
  ped.receiveShadow = true;
  group.add(ped);

  const bowlGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.14, 0.0),
      new THREE.Vector2(0.55, 0.08),
      new THREE.Vector2(0.76, 0.2),
      new THREE.Vector2(0.78, 0.25),
      new THREE.Vector2(0.68, 0.25),
      new THREE.Vector2(0.52, 0.14),
      new THREE.Vector2(0.0, 0.11),
    ],
    22,
  );
  const bowl = new THREE.Mesh(bowlGeo, stoneMat);
  bowl.position.y = 0.76;
  bowl.castShadow = castShadow;
  bowl.receiveShadow = true;
  group.add(bowl);

  const waterGeo = new THREE.CircleGeometry(0.66, 22);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b6e8a,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 0.9,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.965;
  group.add(water);

  const rippleGeo = new THREE.RingGeometry(0.12, 0.145, 24);
  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xdcf0ff,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const ripple = new THREE.Mesh(rippleGeo, rippleMat);
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.y = 0.972;
  group.add(ripple);

  return {
    group,
    ripple,
    disposables: [baseGeo, pedGeo, bowlGeo, waterGeo, waterMat, rippleGeo, rippleMat],
  };
}

// Arched cedar garden pergola draped with climbing green foliage & rose/wisteria blossoms
function createGardenPergolaGroup(
  woodMat: THREE.MeshStandardMaterial,
  ivyMat: THREE.MeshStandardMaterial,
  blossomMat: THREE.MeshStandardMaterial,
  castShadow: boolean,
): { group: THREE.Group; disposables: { dispose: () => void }[] } {
  const group = new THREE.Group();
  const postGeo = new THREE.BoxGeometry(0.18, 2.85, 0.18);
  const beamGeo = new THREE.BoxGeometry(4.4, 0.16, 0.18);
  const slatGeo = new THREE.BoxGeometry(0.1, 0.08, 2.25);
  const braceGeo = new THREE.BoxGeometry(0.12, 0.72, 0.12);

  for (const sx of [-1.85, 1.85]) {
    for (const sz of [-0.75, 0.75]) {
      const post = new THREE.Mesh(postGeo, woodMat);
      post.position.set(sx, 1.38, sz);
      post.castShadow = castShadow;
      post.receiveShadow = true;
      group.add(post);
    }
    const sideHeader = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 2.15), woodMat);
    sideHeader.position.set(sx, 2.75, 0);
    sideHeader.castShadow = castShadow;
    group.add(sideHeader);

    const brace = new THREE.Mesh(braceGeo, woodMat);
    brace.position.set(sx > 0 ? sx - 0.25 : sx + 0.25, 2.52, 0.75);
    brace.rotation.z = sx > 0 ? -0.78 : 0.78;
    group.add(brace);
  }

  for (const sz of [-0.75, 0.75]) {
    const beam = new THREE.Mesh(beamGeo, woodMat);
    beam.position.set(0, 2.88, sz);
    beam.castShadow = castShadow;
    group.add(beam);
  }
  for (let i = 0; i < 9; i++) {
    const slat = new THREE.Mesh(slatGeo, woodMat);
    slat.position.set(-1.92 + i * 0.48, 2.98, 0);
    slat.castShadow = castShadow;
    group.add(slat);
  }

  // Lush climbing ivy & delicate blossom sprays draping across the timber arch
  const rng = makeRng(909);
  const ivyGeo = createCrossedCardGeometry(0.62);
  const flowerGeo = createCrossedCardGeometry(0.46);

  for (let i = 0; i < 34; i++) {
    const isTop = i < 20;
    const m = new THREE.Mesh(ivyGeo, ivyMat);
    if (isTop) {
      m.position.set((rng() * 2 - 1) * 1.98, 2.94 + rng() * 0.24, (rng() * 2 - 1) * 0.88);
      m.scale.set(0.95 + rng() * 0.48, 0.72 + rng() * 0.34, 0.95 + rng() * 0.45);
    } else {
      const side = i % 2 === 0 ? -1 : 1;
      m.position.set(side * (1.82 + (rng() - 0.5) * 0.22), 0.7 + rng() * 2.15, (rng() - 0.5) * 1.45);
      m.scale.set(0.75 + rng() * 0.35, 0.85 + rng() * 0.35, 0.75 + rng() * 0.35);
    }
    m.rotation.set((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    group.add(m);
  }

  for (let i = 0; i < 26; i++) {
    const isTop = i < 16;
    const b = new THREE.Mesh(flowerGeo, blossomMat);
    if (isTop) {
      b.position.set((rng() * 2 - 1) * 1.86, 2.86 + rng() * 0.32, (rng() * 2 - 1) * 0.96);
    } else {
      const side = i % 2 === 0 ? -1 : 1;
      b.position.set(side * (1.85 + (rng() - 0.5) * 0.26), 0.95 + rng() * 1.95, (rng() - 0.5) * 1.35);
    }
    b.rotation.set((rng() - 0.5) * 0.5, rng() * Math.PI * 2, (rng() - 0.5) * 0.5);
    b.scale.setScalar(0.75 + rng() * 0.48);
    group.add(b);
  }

  // Real 3D climbing crimson, velvet red & blush roses nestled along the pergola posts & arch
  const climbingRoseGeo = createRoseHeadGeometry();
  const climbColors = [0xa6182c, 0xc72b48, 0xe07e98, 0xf2cfd8, 0xd45b4e];
  const createPergolaRoseMat = (hex: number) => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.0,
      sheen: 0.42,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(0xfff0f2),
      envMapIntensity: 0.16,
      side: THREE.DoubleSide,
    });
    const tint = new THREE.Color(hex);
    mat.customProgramCacheKey = () => `fv-pergola-rose-${hex}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRoseTint = { value: tint };
      shader.vertexShader =
        /* glsl */ `
        attribute vec3 aPartColor;
        attribute float aColorMix;
        varying vec3 vPRBase;
        varying float vPRMix;
        ` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vPRBase = aPartColor;
        vPRMix = aColorMix;
        `,
      );
      shader.fragmentShader =
        /* glsl */ `
        uniform vec3 uRoseTint;
        varying vec3 vPRBase;
        varying float vPRMix;
        ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        diffuseColor.rgb = mix(vPRBase, vPRBase * uRoseTint, vPRMix);
        `,
      );
    };
    return mat;
  };
  const roseMaterials = climbColors.map((hex) => createPergolaRoseMat(hex));

  for (let i = 0; i < 30; i++) {
    const isTop = i < 18;
    const mat = roseMaterials[i % roseMaterials.length];
    const rose = new THREE.Mesh(climbingRoseGeo, mat);
    if (isTop) {
      rose.position.set((rng() * 2 - 1) * 1.9, 2.74 + rng() * 0.36, (rng() * 2 - 1) * 0.98);
      rose.rotation.set((rng() - 0.5) * 1.1 + 2.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.8);
    } else {
      const side = i % 2 === 0 ? -1 : 1;
      rose.position.set(
        side * (1.84 + (rng() - 0.5) * 0.28),
        0.92 + rng() * 1.85,
        (rng() - 0.5) * 1.38,
      );
      rose.rotation.set(0.85 + (rng() - 0.5) * 0.6, side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, (rng() - 0.5) * 0.6);
    }
    rose.scale.setScalar(0.72 + rng() * 0.38);
    group.add(rose);
  }

  return {
    group,
    disposables: [postGeo, beamGeo, slatGeo, braceGeo, ivyGeo, flowerGeo, climbingRoseGeo, ...roseMaterials],
  };
}

// Vintage cast-iron garden lantern post that automatically glows warmly at dusk & night
function createLanternGroup(
  ironMat: THREE.MeshStandardMaterial,
  glassMat: THREE.MeshStandardMaterial,
  haloTex: THREE.CanvasTexture,
  castShadow: boolean,
): { group: THREE.Group; haloMat: THREE.SpriteMaterial; disposables: { dispose: () => void }[] } {
  const group = new THREE.Group();
  const baseGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.22, 8);
  const base = new THREE.Mesh(baseGeo, ironMat);
  base.position.y = 0.11;
  group.add(base);

  const poleGeo = new THREE.CylinderGeometry(0.038, 0.055, 2.15, 8);
  const pole = new THREE.Mesh(poleGeo, ironMat);
  pole.position.y = 1.2;
  pole.castShadow = castShadow;
  group.add(pole);

  const glassGeo = new THREE.CylinderGeometry(0.13, 0.1, 0.3, 6);
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.y = 2.4;
  group.add(glass);

  const capGeo = new THREE.ConeGeometry(0.22, 0.18, 6);
  const cap = new THREE.Mesh(capGeo, ironMat);
  cap.position.y = 2.63;
  group.add(cap);

  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.y = 2.4;
  halo.scale.set(2.4, 2.4, 1);
  group.add(halo);

  return {
    group,
    haloMat,
    disposables: [baseGeo, poleGeo, glassGeo, capGeo, haloMat],
  };
}

function patchWrappedPropMaterial(
  mat: THREE.Material,
  uniforms: GpuMeadowUniforms,
  swayAmp: number,
  useTint: boolean,
  cacheKey: string,
): void {
  const isFoliage = swayAmp > 0;
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSunColor = uniforms.uSunColor;
    shader.uniforms.uNightFactor = uniforms.uNightFactor;

    shader.vertexShader =
      /* glsl */ `
      uniform float uTime;
      uniform vec3 uPlayerPos;
      uniform vec2 uWindDir;
      attribute vec2 aTileAnchor;
      ${swayAmp > 0 ? 'attribute float aWindPhase;' : ''}
      ${useTint ? 'attribute vec3 aInstanceTint;\nvarying vec3 vGpTint;' : ''}
      varying vec3 vGpWorldPos;

      vec2 gpWrapDelta(vec2 anchor, vec2 center, float span) {
        vec2 minP = center - vec2(span * 0.5);
        vec2 wrapped = mod(anchor - minP, vec2(span)) + minP;
        return wrapped - anchor;
      }
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      ${useTint ? 'vGpTint = aInstanceTint;' : ''}
      ${
        swayAmp > 0
          ? /* glsl */ `
        float gpGust = sin(uTime * 0.62 - dot(aTileAnchor, uWindDir) * 0.14) * 0.5 + 0.5;
        float gpSway = (sin(uTime * 1.18 + aWindPhase) * 0.72 + gpGust * 0.65) * ${swayAmp.toFixed(4)};
        float gpH = 0.4 + max(0.0, transformed.y + 0.5) * 0.5;
        transformed.x += uWindDir.x * gpSway * gpH;
        transformed.z += uWindDir.y * gpSway * gpH + cos(uTime * 0.85 + aWindPhase * 1.3) * ${(swayAmp * 0.48).toFixed(4)};
      `
          : ''
      }
      `,
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      /* glsl */ `
      vec4 mvPosition = vec4( transformed, 1.0 );
      vec2 gpShift = vec2(0.0);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
        gpShift = gpWrapDelta(aTileAnchor, uPlayerPos.xz, ${WORLD_TILE.toFixed(1)});
        mvPosition.xz += gpShift;
      #endif
      vGpWorldPos = (modelMatrix * mvPosition).xyz;
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;
      `,
    );

    if (shader.vertexShader.includes('#include <worldpos_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        #if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
          worldPosition.xz += gpShift;
        #endif
        `,
      );
    }

    if (shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader =
        /* glsl */ `
        uniform float uTime;
        uniform vec2 uWindDir;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        varying vec3 vGpWorldPos;
        ${useTint ? 'varying vec3 vGpTint;' : ''}

        float gpCloudSun(vec2 worldXZ) {
          vec2 drift = uWindDir * (uTime * 1.45);
          vec2 p = (worldXZ - drift) * 0.032;
          float w1 = sin(p.x * 1.3 + sin(p.y * 0.9) * 0.85) * 0.5 + 0.5;
          float w2 = cos(p.y * 1.5 - p.x * 0.7 + cos(p.x * 1.1) * 0.6) * 0.5 + 0.5;
          float w3 = sin((p.x + p.y) * 2.15 + 1.4) * 0.5 + 0.5;
          float density = w1 * 0.45 + w2 * 0.35 + w3 * 0.2;
          float shade = smoothstep(0.42, 0.76, density);
          float dayWeight = 1.0 - smoothstep(0.25, 0.82, uNightFactor);
          return mix(1.0, 1.0 - shade * 0.38, dayWeight);
        }
        ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        ${useTint ? 'diffuseColor.rgb *= vGpTint;' : '#include <color_fragment>'}
        diffuseColor.rgb *= gpCloudSun(vGpWorldPos.xz);
        `,
      );

      if (isFoliage && shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          vec3 gpCam = normalize(vGpWorldPos - cameraPosition);
          float gpBack = pow(clamp(dot(gpCam, normalize(uSunDir)), 0.0, 1.0), 3.0);
          float gpDay = 1.0 - smoothstep(0.28, 0.8, uNightFactor);
          totalEmissiveRadiance += diffuseColor.rgb * uSunColor * (gpBack * 0.28 * gpDay * gpCloudSun(vGpWorldPos.xz));
          `,
        );
      }
    }
  };
}

// Wrapped multi-part rose bloom shader keeping rose sepals & hips green while adding backlit ruby SSS
function patchWrappedRoseBloomMaterial(
  mat: THREE.Material,
  uniforms: GpuMeadowUniforms,
  swayAmp: number,
  cacheKey: string,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSunColor = uniforms.uSunColor;
    shader.uniforms.uNightFactor = uniforms.uNightFactor;

    shader.vertexShader =
      /* glsl */ `
      uniform float uTime;
      uniform vec3 uPlayerPos;
      uniform vec2 uWindDir;
      attribute vec2 aTileAnchor;
      attribute float aWindPhase;
      attribute vec3 aPartColor;
      attribute float aColorMix;
      attribute vec3 aInstanceTint;
      varying vec3 vRBBase;
      varying float vRBMix;
      varying vec3 vRBTint;
      varying vec3 vRBWorldPos;

      vec2 rbWrapDelta(vec2 anchor, vec2 center, float span) {
        vec2 minP = center - vec2(span * 0.5);
        vec2 wrapped = mod(anchor - minP, vec2(span)) + minP;
        return wrapped - anchor;
      }
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vRBBase = aPartColor;
      vRBMix = aColorMix;
      vRBTint = aInstanceTint;
      float rbGust = sin(uTime * 0.62 - dot(aTileAnchor, uWindDir) * 0.14) * 0.5 + 0.5;
      float rbSway = (sin(uTime * 1.2 + aWindPhase) * 0.72 + rbGust * 0.65) * ${swayAmp.toFixed(4)};
      transformed.x += uWindDir.x * rbSway;
      transformed.z += uWindDir.y * rbSway;
      `,
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      /* glsl */ `
      vec4 mvPosition = vec4( transformed, 1.0 );
      vec2 rbShift = vec2(0.0);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
        rbShift = rbWrapDelta(aTileAnchor, uPlayerPos.xz, ${WORLD_TILE.toFixed(1)});
        mvPosition.xz += rbShift;
      #endif
      vRBWorldPos = (modelMatrix * mvPosition).xyz;
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;
      `,
    );

    if (shader.vertexShader.includes('#include <worldpos_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        #if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
          worldPosition.xz += rbShift;
        #endif
        `,
      );
    }

    if (shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader =
        /* glsl */ `
        uniform float uTime;
        uniform vec2 uWindDir;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        varying vec3 vRBBase;
        varying float vRBMix;
        varying vec3 vRBTint;
        varying vec3 vRBWorldPos;

        float rbCloudSun(vec2 worldXZ) {
          vec2 drift = uWindDir * (uTime * 1.45);
          vec2 p = (worldXZ - drift) * 0.032;
          float w1 = sin(p.x * 1.3 + sin(p.y * 0.9) * 0.85) * 0.5 + 0.5;
          float w2 = cos(p.y * 1.5 - p.x * 0.7 + cos(p.x * 1.1) * 0.6) * 0.5 + 0.5;
          float w3 = sin((p.x + p.y) * 2.15 + 1.4) * 0.5 + 0.5;
          float density = w1 * 0.45 + w2 * 0.35 + w3 * 0.2;
          float shade = smoothstep(0.42, 0.76, density);
          float dayWeight = 1.0 - smoothstep(0.25, 0.82, uNightFactor);
          return mix(1.0, 1.0 - shade * 0.38, dayWeight);
        }
        ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        diffuseColor.rgb = mix(vRBBase, vRBBase * vRBTint, vRBMix) * rbCloudSun(vRBWorldPos.xz);
        `,
      );

      if (shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          vec3 rbCam = normalize(vRBWorldPos - cameraPosition);
          float rbBack = pow(clamp(dot(rbCam, normalize(uSunDir)), 0.0, 1.0), 2.5);
          float rbDay = 1.0 - smoothstep(0.28, 0.82, uNightFactor);
          totalEmissiveRadiance += diffuseColor.rgb * uSunColor * (rbBack * 0.44 * vRBMix * rbDay * rbCloudSun(vRBWorldPos.xz));
          `,
        );
      }
    }
  };
}

export function buildGardenProps(
  uniforms: GpuMeadowUniforms,
  isSoftwareGl: boolean,
  isMobile = false,
): GardenPropsBundle {
  const rng = makeRng(4207);
  const group = new THREE.Group();
  const colliders: GardenColliders = {
    circles: [],
    boxes: [],
    tileSize: WORLD_TILE,
  };
  const disposables: { dispose: () => void }[] = [];

  const stoneTex = createStoneTexture();
  const barkTex = createBarkTexture();
  const woodTex = createWoodTexture();
  const leafTex = createLeafClusterTexture(101);
  const blossomTex = createBlossomClusterTexture(202);
  const stoneBump = createSurfaceBumpTexture('stone');
  const barkBump = createSurfaceBumpTexture('bark');
  const woodBump = createSurfaceBumpTexture('wood');
  const lanternHaloTex = createRadialGlowTexture(
    'rgba(255, 214, 128, 0.85)',
    'rgba(255, 168, 72, 0.25)',
  );
  disposables.push(
    stoneTex,
    barkTex,
    woodTex,
    leafTex,
    blossomTex,
    stoneBump,
    barkBump,
    woodBump,
    lanternHaloTex,
  );

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: stoneTex,
    bumpMap: stoneBump,
    bumpScale: 0.06,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x8f7e6f,
    map: barkTex,
    bumpMap: barkBump,
    bumpScale: 0.08,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.09,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x9c7b5f,
    map: woodTex,
    bumpMap: woodBump,
    bumpScale: 0.05,
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x222724,
    roughness: 0.52,
    metalness: 0.5,
    envMapIntensity: 0.28,
  });
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xf4ebd6,
    emissive: new THREE.Color(0xffb454),
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.0,
  });
  const ivyMat = new THREE.MeshStandardMaterial({
    color: 0x5c7a45,
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  const pergolaBlossomMat = new THREE.MeshStandardMaterial({
    color: 0xe6a6ba,
    map: blossomTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  disposables.push(stoneMat, barkMat, woodMat, ironMat, lanternGlassMat, ivyMat, pergolaBlossomMat);

  patchWrappedPropMaterial(barkMat, uniforms, 0, false, 'fv-wrap-bark-v2');

  const tempMat = new THREE.Matrix4();
  const tempPos = new THREE.Vector3();
  const tempQuat = new THREE.Quaternion();
  const tempScale = new THREE.Vector3();
  const tempNormal = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const rotQuat = new THREE.Quaternion();
  const tiltQuat = new THREE.Quaternion();
  const tempColor = new THREE.Color();

  const wrappedGroups: { group: THREE.Group; baseX: number; baseZ: number }[] = [];
  const lanternHalos: THREE.SpriteMaterial[] = [];

  // ---------- 1. Endless Flagstone Crossing & Meandering Stepping-Paths ----------
  const stonePositions: { x: number; z: number; sx: number; sz: number; rot: number; tint: number }[] = [];
  const stonePalette = [0xb3aca0, 0xa29b8e, 0xbfb8aa, 0x968f82, 0xa8a695];
  const halfTile = WORLD_TILE * 0.5;

  stonePositions.push({ x: PLAZA_CENTER.x, z: PLAZA_CENTER.z, sx: 1.55, sz: 1.55, rot: 0.2, tint: 0xbcb5a6 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    stonePositions.push({
      x: PLAZA_CENTER.x + Math.cos(a) * 1.95,
      z: PLAZA_CENTER.z + Math.sin(a) * 1.95,
      sx: 0.94 + rng() * 0.24,
      sz: 0.88 + rng() * 0.22,
      rot: a + rng() * 0.5,
      tint: stonePalette[Math.floor(rng() * stonePalette.length)],
    });
  }
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.14;
    if (rng() < 0.12) continue;
    stonePositions.push({
      x: PLAZA_CENTER.x + Math.cos(a) * 3.65,
      z: PLAZA_CENTER.z + Math.sin(a) * 3.65,
      sx: 0.85 + rng() * 0.28,
      sz: 0.78 + rng() * 0.22,
      rot: a + rng() * 0.6,
      tint: stonePalette[Math.floor(rng() * stonePalette.length)],
    });
  }

  for (let s = -halfTile + 0.8; s < halfTile; s += 1.68) {
    const pEW = getTileLanePoint('ew', s);
    stonePositions.push({
      x: pEW.x,
      z: pEW.z + (rng() - 0.5) * 0.5,
      sx: 0.9 + rng() * 0.36,
      sz: 0.82 + rng() * 0.32,
      rot: rng() * Math.PI * 2,
      tint: stonePalette[Math.floor(rng() * stonePalette.length)],
    });
    const pNS = getTileLanePoint('ns', s);
    stonePositions.push({
      x: pNS.x + (rng() - 0.5) * 0.5,
      z: pNS.z,
      sx: 0.9 + rng() * 0.36,
      sz: 0.82 + rng() * 0.32,
      rot: rng() * Math.PI * 2,
      tint: stonePalette[Math.floor(rng() * stonePalette.length)],
    });
  }

  const flagGeo = createFlagstoneGeometry();
  const flagMat = stoneMat.clone();
  patchWrappedPropMaterial(flagMat, uniforms, 0, true, 'fv-wrap-flag-v2');
  disposables.push(flagGeo, flagMat);

  const flagMesh = new THREE.InstancedMesh(flagGeo, flagMat, stonePositions.length);
  flagMesh.frustumCulled = false;
  flagMesh.receiveShadow = !isSoftwareGl;

  const flagAnchors = new Float32Array(stonePositions.length * 2);
  const flagTints = new Float32Array(stonePositions.length * 3);
  for (let i = 0; i < stonePositions.length; i++) {
    const sp = stonePositions[i];
    const y = endlessHeight(sp.x, sp.z) - 0.015;
    endlessNormal(sp.x, sp.z, tempNormal);
    tiltQuat.setFromUnitVectors(upVec, tempNormal);
    rotQuat.setFromAxisAngle(upVec, sp.rot);
    tempQuat.copy(tiltQuat).multiply(rotQuat);
    tempPos.set(sp.x, y, sp.z);
    tempScale.set(sp.sx, 1, sp.sz);
    tempMat.compose(tempPos, tempQuat, tempScale);
    flagMesh.setMatrixAt(i, tempMat);
    flagAnchors[i * 2] = sp.x;
    flagAnchors[i * 2 + 1] = sp.z;
    tempColor.setHex(sp.tint);
    flagTints[i * 3] = tempColor.r;
    flagTints[i * 3 + 1] = tempColor.g;
    flagTints[i * 3 + 2] = tempColor.b;
  }
  flagGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(flagAnchors, 2));
  flagGeo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(flagTints, 3));
  flagMesh.instanceMatrix.needsUpdate = true;
  group.add(flagMesh);

  // ---------- 2. Carved Stone Birdbath at Plaza Center ----------
  const birdbath = createBirdbathGroup(stoneMat, !isSoftwareGl);
  birdbath.group.position.set(PLAZA_CENTER.x, endlessHeight(PLAZA_CENTER.x, PLAZA_CENTER.z), PLAZA_CENTER.z);
  group.add(birdbath.group);
  wrappedGroups.push({ group: birdbath.group, baseX: PLAZA_CENTER.x, baseZ: PLAZA_CENTER.z });
  disposables.push(...birdbath.disposables);
  colliders.circles.push({ x: PLAZA_CENTER.x, z: PLAZA_CENTER.z, radius: 0.78 });

  // ---------- 3. Arched Cedar Pergola with Climbing Ivy & Blossoms ----------
  const pergX = getTileLanePoint('ns', -7.2).x;
  const pergZ = -7.2;
  const pergola = createGardenPergolaGroup(woodMat, ivyMat, pergolaBlossomMat, !isSoftwareGl);
  pergola.group.position.set(pergX, endlessHeight(pergX, pergZ), pergZ);
  group.add(pergola.group);
  wrappedGroups.push({ group: pergola.group, baseX: pergX, baseZ: pergZ });
  disposables.push(...pergola.disposables);
  // Collide only with side posts so player walks freely under the flowering arch!
  for (const sx of [-1.85, 1.85]) {
    for (const sz of [-0.75, 0.75]) {
      colliders.circles.push({ x: pergX + sx, z: pergZ + sz, radius: 0.16 });
    }
  }

  // ---------- 4. Vintage Cast-Iron Garden Lanterns (Auto-Glow at Dusk & Night) ----------
  const lanternSpots: [number, number][] = [
    [PLAZA_CENTER.x + 3.8, PLAZA_CENTER.z + 2.6],
    [PLAZA_CENTER.x - 3.8, PLAZA_CENTER.z - 2.6],
    [pergX + 2.15, pergZ + 1.3],
    [pergX - 2.15, pergZ - 1.3],
    [22.0, 2.8],
    [-22.0, -3.5],
  ];
  const lanternLights: THREE.PointLight[] = [];
  for (let i = 0; i < lanternSpots.length; i++) {
    const [lx, lz] = lanternSpots[i];
    const lan = createLanternGroup(ironMat, lanternGlassMat, lanternHaloTex, !isSoftwareGl);
    lan.group.position.set(lx, endlessHeight(lx, lz), lz);
    group.add(lan.group);
    wrappedGroups.push({ group: lan.group, baseX: lx, baseZ: lz });
    lanternHalos.push(lan.haloMat);
    disposables.push(...lan.disposables);
    colliders.circles.push({ x: lx, z: lz, radius: 0.2 });

    // Real warm amber PointLight on the 2 nearest plaza lanterns (cheap, super atmospheric at night!)
    if (!isSoftwareGl && i < 2) {
      const pl = new THREE.PointLight(0xffb45a, 0, 14, 1.6);
      pl.position.set(0, 2.38, 0);
      lan.group.add(pl);
      lanternLights.push(pl);
    }
  }

  // ---------- 5. Crafted Slatted Cedar & Iron Garden Benches ----------
  const benchConfigs = [
    { x: PLAZA_CENTER.x + 3.9, z: PLAZA_CENTER.z - 3.7, yaw: -2.35 },
    { x: PLAZA_CENTER.x - 3.9, z: PLAZA_CENTER.z + 3.7, yaw: 0.85 },
    { x: -18.5, z: -13.5, yaw: 0.55 },
    { x: 21.5, z: -19.0, yaw: -0.9 },
    { x: 19.0, z: 24.0, yaw: -2.2 },
    { x: -24.0, z: 21.5, yaw: 2.35 },
    { x: -34.0, z: -29.0, yaw: 0.45 },
    { x: 32.0, z: 34.0, yaw: -2.6 },
  ];
  for (const cfg of benchConfigs) {
    const bench = createGardenBenchGroup(woodMat, ironMat, !isSoftwareGl);
    bench.position.set(cfg.x, endlessHeight(cfg.x, cfg.z), cfg.z);
    bench.rotation.y = cfg.yaw;
    group.add(bench);
    wrappedGroups.push({ group: bench, baseX: cfg.x, baseZ: cfg.z });
    colliders.boxes.push({
      x: cfg.x,
      z: cfg.z,
      halfW: 0.94,
      halfD: 0.36,
      cosY: Math.cos(cfg.yaw),
      sinY: Math.sin(cfg.yaw),
    });
  }

  // ---------- 6. Natural Mossy Garden Boulders / Fieldstones ----------
  const rockGeo = createOrganicRockGeometry();
  const rockMat = stoneMat.clone();
  patchWrappedPropMaterial(rockMat, uniforms, 0, true, 'fv-wrap-rock-v2');
  const rockDepthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patchWrappedPropMaterial(rockDepthMat, uniforms, 0, false, 'fv-wrap-rock-depth-v2');
  disposables.push(rockGeo, rockMat, rockDepthMat);

  const rockAnchors: { x: number; z: number; sx: number; sy: number; sz: number; yaw: number }[] = [];
  for (let i = 0; i < 36; i++) {
    const rx = (rng() * 2 - 1) * (halfTile - 2);
    const rz = (rng() * 2 - 1) * (halfTile - 2);
    if (pathDistance(rx, rz) < 1.8) continue;
    const sc = 0.4 + rng() * 0.75;
    rockAnchors.push({ x: rx, z: rz, sx: sc * (0.9 + rng() * 0.5), sy: sc * (0.65 + rng() * 0.45), sz: sc * (0.85 + rng() * 0.45), yaw: rng() * Math.PI * 2 });
  }
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockAnchors.length);
  rockMesh.customDepthMaterial = rockDepthMat;
  rockMesh.frustumCulled = false;
  rockMesh.castShadow = !isSoftwareGl;
  rockMesh.receiveShadow = !isSoftwareGl;
  const rockTileArr = new Float32Array(rockAnchors.length * 2);
  const rockTintArr = new Float32Array(rockAnchors.length * 3);
  const rockPalette = [0x8c877c, 0x7b786c, 0x999588, 0x747b68];
  for (let i = 0; i < rockAnchors.length; i++) {
    const rk = rockAnchors[i];
    tempPos.set(rk.x, endlessHeight(rk.x, rk.z) + rk.sy * 0.14, rk.z);
    tempQuat.setFromAxisAngle(upVec, rk.yaw);
    tempScale.set(rk.sx, rk.sy, rk.sz);
    tempMat.compose(tempPos, tempQuat, tempScale);
    rockMesh.setMatrixAt(i, tempMat);
    rockTileArr[i * 2] = rk.x;
    rockTileArr[i * 2 + 1] = rk.z;
    tempColor.setHex(rockPalette[Math.floor(rng() * rockPalette.length)]);
    rockTintArr[i * 3] = tempColor.r;
    rockTintArr[i * 3 + 1] = tempColor.g;
    rockTintArr[i * 3 + 2] = tempColor.b;
    if (rk.sx > 0.75) {
      colliders.circles.push({ x: rk.x, z: rk.z, radius: Math.max(rk.sx, rk.sz) * 0.72 });
    }
  }
  rockGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(rockTileArr, 2));
  rockGeo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(rockTintArr, 3));
  rockMesh.instanceMatrix.needsUpdate = true;
  group.add(rockMesh);

  // ---------- 7. Rich Multi-Lobed Garden Trees (24 trees, 9 organic lobes each) ----------
  const treeSpots: { x: number; z: number; scale: number; blossom: boolean }[] = [];
  const fixedTrees: [number, number, number, boolean][] = [
    [PLAZA_CENTER.x - 10.5, PLAZA_CENTER.z - 8.5, 1.12, true],
    [PLAZA_CENTER.x + 11.2, PLAZA_CENTER.z - 9.0, 1.18, false],
    [PLAZA_CENTER.x - 9.8, PLAZA_CENTER.z + 11.5, 1.05, false],
    [PLAZA_CENTER.x + 10.5, PLAZA_CENTER.z + 10.5, 1.14, true],
  ];
  for (const [tx, tz, sc, bl] of fixedTrees) {
    if (pathDistance(tx, tz) > 2.2) treeSpots.push({ x: tx, z: tz, scale: sc, blossom: bl });
  }
  for (let i = 0; i < 60 && treeSpots.length < 24; i++) {
    const tx = (rng() * 2 - 1) * (halfTile - 4);
    const tz = (rng() * 2 - 1) * (halfTile - 4);
    if (pathDistance(tx, tz) < 3.0) continue;
    let tooClose = false;
    for (const t of treeSpots) {
      if (Math.hypot(tx - t.x, tz - t.z) < 9.5) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      treeSpots.push({ x: tx, z: tz, scale: 0.96 + rng() * 0.42, blossom: rng() < 0.32 });
    }
  }

  const trunkDepthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patchWrappedPropMaterial(trunkDepthMat, uniforms, 0, false, 'fv-wrap-trunk-depth-v2');
  const trunkGeo = createTreeTrunkGeometry();
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, barkMat, treeSpots.length);
  trunkMesh.customDepthMaterial = trunkDepthMat;
  trunkMesh.frustumCulled = false;
  trunkMesh.castShadow = !isSoftwareGl;
  trunkMesh.receiveShadow = !isSoftwareGl;
  disposables.push(trunkGeo, trunkDepthMat);

  const canopyCardGeo = createCrossedCardGeometry(1.85);
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  patchWrappedPropMaterial(canopyMat, uniforms, 0.085, true, 'fv-wrap-canopy-v3');
  const canopyDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
  patchWrappedPropMaterial(canopyDepthMat, uniforms, 0.085, false, 'fv-wrap-canopy-depth-v3');
  disposables.push(canopyCardGeo, canopyMat, canopyDepthMat);

  // Neutral-texture multiplier tints calibrated for natural oak, beech, olive & cherry blossom crowns
  const greenInnerPalette = [0x3d552f, 0x455f35, 0x364d2a];
  const greenOuterPalette = [0x587641, 0x67854b, 0x718d52, 0x4f6d3a];
  const blossomInnerPalette = [0xd1a1b0, 0xc792a4, 0xd8b2bc];
  const blossomOuterPalette = [0xf2d1db, 0xf7ecee, 0xe8b9c8, 0xf4e3e8];

  const clustersPerTree = 24;
  const totalCanopyClusters = treeSpots.length * clustersPerTree;
  const trunkAnchors = new Float32Array(treeSpots.length * 2);
  const canopyAnchors = new Float32Array(totalCanopyClusters * 2);
  const canopyTints = new Float32Array(totalCanopyClusters * 3);
  const canopyPhases = new Float32Array(totalCanopyClusters);
  const canopyMesh = new THREE.InstancedMesh(canopyCardGeo, canopyMat, totalCanopyClusters);
  canopyMesh.customDepthMaterial = canopyDepthMat;
  canopyMesh.frustumCulled = false;
  canopyMesh.castShadow = !isSoftwareGl && !isMobile;
  canopyMesh.receiveShadow = !isSoftwareGl && !isMobile;

  // Bough anchors mirror createTreeTrunkGeometry so leafy sprays genuinely spring from branches
  const boughCenters: [number, number, number, number][] = [
    [0.0, 5.45, 0.0, 1.55],
    [1.42, 4.95, 0.44, 1.38],
    [-1.45, 4.82, 0.58, 1.4],
    [0.24, 4.9, -1.42, 1.38],
    [0.32, 5.95, 0.85, 1.25],
    [-0.65, 5.75, -0.7, 1.22],
  ];

  const tempEuler = new THREE.Euler();
  let ci = 0;
  for (let i = 0; i < treeSpots.length; i++) {
    const t = treeSpots[i];
    const y = endlessHeight(t.x, t.z);
    const yaw = rng() * Math.PI * 2;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    tempPos.set(t.x, y, t.z);
    tempQuat.setFromAxisAngle(upVec, yaw);
    tempScale.setScalar(t.scale);
    tempMat.compose(tempPos, tempQuat, tempScale);
    trunkMesh.setMatrixAt(i, tempMat);
    trunkAnchors[i * 2] = t.x;
    trunkAnchors[i * 2 + 1] = t.z;

    colliders.circles.push({ x: t.x, z: t.z, radius: 0.44 * t.scale });

    const innerPal = t.blossom ? blossomInnerPalette : greenInnerPalette;
    const outerPal = t.blossom ? blossomOuterPalette : greenOuterPalette;
    for (let l = 0; l < clustersPerTree; l++) {
      const bough = boughCenters[l % boughCenters.length];
      const ang = rng() * Math.PI * 2;
      const radial = Math.pow(rng(), 0.72) * bough[3];
      const isOuter = l >= 8 && (radial > bough[3] * 0.48 || bough[1] > 5.4);
      const ox = bough[0] + Math.cos(ang) * radial;
      const oz = bough[2] + Math.sin(ang) * radial;
      const oy = bough[1] + (rng() - 0.42) * 1.15;

      const rx = (ox * cosY - oz * sinY) * t.scale;
      const rz = (ox * sinY + oz * cosY) * t.scale;
      tempPos.set(t.x + rx, y + oy * t.scale, t.z + rz);
      tempEuler.set((rng() - 0.5) * 0.75, rng() * Math.PI * 2, (rng() - 0.5) * 0.75);
      tempQuat.setFromEuler(tempEuler);
      const cs = t.scale * (isOuter ? 0.76 + rng() * 0.44 : 0.88 + rng() * 0.38);
      tempScale.set(cs * (0.9 + rng() * 0.28), cs * (0.82 + rng() * 0.26), cs * (0.9 + rng() * 0.28));
      tempMat.compose(tempPos, tempQuat, tempScale);
      canopyMesh.setMatrixAt(ci, tempMat);

      canopyAnchors[ci * 2] = t.x;
      canopyAnchors[ci * 2 + 1] = t.z;
      const pal = isOuter ? outerPal : innerPal;
      tempColor.setHex(pal[Math.floor(rng() * pal.length)]);
      canopyTints[ci * 3] = tempColor.r;
      canopyTints[ci * 3 + 1] = tempColor.g;
      canopyTints[ci * 3 + 2] = tempColor.b;
      canopyPhases[ci] = i * 1.7 + l * 0.55;
      ci++;
    }
  }
  trunkGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(trunkAnchors, 2));
  canopyCardGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(canopyAnchors, 2));
  canopyCardGeo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(canopyTints, 3));
  canopyCardGeo.setAttribute('aWindPhase', new THREE.InstancedBufferAttribute(canopyPhases, 1));
  trunkMesh.instanceMatrix.needsUpdate = true;
  canopyMesh.instanceMatrix.needsUpdate = true;
  group.add(trunkMesh);
  group.add(canopyMesh);

  // ---------- 8. Layered Leafy Bushes & Cottage-Garden Flowering Shrubs ----------
  const shrubGeo = createCrossedCardGeometry(1.05);
  const shrubMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.11,
  });
  patchWrappedPropMaterial(shrubMat, uniforms, 0.04, true, 'fv-wrap-shrub-v3');
  const shrubDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
  patchWrappedPropMaterial(shrubDepthMat, uniforms, 0.04, false, 'fv-wrap-shrub-depth-v3');

  const blossomTuftGeo = createCrossedCardGeometry(0.56);
  const blossomTuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: blossomTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  patchWrappedPropMaterial(blossomTuftMat, uniforms, 0.048, true, 'fv-wrap-blossom-v3');
  disposables.push(shrubGeo, shrubMat, shrubDepthMat, blossomTuftGeo, blossomTuftMat);

  const shrubGreens = [0x455e36, 0x526d40, 0x5f7948, 0x3a522e, 0x4d653b];
  const shrubFlowers = [0xd9849e, 0x809ec7, 0xa88bc2, 0xebe3da, 0xd99470, 0xe3cb78];

  const shrubAnchors: { x: number; z: number; size: number; flowering: boolean }[] = [];
  for (let i = 0; i < 60; i++) {
    const x = (rng() * 2 - 1) * (halfTile - 2.0);
    const z = (rng() * 2 - 1) * (halfTile - 2.0);
    if (pathDistance(x, z) < 2.2) continue;
    let tooClose = false;
    for (const b of colliders.boxes) {
      if (Math.hypot(x - b.x, z - b.z) < 2.8) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    shrubAnchors.push({ x, z, size: 0.72 + rng() * 0.52, flowering: rng() < 0.68 });
  }

  const shrubMatrices: THREE.Matrix4[] = [];
  const shrubTileList: number[] = [];
  const shrubColorList: number[] = [];
  const shrubPhaseList: number[] = [];
  const tuftMatrices: THREE.Matrix4[] = [];
  const tuftTileList: number[] = [];
  const tuftColorList: number[] = [];
  const tuftPhaseList: number[] = [];

  for (let i = 0; i < shrubAnchors.length; i++) {
    const s = shrubAnchors[i];
    const baseY = endlessHeight(s.x, s.z);
    if (s.size > 0.95) {
      colliders.circles.push({ x: s.x, z: s.z, radius: 0.66 * s.size });
    }
    for (let c = 0; c < 6; c++) {
      const ca = (c / 6) * Math.PI * 2 + (rng() - 0.5) * 0.7;
      const cr = c === 0 ? 0 : (0.28 + rng() * 0.42) * s.size;
      const lx = s.x + Math.cos(ca) * cr;
      const lz = s.z + Math.sin(ca) * cr;
      const m = new THREE.Matrix4();
      tempPos.set(lx, endlessHeight(lx, lz) + (c === 0 ? 0.46 : 0.34 + rng() * 0.24) * s.size, lz);
      tempEuler.set((rng() - 0.5) * 0.55, rng() * Math.PI * 2, (rng() - 0.5) * 0.55);
      tempQuat.setFromEuler(tempEuler);
      const sc = s.size * (c === 0 ? 0.98 + rng() * 0.2 : 0.72 + rng() * 0.34);
      tempScale.set(sc * (0.9 + rng() * 0.25), sc * (0.76 + rng() * 0.22), sc * (0.9 + rng() * 0.25));
      m.compose(tempPos, tempQuat, tempScale);
      shrubMatrices.push(m);
      shrubTileList.push(s.x, s.z);
      shrubColorList.push(shrubGreens[Math.floor(rng() * shrubGreens.length)]);
      shrubPhaseList.push(i * 0.8 + c * 0.7);
    }

    if (s.flowering) {
      const flowerColor = shrubFlowers[Math.floor(rng() * shrubFlowers.length)];
      for (let f = 0; f < 5; f++) {
        const fa = rng() * Math.PI * 2;
        const fr = (0.22 + rng() * 0.52) * s.size;
        const fx = s.x + Math.cos(fa) * fr;
        const fz = s.z + Math.sin(fa) * fr;
        const m = new THREE.Matrix4();
        tempPos.set(fx, baseY + (0.48 + rng() * 0.4) * s.size, fz);
        tempEuler.set((rng() - 0.5) * 0.65, rng() * Math.PI * 2, (rng() - 0.5) * 0.65);
        tempQuat.setFromEuler(tempEuler);
        tempScale.setScalar((0.68 + rng() * 0.42) * s.size);
        m.compose(tempPos, tempQuat, tempScale);
        tuftMatrices.push(m);
        tuftTileList.push(s.x, s.z);
        tuftColorList.push(flowerColor);
        tuftPhaseList.push(i * 0.8 + f * 0.45);
      }
    }
  }

  const shrubMesh = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubMatrices.length);
  shrubMesh.customDepthMaterial = shrubDepthMat;
  shrubMesh.frustumCulled = false;
  shrubMesh.castShadow = !isSoftwareGl && !isMobile;
  shrubMesh.receiveShadow = !isSoftwareGl && !isMobile;
  const sTints = new Float32Array(shrubMatrices.length * 3);
  for (let i = 0; i < shrubMatrices.length; i++) {
    shrubMesh.setMatrixAt(i, shrubMatrices[i]);
    tempColor.setHex(shrubColorList[i]);
    sTints[i * 3] = tempColor.r;
    sTints[i * 3 + 1] = tempColor.g;
    sTints[i * 3 + 2] = tempColor.b;
  }
  shrubGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(new Float32Array(shrubTileList), 2));
  shrubGeo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(sTints, 3));
  shrubGeo.setAttribute('aWindPhase', new THREE.InstancedBufferAttribute(new Float32Array(shrubPhaseList), 1));
  shrubMesh.instanceMatrix.needsUpdate = true;
  group.add(shrubMesh);

  if (tuftMatrices.length > 0) {
    const tuftMesh = new THREE.InstancedMesh(blossomTuftGeo, blossomTuftMat, tuftMatrices.length);
    tuftMesh.frustumCulled = false;
    tuftMesh.receiveShadow = !isSoftwareGl;
    const tTints = new Float32Array(tuftMatrices.length * 3);
    for (let i = 0; i < tuftMatrices.length; i++) {
      tuftMesh.setMatrixAt(i, tuftMatrices[i]);
      tempColor.setHex(tuftColorList[i]);
      tTints[i * 3] = tempColor.r;
      tTints[i * 3 + 1] = tempColor.g;
      tTints[i * 3 + 2] = tempColor.b;
    }
    blossomTuftGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(new Float32Array(tuftTileList), 2));
    blossomTuftGeo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(tTints, 3));
    blossomTuftGeo.setAttribute('aWindPhase', new THREE.InstancedBufferAttribute(new Float32Array(tuftPhaseList), 1));
    tuftMesh.instanceMatrix.needsUpdate = true;
    group.add(tuftMesh);
  }

  // ---------- 9. Dedicated Flowering Rose Bushes (32 bushes with real 3D spiral roses!) ----------
  // Placed right around the arrival plaza, benches & meandering walkways so roses greet you immediately
  const roseBushSpots: { x: number; z: number; size: number; color: number }[] = [
    { x: PLAZA_CENTER.x - 2.65, z: PLAZA_CENTER.z + 2.35, size: 1.05, color: 0xa6182c }, // deep velvet crimson
    { x: PLAZA_CENTER.x + 2.75, z: PLAZA_CENTER.z + 2.25, size: 1.02, color: 0xd96e8c }, // English blush pink
    { x: PLAZA_CENTER.x - 3.35, z: PLAZA_CENTER.z - 1.35, size: 1.12, color: 0xc22139 }, // classic garden red
    { x: PLAZA_CENTER.x + 3.4, z: PLAZA_CENTER.z - 1.2, size: 1.06, color: 0xf2e8e0 }, // cream ivory rose
    { x: PLAZA_CENTER.x - 1.9, z: PLAZA_CENTER.z - 4.5, size: 0.98, color: 0xd9735a }, // warm coral peach
    { x: PLAZA_CENTER.x + 2.0, z: PLAZA_CENTER.z - 4.45, size: 1.04, color: 0xb31b32 }, // ruby red
  ];

  const rosePalette = [
    0xa6182c, // velvet crimson
    0xc42038, // classic red rose
    0xd45b7e, // rose pink
    0xe69eb2, // soft blush
    0xdf7b54, // English peach
    0xf2e7dc, // garden ivory
    0xdfc154, // golden tea rose
  ];

  // Add 26 more rose bushes lining meandering paths and open vistas
  for (let i = 0; i < 80 && roseBushSpots.length < 32; i++) {
    const alongAxis = i % 2 === 0 ? 'ew' : 'ns';
    const s = (rng() * 2 - 1) * (halfTile - 4);
    const lp = getTileLanePoint(alongAxis, s);
    const side = rng() < 0.5 ? -1 : 1;
    const distOff = 2.15 + rng() * 2.2;
    const rx = wrapCoord(alongAxis === 'ns' ? lp.x + side * distOff : lp.x, 0, WORLD_TILE);
    const rz = wrapCoord(alongAxis === 'ew' ? lp.z + side * distOff : lp.z, 0, WORLD_TILE);
    if (pathDistance(rx, rz) < 1.35) continue;
    let tooClose = false;
    for (const r of roseBushSpots) {
      if (Math.hypot(rx - r.x, rz - r.z) < 4.5) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    for (const b of colliders.boxes) {
      if (Math.hypot(rx - b.x, rz - b.z) < 2.2) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      roseBushSpots.push({
        x: rx,
        z: rz,
        size: 0.88 + rng() * 0.34,
        color: rosePalette[Math.floor(rng() * rosePalette.length)],
      });
    }
  }

  const roseLeafGeo = createCrossedCardGeometry(0.95);
  const roseLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  patchWrappedPropMaterial(roseLeafMat, uniforms, 0.042, true, 'fv-wrap-roseleaf-v1');
  const roseLeafDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
  patchWrappedPropMaterial(roseLeafDepthMat, uniforms, 0.042, false, 'fv-wrap-roseleaf-depth-v1');

  const roseBloomGeo = createRoseHeadGeometry();
  const roseBloomMat = isMobile
    ? new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.58,
        metalness: 0.0,
        envMapIntensity: 0.14,
        side: THREE.DoubleSide,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.56,
        metalness: 0.0,
        sheen: 0.44,
        sheenRoughness: 0.65,
        sheenColor: new THREE.Color(0xfff0f2),
        envMapIntensity: 0.16,
        side: THREE.DoubleSide,
      });
  patchWrappedRoseBloomMaterial(roseBloomMat, uniforms, 0.045, 'fv-wrap-rosebloom-v1');
  disposables.push(roseLeafGeo, roseLeafMat, roseLeafDepthMat, roseBloomGeo, roseBloomMat);

  const roseGreens = [0x2e4d26, 0x385c2d, 0x436935, 0x26421f];
  const rLeafMatrices: THREE.Matrix4[] = [];
  const rLeafTile: number[] = [];
  const rLeafTint: number[] = [];
  const rLeafPhase: number[] = [];

  const rBloomMatrices: THREE.Matrix4[] = [];
  const rBloomTile: number[] = [];
  const rBloomTint: number[] = [];
  const rBloomPhase: number[] = [];

  for (let i = 0; i < roseBushSpots.length; i++) {
    const rb = roseBushSpots[i];
    const baseY = endlessHeight(rb.x, rb.z);
    colliders.circles.push({ x: rb.x, z: rb.z, radius: 0.62 * rb.size });

    for (let c = 0; c < 5; c++) {
      const ca = (c / 5) * Math.PI * 2 + (rng() - 0.5) * 0.6;
      const cr = c === 0 ? 0 : (0.24 + rng() * 0.3) * rb.size;
      const lx = rb.x + Math.cos(ca) * cr;
      const lz = rb.z + Math.sin(ca) * cr;
      const m = new THREE.Matrix4();
      tempPos.set(lx, baseY + (c === 0 ? 0.54 : 0.4 + rng() * 0.24) * rb.size, lz);
      tempEuler.set((rng() - 0.5) * 0.45, rng() * Math.PI * 2, (rng() - 0.5) * 0.45);
      tempQuat.setFromEuler(tempEuler);
      const sc = rb.size * (c === 0 ? 0.94 : 0.72 + rng() * 0.24);
      tempScale.set(sc, sc * (0.85 + rng() * 0.2), sc);
      m.compose(tempPos, tempQuat, tempScale);
      rLeafMatrices.push(m);
      rLeafTile.push(rb.x, rb.z);
      rLeafTint.push(roseGreens[Math.floor(rng() * roseGreens.length)]);
      rLeafPhase.push(i * 1.1 + c * 0.6);
    }

    // 9 full 3D spiral roses nestled across the outer crown facing outward/upward
    for (let r = 0; r < 9; r++) {
      const ra = (r / 9) * Math.PI * 2 + (rng() - 0.5) * 0.42;
      const tier = r < 3 ? 0.14 : r < 6 ? 0.42 : 0.66;
      const rr = tier * rb.size * (0.9 + rng() * 0.22);
      const ry = (r < 3 ? 0.96 : r < 6 ? 0.74 : 0.52) * rb.size + (rng() - 0.5) * 0.14;
      const fx = rb.x + Math.cos(ra) * rr;
      const fz = rb.z + Math.sin(ra) * rr;
      const m = new THREE.Matrix4();
      tempPos.set(fx, baseY + ry, fz);
      // Tilt outer roses gracefully outward toward the viewer
      const tiltOut = tier * 1.15;
      tempEuler.set(
        Math.sin(ra) * tiltOut + (rng() - 0.5) * 0.2,
        rng() * Math.PI * 2,
        -Math.cos(ra) * tiltOut + (rng() - 0.5) * 0.2,
      );
      tempQuat.setFromEuler(tempEuler);
      const bScale = (0.72 + rng() * 0.36) * rb.size;
      tempScale.setScalar(bScale);
      m.compose(tempPos, tempQuat, tempScale);
      rBloomMatrices.push(m);
      rBloomTile.push(rb.x, rb.z);
      rBloomTint.push(rb.color);
      rBloomPhase.push(i * 1.1 + r * 0.45);
    }
  }

  const rLeafMesh = new THREE.InstancedMesh(roseLeafGeo, roseLeafMat, rLeafMatrices.length);
  rLeafMesh.customDepthMaterial = roseLeafDepthMat;
  rLeafMesh.frustumCulled = false;
  rLeafMesh.castShadow = !isSoftwareGl && !isMobile;
  rLeafMesh.receiveShadow = !isSoftwareGl && !isMobile;
  const rLeafTints = new Float32Array(rLeafMatrices.length * 3);
  for (let i = 0; i < rLeafMatrices.length; i++) {
    rLeafMesh.setMatrixAt(i, rLeafMatrices[i]);
    tempColor.setHex(rLeafTint[i]);
    rLeafTints[i * 3] = tempColor.r;
    rLeafTints[i * 3 + 1] = tempColor.g;
    rLeafTints[i * 3 + 2] = tempColor.b;
  }
  roseLeafGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(new Float32Array(rLeafTile), 2));
  roseLeafGeo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(rLeafTints, 3));
  roseLeafGeo.setAttribute('aWindPhase', new THREE.InstancedBufferAttribute(new Float32Array(rLeafPhase), 1));
  rLeafMesh.instanceMatrix.needsUpdate = true;
  group.add(rLeafMesh);

  const rBloomMesh = new THREE.InstancedMesh(roseBloomGeo, roseBloomMat, rBloomMatrices.length);
  rBloomMesh.frustumCulled = false;
  rBloomMesh.castShadow = !isSoftwareGl && !isMobile;
  rBloomMesh.receiveShadow = !isSoftwareGl && !isMobile;
  const rBloomTints = new Float32Array(rBloomMatrices.length * 3);
  for (let i = 0; i < rBloomMatrices.length; i++) {
    rBloomMesh.setMatrixAt(i, rBloomMatrices[i]);
    tempColor.setHex(rBloomTint[i]);
    const lum = 0.9 + rng() * 0.2;
    rBloomTints[i * 3] = Math.min(1, tempColor.r * lum);
    rBloomTints[i * 3 + 1] = Math.min(1, tempColor.g * lum);
    rBloomTints[i * 3 + 2] = Math.min(1, tempColor.b * lum);
  }
  roseBloomGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(new Float32Array(rBloomTile), 2));
  roseBloomGeo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(rBloomTints, 3));
  roseBloomGeo.setAttribute('aWindPhase', new THREE.InstancedBufferAttribute(new Float32Array(rBloomPhase), 1));
  rBloomMesh.instanceMatrix.needsUpdate = true;
  group.add(rBloomMesh);

  return {
    group,
    colliders,
    updateWrap: (playerX: number, playerZ: number, nightFactor: number, elapsed: number) => {
      for (let i = 0; i < wrappedGroups.length; i++) {
        const wg = wrappedGroups[i];
        const wx = wrapCoord(wg.baseX, playerX, WORLD_TILE);
        const wz = wrapCoord(wg.baseZ, playerZ, WORLD_TILE);
        wg.group.position.set(wx, endlessHeight(wx, wz), wz);
      }

      // Gentle expanding ripple inside the carved stone birdbath
      const rp = (elapsed * 0.48) % 1;
      birdbath.ripple.scale.setScalar(0.55 + rp * 3.4);
      (birdbath.ripple.material as THREE.MeshBasicMaterial).opacity = (1 - rp) * 0.36;

      // Vintage garden lanterns fade on smoothly at dusk & night
      const glow = THREE.MathUtils.smoothstep(nightFactor, 0.22, 0.78);
      const flicker = 0.94 + Math.sin(elapsed * 5.2) * 0.03 + Math.sin(elapsed * 11.7) * 0.02;
      lanternGlassMat.emissiveIntensity = glow * 1.9 * flicker;
      for (let i = 0; i < lanternHalos.length; i++) {
        lanternHalos[i].opacity = glow * 0.65 * flicker;
      }
      for (let i = 0; i < lanternLights.length; i++) {
        lanternLights[i].intensity = glow * 2.8 * flicker;
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
