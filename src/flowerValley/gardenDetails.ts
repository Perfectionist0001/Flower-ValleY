/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  PLAZA_CENTER,
  WORLD_TILE,
  createStoneTexture,
  createWoodTexture,
  endlessHeight,
  endlessNormal,
  getTileLanePoint,
  pathDistance,
  wrapCoord,
} from './terrain';
import {
  createLeafClusterTexture,
  createSurfaceBumpTexture,
} from './naturalTextures';
import { createNaturalPetalGeometry, createRoseHeadGeometry } from './botanical';
import { GardenColliders } from './physics';
import { GpuMeadowUniforms } from './gpuShaders';

export interface GardenDetailsBundle {
  group: THREE.Group;
  update: (
    playerX: number,
    playerZ: number,
    nightFactor: number,
    elapsed: number,
  ) => void;
  dispose: () => void;
}

function makeRng(seed = 8087): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createTerracottaTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(331);
  if (ctx) {
    ctx.fillStyle = '#a85b3b';
    ctx.fillRect(0, 0, size, size);
    // Warm weathered kiln clay bands & subtle white mineral efflorescence
    for (let i = 0; i < 420; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 3 + rng() * 14;
      const pick = rng();
      ctx.fillStyle =
        pick < 0.4
          ? 'rgba(130, 62, 36, 0.28)'
          : pick < 0.78
            ? 'rgba(196, 118, 78, 0.22)'
            : pick < 0.92
              ? 'rgba(220, 206, 188, 0.14)' // aged mineral lime patina
              : 'rgba(66, 86, 46, 0.14)'; // tiny moss speck
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 1200; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(72,32,18,0.18)' : 'rgba(232,164,124,0.16)';
      ctx.fillRect(rng() * size, rng() * size, 1.5, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCrossedMiniCard(size: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 2; k++) {
    const p = new THREE.PlaneGeometry(size, size, 1, 1);
    p.rotateY(k * Math.PI * 0.5 + 0.3);
    p.rotateX((k === 0 ? 1 : -1) * 0.16);
    parts.push(p);
  }
  let count = 0;
  const nonIdx = parts.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    count += ni.getAttribute('position').count;
    g.dispose();
    return ni;
  });
  const pos = new Float32Array(count * 3);
  const norm = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let off = 0;
  for (const g of nonIdx) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      const i3 = (off + i) * 3;
      const i2 = (off + i) * 2;
      pos[i3] = p.getX(i);
      pos[i3 + 1] = p.getY(i);
      pos[i3 + 2] = p.getZ(i);
      norm[i3] = n.getX(i);
      norm[i3 + 1] = n.getY(i);
      norm[i3 + 2] = n.getZ(i);
      uv[i2] = u.getX(i);
      uv[i2 + 1] = u.getY(i);
    }
    off += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

// Shared static wrapped instanced shader (no sway needed for pebbles, cobbles, fallen petals)
function patchStaticWrappedMaterial(
  mat: THREE.Material,
  uniforms: GpuMeadowUniforms,
  cacheKey: string,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uNightFactor = uniforms.uNightFactor;

    shader.vertexShader =
      /* glsl */ `
      uniform vec3 uPlayerPos;
      attribute vec2 aTileAnchor;
      attribute vec3 aInstanceTint;
      varying vec3 vGdTint;
      varying vec3 vGdWorldPos;

      vec2 gdWrapDelta(vec2 anchor, vec2 center, float span) {
        vec2 minP = center - vec2(span * 0.5);
        vec2 wrapped = mod(anchor - minP, vec2(span)) + minP;
        return wrapped - anchor;
      }
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vGdTint = aInstanceTint;
      `,
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      /* glsl */ `
      vec4 mvPosition = vec4( transformed, 1.0 );
      vec2 gdShift = vec2(0.0);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
        gdShift = gdWrapDelta(aTileAnchor, uPlayerPos.xz, ${WORLD_TILE.toFixed(1)});
        mvPosition.xz += gdShift;
      #endif
      vGdWorldPos = (modelMatrix * mvPosition).xyz;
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
          worldPosition.xz += gdShift;
        #endif
        `,
      );
    }

    if (shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader =
        /* glsl */ `
        uniform float uTime;
        uniform vec2 uWindDir;
        uniform float uNightFactor;
        varying vec3 vGdTint;
        varying vec3 vGdWorldPos;

        float gdCloudSun(vec2 worldXZ) {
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
        diffuseColor.rgb *= vGdTint * gdCloudSun(vGdWorldPos.xz);
        `,
      );
    }
  };
}

