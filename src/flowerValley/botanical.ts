/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

interface PartData {
  geo: THREE.BufferGeometry;
  tint: THREE.Color; // base vertex color
  instanceMix: number; // 0 = keep vertex color (center/calyx/stem), 1 = tint with aInstanceTint (petals)
}

function mergeBotanicalParts(
  parts: PartData[],
  colorAttrName: 'color' | 'aPartColor' = 'color',
): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexedParts = parts.map((part) => {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    totalVerts += g.getAttribute('position').count;
    return { g, tint: part.tint, instanceMix: part.instanceMix };
  });

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const col = new Float32Array(totalVerts * 3);
  const mixArr = new Float32Array(totalVerts);

  let offset = 0;
  for (const { g, tint, instanceMix } of nonIndexedParts) {
    const pAttr = g.getAttribute('position');
    const nAttr = g.getAttribute('normal');
    const cAttr = g.getAttribute('color');
    const count = pAttr.count;

    for (let i = 0; i < count; i++) {
      const i3 = (offset + i) * 3;
      pos[i3] = pAttr.getX(i);
      pos[i3 + 1] = pAttr.getY(i);
      pos[i3 + 2] = pAttr.getZ(i);

      norm[i3] = nAttr.getX(i);
      norm[i3 + 1] = nAttr.getY(i);
      norm[i3 + 2] = nAttr.getZ(i);

      if (cAttr) {
        col[i3] = cAttr.getX(i) * tint.r;
        col[i3 + 1] = cAttr.getY(i) * tint.g;
        col[i3 + 2] = cAttr.getZ(i) * tint.b;
      } else {
        col[i3] = tint.r;
        col[i3 + 1] = tint.g;
        col[i3 + 2] = tint.b;
      }
      mixArr[offset + i] = instanceMix;
    }

    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute(colorAttrName, new THREE.BufferAttribute(col, 3));
  if (colorAttrName === 'aPartColor') {
    merged.setAttribute('aColorMix', new THREE.BufferAttribute(mixArr, 1));
  }
  return merged;
}

