/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export const WORLD_TILE = 100.0; // Large seamless repeating world span (hides wrapping completely in fog)
export const TERRAIN_SIZE = 200.0; // Ground mesh follows walker continuously

export interface SlopeVector {
  gx: number;
  gz: number;
}

export function wrapCoord(p0: number, center: number, span: number): number {
  const minP = center - span * 0.5;
  const mod = ((p0 - minP) % span + span) % span;
  return mod + minP;
}

const TWO_PI_OVER_TILE = (Math.PI * 2) / WORLD_TILE;

function laneOffsetZ(x: number): number {
  const u = x * TWO_PI_OVER_TILE;
  return Math.sin(u) * 3.8 + Math.cos(u * 2.0 + 0.7) * 1.35;
}

function laneOffsetX(z: number): number {
  const v = z * TWO_PI_OVER_TILE;
  return Math.cos(v) * 3.8 + Math.sin(v * 2.0 - 0.5) * 1.35;
}

export const PLAZA_CENTER = {
  x: laneOffsetX(0),
  z: laneOffsetZ(0),
};

export function pathDistance(x: number, z: number): number {
  const lx = wrapCoord(x, 0, WORLD_TILE);
  const lz = wrapCoord(z, 0, WORLD_TILE);

  const distEW = Math.abs(wrapCoord(lz - laneOffsetZ(lx), 0, WORLD_TILE)) - 1.4;
  const distNS = Math.abs(wrapCoord(lx - laneOffsetX(lz), 0, WORLD_TILE)) - 1.4;

  const cx = wrapCoord(lx - PLAZA_CENTER.x, 0, WORLD_TILE);
  const cz = wrapCoord(lz - PLAZA_CENTER.z, 0, WORLD_TILE);
  const plazaDist = Math.hypot(cx, cz) - 4.9;

  return Math.max(0, Math.min(distEW, distNS, plazaDist));
}

export function endlessHeight(x: number, z: number): number {
  const u = x * TWO_PI_OVER_TILE;
  const v = z * TWO_PI_OVER_TILE;
  const hills =
    Math.sin(u + v) * 1.05 +
    Math.cos(u * 2.0 - v) * 0.72 +
    Math.sin(v * 2.0 + u * 2.0) * 0.45 +
    Math.cos(u * 3.0 + v * 2.0) * 0.24 +
    Math.sin(u * 4.0 - v * 3.0) * 0.14;

  const pDist = pathDistance(x, z);
  const flatMask = Math.min(1.0, Math.max(0.0, pDist / 3.4));
  return hills * (0.24 + 0.76 * flatMask);
}

export function endlessSlope(x: number, z: number): SlopeVector {
  const eps = 0.35;
  return {
    gx: (endlessHeight(x + eps, z) - endlessHeight(x - eps, z)) / (2 * eps),
    gz: (endlessHeight(x, z + eps) - endlessHeight(x, z - eps)) / (2 * eps),
  };
}

export function endlessNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const { gx, gz } = endlessSlope(x, z);
  return out.set(-gx, 1, -gz).normalize();
}

export function getTileLanePoint(axis: 'ew' | 'ns', s: number): { x: number; z: number } {
  if (axis === 'ew') {
    return { x: s, z: laneOffsetZ(s) };
  }
  return { x: laneOffsetX(s), z: s };
}

// Matching GLSL snippet strictly synchronized with WORLD_TILE = 100.0
export const TERRAIN_GLSL = /* glsl */ `
  const float FV_TILE = 100.0;
  const float FV_TWO_PI_TILE = 6.28318530718 / 100.0;

  float fvWrap1D(float p0, float center, float span) {
    float minP = center - span * 0.5;
    return mod(p0 - minP, span) + minP;
  }

  vec2 fvWrapXZ(vec2 p0, vec2 center, float span) {
    vec2 minP = center - vec2(span * 0.5);
    return mod(p0 - minP, vec2(span)) + minP;
  }

  float fvLaneOffsetZ(float x) {
    float u = x * FV_TWO_PI_TILE;
    return sin(u) * 3.8 + cos(u * 2.0 + 0.7) * 1.35;
  }

  float fvLaneOffsetX(float z) {
    float v = z * FV_TWO_PI_TILE;
    return cos(v) * 3.8 + sin(v * 2.0 - 0.5) * 1.35;
  }

  float fvPathDistance(float x, float z) {
    float lx = fvWrap1D(x, 0.0, FV_TILE);
    float lz = fvWrap1D(z, 0.0, FV_TILE);
    float distEW = abs(fvWrap1D(lz - fvLaneOffsetZ(lx), 0.0, FV_TILE)) - 1.4;
    float distNS = abs(fvWrap1D(lx - fvLaneOffsetX(lz), 0.0, FV_TILE)) - 1.4;
    float cx = fvWrap1D(lx - ${PLAZA_CENTER.x.toFixed(4)}, 0.0, FV_TILE);
    float cz = fvWrap1D(lz - ${PLAZA_CENTER.z.toFixed(4)}, 0.0, FV_TILE);
    float plazaDist = length(vec2(cx, cz)) - 4.9;
    return max(0.0, min(distEW, min(distNS, plazaDist)));
  }

  float fvEndlessHeight(float x, float z) {
    float u = x * FV_TWO_PI_TILE;
    float v = z * FV_TWO_PI_TILE;
    float hills =
      sin(u + v) * 1.05 +
      cos(u * 2.0 - v) * 0.72 +
      sin(v * 2.0 + u * 2.0) * 0.45 +
      cos(u * 3.0 + v * 2.0) * 0.24 +
      sin(u * 4.0 - v * 3.0) * 0.14;
    float pDist = fvPathDistance(x, z);
    float flatMask = clamp(pDist / 3.4, 0.0, 1.0);
    return hills * (0.24 + 0.76 * flatMask);
  }
`;