function makeRosePartMaterial(hex: number): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.0,
    sheen: 0.44,
    sheenRoughness: 0.66,
    sheenColor: new THREE.Color(0xfff0f2),
    envMapIntensity: 0.16,
    side: THREE.DoubleSide,
  });
  const tint = new THREE.Color(hex);
  mat.customProgramCacheKey = () => `fv-detail-rose-${hex}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDTint = { value: tint };
    shader.vertexShader =
      /* glsl */ `
      attribute vec3 aPartColor;
      attribute float aColorMix;
      varying vec3 vDRBase;
      varying float vDRMix;
      ` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vDRBase = aPartColor;
      vDRMix = aColorMix;
      `,
    );
    shader.fragmentShader =
      /* glsl */ `
      uniform vec3 uDTint;
      varying vec3 vDRBase;
      varying float vDRMix;
      ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      diffuseColor.rgb = mix(vDRBase, vDRBase * uDTint, vDRMix);
      `,
    );
  };
  return mat;
}

// Handcrafted ribbed terracotta garden urn brimming with foliage & blooming 3D roses
function createRoseUrnGroup(
  clayMat: THREE.MeshStandardMaterial,
  soilMat: THREE.MeshStandardMaterial,
  leafMat: THREE.MeshStandardMaterial,
  roseGeo: THREE.BufferGeometry,
  roseMats: THREE.MeshPhysicalMaterial[],
  leafCardGeo: THREE.BufferGeometry,
  rng: () => number,
  castShadow: boolean,
): { group: THREE.Group; disposables: { dispose: () => void }[] } {
  const group = new THREE.Group();
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.26, 0.06),
    new THREE.Vector2(0.18, 0.14),
    new THREE.Vector2(0.22, 0.28),
    new THREE.Vector2(0.36, 0.48),
    new THREE.Vector2(0.42, 0.68),
    new THREE.Vector2(0.46, 0.72),
    new THREE.Vector2(0.46, 0.78),
    new THREE.Vector2(0.38, 0.78),
    new THREE.Vector2(0.34, 0.66),
  ];
  const potGeo = new THREE.LatheGeometry(profile, 18);
  const pot = new THREE.Mesh(potGeo, clayMat);
  pot.castShadow = castShadow;
  pot.receiveShadow = true;
  group.add(pot);

  const soilGeo = new THREE.CircleGeometry(0.35, 14);
  const soil = new THREE.Mesh(soilGeo, soilMat);
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.7;
  group.add(soil);

  // Leafy cascading sprigs
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng() * 0.4;
    const sprig = new THREE.Mesh(leafCardGeo, leafMat);
    const rad = i === 0 ? 0.04 : 0.17 + rng() * 0.11;
    sprig.position.set(Math.cos(a) * rad, 0.78 + rng() * 0.16, Math.sin(a) * rad);
    sprig.rotation.set((rng() - 0.5) * 0.5, a, (rng() - 0.5) * 0.4);
    sprig.scale.setScalar(0.85 + rng() * 0.3);
    sprig.castShadow = castShadow;
    group.add(sprig);
  }

  // 7 sculptural 3D roses crowning each urn
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rng() * 0.25;
    const r = i === 0 ? 0.02 : 0.18 + rng() * 0.1;
    const rose = new THREE.Mesh(roseGeo, roseMats[i % roseMats.length]);
    rose.position.set(Math.cos(a) * r, (i === 0 ? 1.02 : 0.88 + rng() * 0.1), Math.sin(a) * r);
    const tilt = i === 0 ? 0.05 : 0.48;
    rose.rotation.set(Math.sin(a) * tilt, rng() * Math.PI * 2, -Math.cos(a) * tilt);
    rose.scale.setScalar(0.68 + rng() * 0.2);
    group.add(rose);
  }

  return { group, disposables: [potGeo, soilGeo] };
}