// Build one curved, cupped petal pivoted at its base (0,0,0) extending along +Z
// Optional tipCurl curls the upper lip gracefully outward/backward (signature rose look!)
function buildCurvedPetal(
  length: number,
  width: number,
  cupDepth: number,
  archHeight: number,
  tipTaper: number,
  baseDarkness = 0.72,
  segL = 4,
  segW = 2,
  tipCurl = 0.0,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let il = 0; il <= segL; il++) {
    const v = il / segL; // 0 = base, 1 = tip
    const widthProfile =
      Math.sin(Math.pow(v, 0.72) * Math.PI) * (1.0 - tipTaper * v * v) +
      0.16 * (1 - v);
    const halfW = width * 0.5 * Math.max(0.06, widthProfile);
    const curlBack = v > 0.55 ? Math.pow((v - 0.55) / 0.45, 1.8) * tipCurl : 0;
    const z = v * length - curlBack * length * 0.35;
    const archY =
      Math.sin(v * Math.PI * 0.85) * archHeight -
      v * v * archHeight * 0.25 +
      curlBack * length * 0.55;
    const shade = THREE.MathUtils.lerp(baseDarkness, 1.0, Math.pow(v, 0.62));

    for (let iw = 0; iw <= segW; iw++) {
      const u = iw / segW; // 0 = left, 0.5 = center, 1 = right
      const s = u * 2 - 1; // -1..1
      const x = s * halfW;
      const cupY = s * s * cupDepth * Math.sin(v * Math.PI);
      positions.push(x, archY + cupY, z);
      colors.push(shade, shade, shade);
    }
  }

  const row = segW + 1;
  for (let il = 0; il < segL; il++) {
    for (let iw = 0; iw < segW; iw++) {
      const a = il * row + iw;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 1. Sculptural Garden Rose: 18 golden-angle spiral cupped & reflexed petals + urn hip & 5 sepals
export function createRoseHeadGeometry(): THREE.BufferGeometry {
  const parts: PartData[] = [];
  const white = new THREE.Color(0xffffff);
  const roseGreen = new THREE.Color(0x2f5a26);
  const coreShade = new THREE.Color(0xb8b0b2);

  // Urn-shaped rose hip receptacle underneath the bloom
  const hip = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.025, -0.095),
      new THREE.Vector2(0.072, -0.055),
      new THREE.Vector2(0.088, -0.015),
      new THREE.Vector2(0.065, 0.01),
    ],
    7,
  );
  parts.push({ geo: hip, tint: roseGreen, instanceMix: 0 });

  // 5 pointed flaring rose sepals hugging the outer petals
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.15;
    const sepal = buildCurvedPetal(0.18, 0.055, 0.01, 0.025, 0.85, 0.72, 2, 1, 0.06);
    sepal.rotateX(0.28);
    sepal.rotateY(a);
    sepal.translate(Math.sin(a) * 0.068, -0.015, Math.cos(a) * 0.068);
    parts.push({ geo: sepal, tint: roseGreen, instanceMix: 0 });
  }

  // Dark velvety spiral core bud
  const core = new THREE.ConeGeometry(0.048, 0.11, 6);
  core.translate(0, 0.072, 0);
  parts.push({ geo: core, tint: coreShade, instanceMix: 1 });

  // 18 overlapping spiral petals arranged by golden angle (137.5°) for unmistakable rose fullness
  const goldenAngle = 2.3999632;
  const totalPetals = 18;
  for (let i = 0; i < totalPetals; i++) {
    const t = i / (totalPetals - 1); // 0 = tight inner bud, 1 = wide outer guard petal
    const angle = i * goldenAngle;
    const len = THREE.MathUtils.lerp(0.145, 0.255, t);
    const wid = THREE.MathUtils.lerp(0.13, 0.245, t);
    const cup = THREE.MathUtils.lerp(0.055, 0.072, t);
    const arch = THREE.MathUtils.lerp(0.032, 0.068, t);
    const tipCurl = THREE.MathUtils.lerp(0.04, 0.28, Math.pow(t, 1.35));
    const baseDark = THREE.MathUtils.lerp(0.38, 0.62, t);
    const tiltX = THREE.MathUtils.lerp(-1.32, -0.26, Math.pow(t, 0.86));
    const radial = THREE.MathUtils.lerp(0.012, 0.068, t);
    const yOff = THREE.MathUtils.lerp(0.032, 0.005, t);

    const p = buildCurvedPetal(len, wid, cup, arch, 0.04, baseDark, 3, 2, tipCurl);
    p.rotateX(tiltX);
    p.rotateY(angle);
    p.translate(Math.sin(angle) * radial, yOff, Math.cos(angle) * radial);
    parts.push({ geo: p, tint: white, instanceMix: 1 });
  }

  const merged = mergeBotanicalParts(parts, 'aPartColor');
  parts.forEach((p) => p.geo.dispose());
  return merged;
}

// 2. Wild Poppy / Meadow Bloom: 6 overlapping cupped petals + velvety dark center + calyx
export function createPoppyHeadGeometry(): THREE.BufferGeometry {
  const parts: PartData[] = [];
  const white = new THREE.Color(0xffffff);
  const darkPod = new THREE.Color(0x2a1b16);
  const calyxGreen = new THREE.Color(0x3a6429);

  const calyx = new THREE.ConeGeometry(0.085, 0.11, 6);
  calyx.rotateX(Math.PI);
  calyx.translate(0, -0.04, 0);
  parts.push({ geo: calyx, tint: calyxGreen, instanceMix: 0 });

  for (let i = 0; i < 3; i++) {
    const p = buildCurvedPetal(0.32, 0.29, 0.06, 0.09, 0.05, 0.58, 3, 2, 0.08);
    p.rotateX(-0.34);
    p.rotateY((i / 3) * Math.PI * 2);
    p.translate(0, 0.01, 0);
    parts.push({ geo: p, tint: white, instanceMix: 1 });
  }
  for (let i = 0; i < 3; i++) {
    const p = buildCurvedPetal(0.27, 0.24, 0.07, 0.11, 0.05, 0.52, 3, 2, 0.06);
    p.rotateX(-0.56);
    p.rotateY(((i + 0.5) / 3) * Math.PI * 2 + 0.08);
    p.translate(0, 0.028, 0);
    parts.push({ geo: p, tint: white, instanceMix: 1 });
  }

  const center = new THREE.SphereGeometry(0.072, 8, 6);
  center.scale(1, 0.62, 1);
  center.translate(0, 0.045, 0);
  parts.push({ geo: center, tint: darkPod, instanceMix: 0 });

  const merged = mergeBotanicalParts(parts, 'aPartColor');
  parts.forEach((p) => p.geo.dispose());
  return merged;
}