export function createMeadowGroundTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#335522';
    ctx.fillRect(0, 0, size, size);

    // Rich organic clover, moss, loam soil & sunlit meadow patches
    for (let i = 0; i < 1600; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 4 + Math.random() * 22;
      const pick = Math.random();
      ctx.fillStyle =
        pick < 0.34
          ? 'rgba(30, 56, 20, 0.34)'
          : pick < 0.64
            ? 'rgba(66, 102, 36, 0.25)'
            : pick < 0.85
              ? 'rgba(88, 110, 48, 0.2)'
              : 'rgba(54, 42, 26, 0.24)'; // natural earthy soil under thatch
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine directional grass thatch & soil specks
    for (let i = 0; i < 9000; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const len = 3 + Math.random() * 7;
      const ang = Math.random() * Math.PI * 2;
      const pick = Math.random();
      ctx.strokeStyle =
        pick < 0.44
          ? 'rgba(20, 40, 14, 0.34)'
          : pick < 0.82
            ? 'rgba(104, 142, 54, 0.26)'
            : 'rgba(142, 144, 72, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    // Tiny natural white clover micro-flecks nestled into the lawn
    for (let i = 0; i < 140; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.fillStyle = 'rgba(232, 232, 214, 0.38)';
      ctx.beginPath();
      ctx.arc(x, y, 1.1 + Math.random() * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStoneTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#a49d8e';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 600; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 2 + Math.random() * 14;
      const pick = Math.random();
      ctx.fillStyle =
        pick < 0.38
          ? 'rgba(72, 68, 60, 0.26)'
          : pick < 0.74
            ? 'rgba(196, 188, 172, 0.24)'
            : 'rgba(72, 92, 52, 0.18)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine hairline fractures & mineral grit
    for (let i = 0; i < 32; i++) {
      ctx.strokeStyle = 'rgba(48, 44, 38, 0.28)';
      ctx.lineWidth = 0.8 + Math.random() * 0.8;
      ctx.beginPath();
      const sx = Math.random() * size;
      const sy = Math.random() * size;
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (Math.random() - 0.5) * 42, sy + (Math.random() - 0.5) * 42);
      ctx.stroke();
    }
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(50, 48, 42, 0.22)' : 'rgba(228, 222, 210, 0.2)';
      ctx.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBarkTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#4a372a';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 220; i++) {
      const x = Math.random() * size;
      const w = 1.5 + Math.random() * 6;
      const pick = Math.random();
      ctx.fillStyle =
        pick < 0.44
          ? 'rgba(32, 22, 14, 0.54)'
          : pick < 0.82
            ? 'rgba(104, 80, 58, 0.36)'
            : 'rgba(66, 86, 48, 0.28)'; // subtle lichen/moss streaks
      ctx.fillRect(x, 0, w, size);
    }
    for (let i = 0; i < 850; i++) {
      ctx.fillStyle = 'rgba(24, 16, 10, 0.38)';
      ctx.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 2, 8 + Math.random() * 20);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWoodTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#7c5537';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 240; i++) {
      const y = Math.random() * size;
      const h = 1 + Math.random() * 3.5;
      ctx.fillStyle =
        Math.random() < 0.5 ? 'rgba(54, 34, 18, 0.3)' : 'rgba(164, 120, 82, 0.24)';
      ctx.fillRect(0, y, size, h);
    }
    // Subtle wood knots
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = 'rgba(46, 28, 16, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(Math.random() * size, Math.random() * size, 10 + Math.random() * 14, 4 + Math.random() * 5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMountainRidge(
  radius: number,
  baseHeight: number,
  peakAmp: number,
  seed: number,
  colorHex: number,
): THREE.Mesh {
  const segs = 128;
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;

    const ridge =
      Math.abs(Math.sin(a * 4.0 + seed)) * 0.55 +
      Math.abs(Math.sin(a * 9.0 + seed * 1.7)) * 0.28 +
      Math.abs(Math.cos(a * 17.0 + seed * 2.3)) * 0.14 +
      Math.sin(a * 3.0 - seed * 0.8) * 0.22;
    const topY = baseHeight + Math.max(0.2, ridge) * peakAmp;

    positions.push(x, -8, z);
    uvs.push(i / segs, 0);
    positions.push(x, topY, z);
    uvs.push(i / segs, 1);
  }

  for (let i = 0; i < segs; i++) {
    const b0 = i * 2;
    const t0 = b0 + 1;
    const b1 = b0 + 2;
    const t1 = b0 + 3;
    indices.push(b0, t0, b1, t0, t1, b1);
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.08,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