// Handcrafted rustic cedar garden wheelbarrow overflowing with fresh soil & cut roses
function createGardenWheelbarrowGroup(
  woodMat: THREE.MeshStandardMaterial,
  ironMat: THREE.MeshStandardMaterial,
  soilMat: THREE.MeshStandardMaterial,
  leafMat: THREE.MeshStandardMaterial,
  roseGeo: THREE.BufferGeometry,
  roseMats: THREE.MeshPhysicalMaterial[],
  leafCardGeo: THREE.BufferGeometry,
  rng: () => number,
  castShadow: boolean,
): { group: THREE.Group; disposables: { dispose: () => void }[] } {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  // Two long wooden handles extending from wheel axle past the rear legs
  const handleGeo = new THREE.BoxGeometry(0.058, 0.055, 1.92);
  disposables.push(handleGeo);
  for (const sx of [-0.28, 0.28]) {
    const h = new THREE.Mesh(handleGeo, woodMat);
    h.position.set(sx, 0.36, 0.14);
    h.rotation.y = sx > 0 ? 0.08 : -0.08;
    h.rotation.x = -0.14;
    h.castShadow = castShadow;
    group.add(h);
  }

  // Timber tray body (angled base + 4 side walls)
  const floorGeo = new THREE.BoxGeometry(0.64, 0.045, 0.92);
  const sideGeo = new THREE.BoxGeometry(0.042, 0.3, 0.95);
  const frontGeo = new THREE.BoxGeometry(0.68, 0.32, 0.042);
  const backGeo = new THREE.BoxGeometry(0.68, 0.26, 0.042);
  disposables.push(floorGeo, sideGeo, frontGeo, backGeo);

  const tray = new THREE.Group();
  tray.position.set(0, 0.44, -0.06);
  tray.rotation.x = -0.08;

  const floor = new THREE.Mesh(floorGeo, woodMat);
  floor.castShadow = castShadow;
  floor.receiveShadow = true;
  tray.add(floor);

  for (const sx of [-0.32, 0.32]) {
    const side = new THREE.Mesh(sideGeo, woodMat);
    side.position.set(sx, 0.15, 0);
    side.rotation.z = sx > 0 ? -0.22 : 0.22;
    side.castShadow = castShadow;
    tray.add(side);
  }
  const front = new THREE.Mesh(frontGeo, woodMat);
  front.position.set(0, 0.16, -0.45);
  front.rotation.x = -0.28;
  front.castShadow = castShadow;
  tray.add(front);

  const back = new THREE.Mesh(backGeo, woodMat);
  back.position.set(0, 0.13, 0.44);
  back.rotation.x = 0.24;
  back.castShadow = castShadow;
  tray.add(back);

  // Dark rich garden soil mound inside the wheelbarrow
  const soilGeo = new THREE.SphereGeometry(0.4, 12, 8);
  soilGeo.scale(0.86, 0.42, 1.06);
  disposables.push(soilGeo);
  const mound = new THREE.Mesh(soilGeo, soilMat);
  mound.position.set(0, 0.22, -0.02);
  tray.add(mound);

  // Lush foliage + freshly harvested crimson, pink, ivory & golden roses heaped inside
  for (let i = 0; i < 8; i++) {
    const sprig = new THREE.Mesh(leafCardGeo, leafMat);
    sprig.position.set((rng() - 0.5) * 0.48, 0.32 + rng() * 0.12, (rng() - 0.5) * 0.62);
    sprig.rotation.set((rng() - 0.5) * 0.6, rng() * Math.PI * 2, (rng() - 0.5) * 0.6);
    sprig.scale.setScalar(0.95 + rng() * 0.25);
    tray.add(sprig);
  }
  for (let i = 0; i < 12; i++) {
    const rose = new THREE.Mesh(roseGeo, roseMats[i % roseMats.length]);
    rose.position.set((rng() - 0.5) * 0.48, 0.38 + rng() * 0.14, (rng() - 0.5) * 0.62);
    rose.rotation.set((rng() - 0.5) * 0.9, rng() * Math.PI * 2, (rng() - 0.5) * 0.9);
    rose.scale.setScalar(0.68 + rng() * 0.28);
    tray.add(rose);
  }

  group.add(tray);

  // Spoked front wheel with iron rim & hub
  const rimGeo = new THREE.TorusGeometry(0.24, 0.032, 8, 18);
  const hubGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.09, 8);
  const spokeGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.46, 5);
  disposables.push(rimGeo, hubGeo, spokeGeo);
  const wheel = new THREE.Group();
  wheel.position.set(0, 0.27, -0.78);
  wheel.rotation.y = Math.PI / 2;
  const rim = new THREE.Mesh(rimGeo, ironMat);
  rim.castShadow = castShadow;
  wheel.add(rim);
  const hub = new THREE.Mesh(hubGeo, ironMat);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Mesh(spokeGeo, woodMat);
    sp.rotation.z = (i / 4) * Math.PI;
    wheel.add(sp);
  }
  group.add(wheel);

  // Rear iron/wood support legs resting flush on ground (y = 0)
  const legGeo = new THREE.BoxGeometry(0.048, 0.42, 0.048);
  disposables.push(legGeo);
  for (const sx of [-0.24, 0.24]) {
    const leg = new THREE.Mesh(legGeo, ironMat);
    leg.position.set(sx, 0.21, 0.46);
    leg.castShadow = castShadow;
    group.add(leg);
  }

  return { group, disposables };
}