// 3. Alpine Tulip: 6 spoon-shaped overlapping petals forming a realistic chalice cup
export function createTulipHeadGeometry(): THREE.BufferGeometry {
  const parts: PartData[] = [];
  const white = new THREE.Color(0xffffff);
  const calyxGreen = new THREE.Color(0x3a6429);

  const calyx = new THREE.SphereGeometry(0.055, 6, 5);
  calyx.scale(1, 0.7, 1);
  calyx.translate(0, -0.015, 0);
  parts.push({ geo: calyx, tint: calyxGreen, instanceMix: 0 });

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const p = buildCurvedPetal(0.34, 0.21, 0.075, 0.075, 0.25, 0.62, 3, 2);
    p.rotateX(-1.12);
    p.rotateY(a);
    p.translate(Math.sin(a) * 0.032, 0, Math.cos(a) * 0.032);
    parts.push({ geo: p, tint: white, instanceMix: 1 });
  }
  for (let i = 0; i < 3; i++) {
    const a = ((i + 0.5) / 3) * Math.PI * 2;
    const p = buildCurvedPetal(0.31, 0.19, 0.07, 0.065, 0.28, 0.56, 3, 2);
    p.rotateX(-1.26);
    p.rotateY(a);
    p.translate(Math.sin(a) * 0.02, 0.008, Math.cos(a) * 0.02);
    parts.push({ geo: p, tint: white, instanceMix: 1 });
  }

  const merged = mergeBotanicalParts(parts, 'aPartColor');
  parts.forEach((p) => p.geo.dispose());
  return merged;
}

// 4. Wild Daisy / Chamomile: 12 slender arched ray petals around a domed golden disc
export function createDaisyHeadGeometry(): THREE.BufferGeometry {
  const parts: PartData[] = [];
  const white = new THREE.Color(0xffffff);
  const goldCenter = new THREE.Color(0xc28e1e);
  const calyxGreen = new THREE.Color(0x3a6429);

  const calyx = new THREE.ConeGeometry(0.08, 0.09, 7);
  calyx.rotateX(Math.PI);
  calyx.translate(0, -0.035, 0);
  parts.push({ geo: calyx, tint: calyxGreen, instanceMix: 0 });

  const disc = new THREE.SphereGeometry(0.095, 10, 7);
  disc.scale(1, 0.48, 1);
  disc.translate(0, 0.025, 0);
  parts.push({ geo: disc, tint: goldCenter, instanceMix: 0 });

  const count = 12;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 2 === 0 ? 0.03 : -0.03);
    const len = 0.24 + (i % 2) * 0.03;
    const p = buildCurvedPetal(len, 0.085, 0.015, 0.035, 0.35, 0.85, 3, 1);
    p.rotateX(-0.08 + (i % 3) * 0.06);
    p.rotateY(a);
    p.translate(Math.sin(a) * 0.065, 0.012, Math.cos(a) * 0.065);
    parts.push({ geo: p, tint: white, instanceMix: 1 });
  }

  const merged = mergeBotanicalParts(parts, 'aPartColor');
  parts.forEach((p) => p.geo.dispose());
  return merged;
}

// 5. Golden Sunflower: bold dark-chocolate seed disc + amber rim + 16 arched ray petals
export function createSunflowerHeadGeometry(): THREE.BufferGeometry {
  const parts: PartData[] = [];
  const white = new THREE.Color(0xffffff);
  const seedDark = new THREE.Color(0x28180c);
  const rimAmber = new THREE.Color(0x5c3d19);
  const calyxGreen = new THREE.Color(0x3b6127);

  // Calyx backing slightly tilted forward like real sunflowers greeting the sun
  const headTilt = 0.52;

  const calyx = new THREE.ConeGeometry(0.24, 0.14, 9);
  calyx.rotateX(Math.PI);
  calyx.translate(0, -0.06, 0);
  calyx.rotateX(headTilt);
  parts.push({ geo: calyx, tint: calyxGreen, instanceMix: 0 });

  const disc = new THREE.SphereGeometry(0.19, 11, 7);
  disc.scale(1, 0.38, 1);
  disc.translate(0, 0.03, 0);
  disc.rotateX(headTilt);
  parts.push({ geo: disc, tint: seedDark, instanceMix: 0 });

  const rim = new THREE.TorusGeometry(0.165, 0.026, 5, 14);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, 0.028, 0);
  rim.rotateX(headTilt);
  parts.push({ geo: rim, tint: rimAmber, instanceMix: 0 });

  const count = 16;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const isOuter = i % 2 === 0;
    const p = buildCurvedPetal(isOuter ? 0.34 : 0.3, isOuter ? 0.105 : 0.095, 0.02, 0.032, 0.55, 0.82, 3, 1, 0.08);
    p.rotateX(isOuter ? 0.04 : -0.1);
    p.rotateY(a);
    p.translate(Math.sin(a) * 0.16, 0.015, Math.cos(a) * 0.16);
    p.rotateX(headTilt);
    parts.push({ geo: p, tint: white, instanceMix: 1 });
  }

  const merged = mergeBotanicalParts(parts, 'aPartColor');
  parts.forEach((p) => p.geo.dispose());
  return merged;
}