// Rustic weathered cedar split-rail fence section (open garden borders, never boxing player in!)
function createSplitRailSection(
  woodMat: THREE.MeshStandardMaterial,
  castShadow: boolean,
): { group: THREE.Group; disposables: { dispose: () => void }[] } {
  const group = new THREE.Group();
  const postGeo = new THREE.CylinderGeometry(0.068, 0.082, 0.96, 7);
  const railGeo = new THREE.CylinderGeometry(0.042, 0.046, 3.35, 6);
  railGeo.rotateZ(Math.PI / 2);

  for (const px of [-1.62, 1.62]) {
    const post = new THREE.Mesh(postGeo, woodMat);
    post.position.set(px, 0.45, 0);
    post.castShadow = castShadow;
    post.receiveShadow = true;
    group.add(post);
  }
  for (const ry of [0.34, 0.72]) {
    const rail = new THREE.Mesh(railGeo, woodMat);
    rail.position.set(0, ry, 0.04);
    rail.rotation.z = (ry > 0.5 ? 0.015 : -0.012);
    rail.castShadow = castShadow;
    rail.receiveShadow = true;
    group.add(rail);
  }

  return { group, disposables: [postGeo, railGeo] };
}

export function buildGardenDetails(
  uniforms: GpuMeadowUniforms,
  colliders: GardenColliders,
  isSoftwareGl: boolean,
): GardenDetailsBundle {
  const rng = makeRng(6197);
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const wrappedGroups: { group: THREE.Group; baseX: number; baseZ: number }[] = [];

  const stoneTex = createStoneTexture();
  const woodTex = createWoodTexture();
  const clayTex = createTerracottaTexture();
  const leafTex = createLeafClusterTexture(303);
  const stoneBump = createSurfaceBumpTexture('stone');
  const woodBump = createSurfaceBumpTexture('wood');
  disposables.push(stoneTex, woodTex, clayTex, leafTex, stoneBump, woodBump);

  const clayMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clayTex,
    bumpMap: stoneBump,
    bumpScale: 0.04,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const soilMat = new THREE.MeshStandardMaterial({
    color: 0x332418,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.06,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x8f745c,
    map: woodTex,
    bumpMap: woodBump,
    bumpScale: 0.06,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.1,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x262926,
    roughness: 0.56,
    metalness: 0.55,
    envMapIntensity: 0.25,
  });
  const leafCardMat = new THREE.MeshStandardMaterial({
    color: 0x3d632e,
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  disposables.push(clayMat, soilMat, woodMat, ironMat, leafCardMat);

  const roseGeo = createRoseHeadGeometry();
  const leafCardGeo = createCrossedMiniCard(0.55);
  const roseColors = [0xa6182c, 0xc72b48, 0xe07e98, 0xf2cfd8, 0xdf7b56, 0xdfc154];
  const roseMats = roseColors.map((hex) => makeRosePartMaterial(hex));
  disposables.push(roseGeo, leafCardGeo, ...roseMats);

  // ---------- 1. Rustic Wooden Wheelbarrow Overflowing with Harvested Roses ----------
  const wbX = PLAZA_CENTER.x + 2.35;
  const wbZ = PLAZA_CENTER.z + 0.95;
  const wb = createGardenWheelbarrowGroup(
    woodMat,
    ironMat,
    soilMat,
    leafCardMat,
    roseGeo,
    roseMats,
    leafCardGeo,
    rng,
    !isSoftwareGl,
  );
  wb.group.position.set(wbX, endlessHeight(wbX, wbZ), wbZ);
  wb.group.rotation.y = -0.82;
  group.add(wb.group);
  wrappedGroups.push({ group: wb.group, baseX: wbX, baseZ: wbZ });
  disposables.push(...wb.disposables);
  colliders.boxes.push({
    x: wbX,
    z: wbZ,
    halfW: 0.48,
    halfD: 0.92,
    cosY: Math.cos(-0.82),
    sinY: Math.sin(-0.82),
  });

  // ---------- 2. Ribbed Terracotta Rose Urns Flanking Pergola & Plaza ----------
  const pergX = getTileLanePoint('ns', -7.2).x;
  const pergZ = -7.2;
  const urnSpots: [number, number][] = [
    [pergX - 2.35, pergZ + 1.0],
    [pergX + 2.35, pergZ + 1.0],
    [PLAZA_CENTER.x - 1.75, PLAZA_CENTER.z + 2.75],
    [PLAZA_CENTER.x + 1.85, PLAZA_CENTER.z + 2.7],
  ];
  for (const [ux, uz] of urnSpots) {
    const urn = createRoseUrnGroup(
      clayMat,
      soilMat,
      leafCardMat,
      roseGeo,
      roseMats,
      leafCardGeo,
      rng,
      !isSoftwareGl,
    );
    urn.group.position.set(ux, endlessHeight(ux, uz), uz);
    urn.group.rotation.y = rng() * Math.PI * 2;
    group.add(urn.group);
    wrappedGroups.push({ group: urn.group, baseX: ux, baseZ: uz });
    disposables.push(...urn.disposables);
    colliders.circles.push({ x: ux, z: uz, radius: 0.48 });
  }

  // ---------- 3. Rustic Weathered Cedar Split-Rail Fence Accents ----------
  const fenceConfigs: { x: number; z: number; yaw: number }[] = [
    { x: PLAZA_CENTER.x - 12.2, z: PLAZA_CENTER.z + 2.4, yaw: 0.14 },
    { x: PLAZA_CENTER.x + 12.4, z: PLAZA_CENTER.z - 2.8, yaw: -0.18 },
    { x: -24.5, z: 10.5, yaw: 1.48 },
    { x: 25.5, z: -11.5, yaw: -1.42 },
    { x: 14.0, z: 32.0, yaw: 0.35 },
    { x: -16.0, z: -31.0, yaw: -0.28 },
  ];
  for (const fc of fenceConfigs) {
    const seg = createSplitRailSection(woodMat, !isSoftwareGl);
    seg.group.position.set(fc.x, endlessHeight(fc.x, fc.z), fc.z);
    seg.group.rotation.y = fc.yaw;
    group.add(seg.group);
    wrappedGroups.push({ group: seg.group, baseX: fc.x, baseZ: fc.z });
    disposables.push(...seg.disposables);
    colliders.boxes.push({
      x: fc.x,
      z: fc.z,
      halfW: 1.65,
      halfD: 0.18,
      cosY: Math.cos(fc.yaw),
      sinY: Math.sin(fc.yaw),
    });
  }

  // ---------- 4. Low Mossy Cobble Edging Hugging Plaza & Path Borders ----------
  const cobbleGeo = new THREE.IcosahedronGeometry(0.18, 1);
  cobbleGeo.scale(1.25, 0.56, 0.92);
  const cobbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: stoneTex,
    bumpMap: stoneBump,
    bumpScale: 0.04,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.1,
  });
  patchStaticWrappedMaterial(cobbleMat, uniforms, 'fv-gd-cobble-v1');
  disposables.push(cobbleGeo, cobbleMat);

  const cobbleSpots: { x: number; z: number; s: number; yaw: number; tint: number }[] = [];
  const cobblePalette = [0x9e9788, 0x8d877a, 0xa8a192, 0x7d806e, 0x938d7f];
  // Plaza ring border cobbles
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2;
    const x = PLAZA_CENTER.x + Math.cos(a) * 4.78;
    const z = PLAZA_CENTER.z + Math.sin(a) * 4.78;
    // Leave clean openings where the 4 garden lanes cross
    if (pathDistance(x, z) < 0.02 && Math.abs(Math.cos(a * 2)) > 0.85) continue;
    cobbleSpots.push({
      x,
      z,
      s: 0.82 + rng() * 0.45,
      yaw: a + rng() * 0.4,
      tint: cobblePalette[Math.floor(rng() * cobblePalette.length)],
    });
  }
  const halfTile = WORLD_TILE * 0.5;
  for (let s = -halfTile + 1.0; s < halfTile; s += 2.35) {
    const pEW = getTileLanePoint('ew', s);
    for (const side of [-1, 1]) {
      const cx = pEW.x + (rng() - 0.5) * 0.3;
      const cz = pEW.z + side * (1.36 + rng() * 0.18);
      if (Math.hypot(cx - PLAZA_CENTER.x, cz - PLAZA_CENTER.z) < 4.9) continue;
      cobbleSpots.push({
        x: cx,
        z: cz,
        s: 0.72 + rng() * 0.48,
        yaw: rng() * Math.PI * 2,
        tint: cobblePalette[Math.floor(rng() * cobblePalette.length)],
      });
    }
    const pNS = getTileLanePoint('ns', s);
    for (const side of [-1, 1]) {
      const cx = pNS.x + side * (1.36 + rng() * 0.18);
      const cz = pNS.z + (rng() - 0.5) * 0.3;
      if (Math.hypot(cx - PLAZA_CENTER.x, cz - PLAZA_CENTER.z) < 4.9) continue;
      cobbleSpots.push({
        x: cx,
        z: cz,
        s: 0.72 + rng() * 0.48,
        yaw: rng() * Math.PI * 2,
        tint: cobblePalette[Math.floor(rng() * cobblePalette.length)],
      });
    }
  }

  const cobbleMesh = new THREE.InstancedMesh(cobbleGeo, cobbleMat, cobbleSpots.length);
  cobbleMesh.frustumCulled = false;
  cobbleMesh.receiveShadow = !isSoftwareGl;
  const cobbleAnchors = new Float32Array(cobbleSpots.length * 2);
  const cobbleTints = new Float32Array(cobbleSpots.length * 3);
  const tempMat = new THREE.Matrix4();
  const tempPos = new THREE.Vector3();
  const tempQuat = new THREE.Quaternion();
  const tempScale = new THREE.Vector3();
  const tempNorm = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const tempColor = new THREE.Color();
  const tiltQ = new THREE.Quaternion();
  const rotQ = new THREE.Quaternion();

  for (let i = 0; i < cobbleSpots.length; i++) {
    const cs = cobbleSpots[i];
    const y = endlessHeight(cs.x, cs.z) + 0.02;
    endlessNormal(cs.x, cs.z, tempNorm);
    tiltQ.setFromUnitVectors(upVec, tempNorm);
    rotQ.setFromAxisAngle(upVec, cs.yaw);
    tempQuat.copy(tiltQ).multiply(rotQ);
    tempPos.set(cs.x, y, cs.z);
    tempScale.setScalar(cs.s);
    tempMat.compose(tempPos, tempQuat, tempScale);
    cobbleMesh.setMatrixAt(i, tempMat);
    cobbleAnchors[i * 2] = cs.x;
    cobbleAnchors[i * 2 + 1] = cs.z;
    tempColor.setHex(cs.tint);
    cobbleTints[i * 3] = tempColor.r;
    cobbleTints[i * 3 + 1] = tempColor.g;
    cobbleTints[i * 3 + 2] = tempColor.b;
  }
  cobbleGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(cobbleAnchors, 2));
  cobbleGeo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(cobbleTints, 3));
  cobbleMesh.instanceMatrix.needsUpdate = true;
  group.add(cobbleMesh);

  // ---------- 5. Scattered Fallen Rose Petals Resting on Stone Plaza, Paths & Grass ----------
  const fallenGeo = createNaturalPetalGeometry();
  const fallenMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.14,
  });
  patchStaticWrappedMaterial(fallenMat, uniforms, 'fv-gd-fallen-v1');
  disposables.push(fallenGeo, fallenMat);

  const fallenCount = 460;
  const fallenPalette = [0xa6182c, 0xc42038, 0xd96e8c, 0xebb8c6, 0xf2e6de, 0xdf7b56];
  const fallenMesh = new THREE.InstancedMesh(fallenGeo, fallenMat, fallenCount);
  fallenMesh.frustumCulled = false;
  fallenMesh.receiveShadow = !isSoftwareGl;
  const fAnchors = new Float32Array(fallenCount * 2);
  const fTints = new Float32Array(fallenCount * 3);

  for (let i = 0; i < fallenCount; i++) {
    let fx = 0;
    let fz = 0;
    if (i < 200) {
      // Rich carpet of fallen rose petals around arrival plaza, wheelbarrow & pergola!
      const a = rng() * Math.PI * 2;
      const r = 0.9 + Math.pow(rng(), 0.72) * 5.2;
      fx = PLAZA_CENTER.x + Math.cos(a) * r;
      fz = PLAZA_CENTER.z + Math.sin(a) * r;
    } else if (i < 290) {
      const a = rng() * Math.PI * 2;
      const r = 0.3 + rng() * 3.2;
      fx = pergX + Math.cos(a) * r;
      fz = pergZ + Math.sin(a) * r;
    } else {
      fx = (rng() * 2 - 1) * (halfTile - 2);
      fz = (rng() * 2 - 1) * (halfTile - 2);
    }
    const y = endlessHeight(fx, fz) + 0.055;
    endlessNormal(fx, fz, tempNorm);
    tiltQ.setFromUnitVectors(upVec, tempNorm);
    rotQ.setFromAxisAngle(upVec, rng() * Math.PI * 2);
    tempQuat.copy(tiltQ).multiply(rotQ);
    tempPos.set(fx, y, fz);
    tempScale.setScalar(0.85 + rng() * 0.55);
    tempMat.compose(tempPos, tempQuat, tempScale);
    fallenMesh.setMatrixAt(i, tempMat);
    fAnchors[i * 2] = fx;
    fAnchors[i * 2 + 1] = fz;
    tempColor.setHex(fallenPalette[Math.floor(rng() * fallenPalette.length)]);
    fTints[i * 3] = tempColor.r;
    fTints[i * 3 + 1] = tempColor.g;
    fTints[i * 3 + 2] = tempColor.b;
  }
  fallenGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(fAnchors, 2));
  fallenGeo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(fTints, 3));
  fallenMesh.instanceMatrix.needsUpdate = true;
  group.add(fallenMesh);

  // ---------- 6. Fine Crushed Gravel Pebbles Along Soil Paths ----------
  const pebbleGeo = new THREE.DodecahedronGeometry(0.052, 0);
  pebbleGeo.scale(1.2, 0.55, 0.95);
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });
  patchStaticWrappedMaterial(pebbleMat, uniforms, 'fv-gd-pebble-v1');
  disposables.push(pebbleGeo, pebbleMat);

  const pebbleCount = 340;
  const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  pebbleMesh.frustumCulled = false;
  const pAnchors = new Float32Array(pebbleCount * 2);
  const pTints = new Float32Array(pebbleCount * 3);
  const pebPal = [0x8b8374, 0x766e60, 0xa29a8a, 0x696356];

  for (let i = 0; i < pebbleCount; i++) {
    let px = 0;
    let pz = 0;
    if (i < 120) {
      const a = rng() * Math.PI * 2;
      const r = 0.8 + rng() * 4.2;
      px = PLAZA_CENTER.x + Math.cos(a) * r;
      pz = PLAZA_CENTER.z + Math.sin(a) * r;
    } else {
      const axis = i % 2 === 0 ? 'ew' : 'ns';
      const lp = getTileLanePoint(axis, (rng() * 2 - 1) * (halfTile - 2));
      px = lp.x + (axis === 'ns' ? (rng() - 0.5) * 2.2 : 0);
      pz = lp.z + (axis === 'ew' ? (rng() - 0.5) * 2.2 : 0);
    }
    const y = endlessHeight(px, pz) + 0.015;
    tempPos.set(px, y, pz);
    tempQuat.setFromAxisAngle(upVec, rng() * Math.PI * 2);
    tempScale.setScalar(0.65 + rng() * 0.95);
    tempMat.compose(tempPos, tempQuat, tempScale);
    pebbleMesh.setMatrixAt(i, tempMat);
    pAnchors[i * 2] = px;
    pAnchors[i * 2 + 1] = pz;
    tempColor.setHex(pebPal[Math.floor(rng() * pebPal.length)]);
    pTints[i * 3] = tempColor.r;
    pTints[i * 3 + 1] = tempColor.g;
    pTints[i * 3 + 2] = tempColor.b;
  }
  pebbleGeo.setAttribute('aTileAnchor', new THREE.InstancedBufferAttribute(pAnchors, 2));
  pebbleGeo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(pTints, 3));
  pebbleMesh.instanceMatrix.needsUpdate = true;
  group.add(pebbleMesh);

  return {
    group,
    update: (playerX: number, playerZ: number, _nightFactor: number, _elapsed: number) => {
      for (let i = 0; i < wrappedGroups.length; i++) {
        const wg = wrappedGroups[i];
        const wx = wrapCoord(wg.baseX, playerX, WORLD_TILE);
        const wz = wrapCoord(wg.baseZ, playerZ, WORLD_TILE);
        wg.group.position.set(wx, endlessHeight(wx, wz), wz);
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