// 6. English Lavender Spike: silvery-sage stalk topped with 6 tiered whorls of florets
export function createLavenderSpikeGeometry(): THREE.BufferGeometry {
  const parts: PartData[] = [];
  const white = new THREE.Color(0xffffff);
  const sageStem = new THREE.Color(0x5b6e56);

  const spine = new THREE.CylinderGeometry(0.008, 0.018, 0.52, 5);
  spine.translate(0, 0.18, 0);
  parts.push({ geo: spine, tint: sageStem, instanceMix: 0 });

  const tiers = [
    { y: 0.06, r: 0.046, n: 5, sz: 0.04 },
    { y: 0.15, r: 0.048, n: 6, sz: 0.042 },
    { y: 0.24, r: 0.044, n: 6, sz: 0.039 },
    { y: 0.33, r: 0.038, n: 5, sz: 0.036 },
    { y: 0.41, r: 0.028, n: 4, sz: 0.032 },
    { y: 0.48, r: 0.01, n: 2, sz: 0.03 },
  ];

  for (let ti = 0; ti < tiers.length; ti++) {
    const tier = tiers[ti];
    for (let j = 0; j < tier.n; j++) {
      const a = (j / tier.n) * Math.PI * 2 + ti * 0.65;
      const bud = new THREE.SphereGeometry(tier.sz, 5, 4);
      bud.scale(0.85, 1.45, 0.85);
      bud.rotateX(0.32);
      bud.rotateY(a);
      bud.translate(Math.sin(a) * tier.r, tier.y, Math.cos(a) * tier.r);
      parts.push({ geo: bud, tint: white, instanceMix: 1 });
    }
  }

  const merged = mergeBotanicalParts(parts, 'aPartColor');
  parts.forEach((p) => p.geo.dispose());
  return merged;
}

// 7. Tall Foxglove / Delphinium Spire: graceful dangling tubular bell florets ascending a stalk
export function createFoxgloveHeadGeometry(): THREE.BufferGeometry {
  const parts: PartData[] = [];
  const white = new THREE.Color(0xffffff);
  const stalkGreen = new THREE.Color(0x3f6530);

  const spine = new THREE.CylinderGeometry(0.012, 0.024, 0.68, 5);
  spine.translate(0, 0.26, 0);
  parts.push({ geo: spine, tint: stalkGreen, instanceMix: 0 });

  const bellCount = 10;
  for (let i = 0; i < bellCount; i++) {
    const t = i / (bellCount - 1);
    const a = i * 2.15;
    const y = THREE.MathUtils.lerp(0.02, 0.56, t);
    const bellR = THREE.MathUtils.lerp(0.068, 0.038, t);
    const bellLen = THREE.MathUtils.lerp(0.155, 0.095, t);
    const bell = new THREE.ConeGeometry(bellR, bellLen, 6, 1, true);
    bell.rotateX(Math.PI * 0.68);
    bell.rotateY(a);
    bell.translate(Math.sin(a) * 0.055, y, Math.cos(a) * 0.055);
    parts.push({ geo: bell, tint: white, instanceMix: 1 });
  }

  const merged = mergeBotanicalParts(parts, 'aPartColor');
  parts.forEach((p) => p.geo.dispose());
  return merged;
}

// 8. Woodland Fern Rosette: 7 gracefully arching serrated-profile fronds from bottom-center
export function createFernRosetteGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const frondCount = 7;
  const segs = 6;
  for (let f = 0; f < frondCount; f++) {
    const angle = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.14;
    const len = 0.68 + (f % 3) * 0.14;
    const rise = 0.34 + (f % 2) * 0.16;
    const maxHalfW = 0.165;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const px = -sa;
    const pz = ca;

    for (let s = 0; s <= segs; s++) {
      const v = s / segs; // 0 = crown, 1 = graceful drooping tip
      const reach = v * len;
      const archY = Math.sin(v * Math.PI * 0.85) * rise - v * v * 0.12;
      // Alternating subtle leaflet notch silhouette mimics real fern pinnae
      const notch = s > 0 && s < segs ? (s % 2 === 0 ? 1.0 : 0.62) : 1.0;
      const halfW = maxHalfW * Math.sin(Math.pow(v, 0.7) * Math.PI) * notch + (1 - v) * 0.025;
      const cx = ca * reach;
      const cz = sa * reach;
      const shade = THREE.MathUtils.lerp(0.38, 1.0, Math.pow(v, 0.65));

      positions.push(cx - px * halfW, archY + 0.02 * halfW, cz - pz * halfW);
      colors.push(shade * 0.82, shade, shade * 0.76);
      positions.push(cx + px * halfW, archY + 0.02 * halfW, cz + pz * halfW);
      colors.push(shade * 0.82, shade, shade * 0.76);
    }

    for (let s = 0; s < segs; s++) {
      const a = vOffset + s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    vOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Leafy flower stem with 2 curved slender leaves merged in (pivoted at y=0, tip at y=1)
export function createLeafyStemGeometry(): THREE.BufferGeometry {
  const parts: PartData[] = [];
  const stemColor = new THREE.Color(0x355c25);
  const leafColor = new THREE.Color(0x3f6d2c);

  const stalk = new THREE.CylinderGeometry(0.014, 0.026, 1.0, 5, 4);
  stalk.translate(0, 0.5, 0);
  const sPos = stalk.getAttribute('position');
  for (let i = 0; i < sPos.count; i++) {
    const y = sPos.getY(i);
    sPos.setX(i, sPos.getX(i) + Math.sin(y * Math.PI) * 0.025);
  }
  stalk.computeVertexNormals();
  parts.push({ geo: stalk, tint: stemColor, instanceMix: 0 });

  const leaf1 = buildCurvedPetal(0.32, 0.11, 0.025, 0.07, 0.72, 0.65, 3, 2);
  leaf1.rotateX(-0.75);
  leaf1.rotateY(0.8);
  leaf1.translate(0.01, 0.22, 0);
  parts.push({ geo: leaf1, tint: leafColor, instanceMix: 0 });

  const leaf2 = buildCurvedPetal(0.28, 0.095, 0.022, 0.06, 0.75, 0.65, 3, 2);
  leaf2.rotateX(-0.85);
  leaf2.rotateY(3.9);
  leaf2.translate(-0.01, 0.36, 0);
  parts.push({ geo: leaf2, tint: leafColor, instanceMix: 0 });

  const merged = mergeBotanicalParts(parts);
  parts.forEach((p) => p.geo.dispose());
  return merged;
}

// Natural 3-blade curved grass tuft with dark root-to-tip ambient occlusion
export function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const bladeConfigs = [
    { angle: 0.0, lean: 0.18, h: 1.0, w: 0.055 },
    { angle: 2.15, lean: 0.26, h: 0.86, w: 0.048 },
    { angle: 4.3, lean: 0.22, h: 0.92, w: 0.05 },
  ];

  const segs = 3;
  for (const cfg of bladeConfigs) {
    const ca = Math.cos(cfg.angle);
    const sa = Math.sin(cfg.angle);
    const px = -sa;
    const pz = ca;

    for (let s = 0; s <= segs; s++) {
      const v = s / segs;
      const y = v * cfg.h;
      const arch = v * v * cfg.lean;
      const halfW = cfg.w * (1 - v * 0.92);
      const cx = ca * arch;
      const cz = sa * arch;
      const shade = THREE.MathUtils.lerp(0.32, 1.0, Math.pow(v, 0.75));

      positions.push(cx - px * halfW, y, cz - pz * halfW);
      colors.push(shade * 0.85, shade, shade * 0.78);
      positions.push(cx + px * halfW, y, cz + pz * halfW);
      colors.push(shade * 0.85, shade, shade * 0.78);
    }

    for (let s = 0; s < segs; s++) {
      const a = vOffset + s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    vOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Delicate curved single petal for wind-drifting petals
export function createNaturalPetalGeometry(): THREE.BufferGeometry {
  const p = buildCurvedPetal(0.145, 0.125, 0.026, 0.024, 0.22, 0.76, 3, 2, 0.09);
  p.translate(0, 0, -0.072);
  return p;
}
