/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Hand-painted alpha-cutout botanical leaf spray texture.
 * Replaces geometric sphere/icosahedron "broccoli" blobs with real serrated leafy twigs
 * that cast dappled shadows and let sky peek through naturally.
 */
export function createLeafClusterTexture(seed = 101): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(seed);

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.scale(2, 2);

    // Subtle dark woody twigs fanning out from center-bottom
    ctx.strokeStyle = '#382a1e';
    ctx.lineCap = 'round';
    const branches = [
      { x1: 128, y1: 232, x2: 128, y2: 56, w: 5.2 },
      { x1: 128, y1: 178, x2: 46, y2: 112, w: 3.6 },
      { x1: 128, y1: 164, x2: 210, y2: 102, w: 3.6 },
      { x1: 128, y1: 122, x2: 68, y2: 52, w: 2.6 },
      { x1: 128, y1: 118, x2: 188, y2: 50, w: 2.6 },
      { x1: 86, y1: 146, x2: 58, y2: 168, w: 2.0 },
      { x1: 172, y1: 138, x2: 198, y2: 164, w: 2.0 },
    ];
    for (const b of branches) {
      ctx.lineWidth = b.w;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.quadraticCurveTo(
        (b.x1 + b.x2) * 0.5 + (rng() - 0.5) * 18,
        (b.y1 + b.y2) * 0.5 - 10,
        b.x2,
        b.y2,
      );
      ctx.stroke();
    }

    // 62 overlapping botanical serrated leaves with inner shadow-to-tip shading
    for (let i = 0; i < 62; i++) {
      const layer = i / 62;
      const angle = rng() * Math.PI * 2;
      const dist = 12 + Math.pow(rng(), 0.72) * 94;
      const cx = 128 + Math.cos(angle) * dist * 0.96;
      const cy = 126 + Math.sin(angle) * dist * 0.88 - 6;
      const len = 21 + rng() * 24;
      const wid = 9.5 + rng() * 10;
      const leafAngle = angle + (rng() - 0.5) * 0.9;

      // Neutral pale grey-white luminance values tinted accurately by vertex/instance color
      // so the SAME real leaf texture powers oak greens, sage shrubs & cherry blossoms!
      const shade = 110 + Math.floor(layer * 140 + (rng() - 0.5) * 26);
      const r = Math.min(255, Math.max(78, shade - 5));
      const g = Math.min(255, Math.max(85, shade + 7));
      const b = Math.min(255, Math.max(74, shade - 9));

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(leafAngle);

      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.moveTo(-len * 0.46, 0);
      ctx.quadraticCurveTo(-len * 0.08, -wid * 0.92, len * 0.56, 0);
      ctx.quadraticCurveTo(-len * 0.08, wid * 0.92, -len * 0.46, 0);
      ctx.closePath();
      ctx.fill();

      // Fine central midrib vein for close-up botanical realism
      ctx.strokeStyle = `rgba(${Math.max(36, r - 52)},${Math.max(42, g - 44)},${Math.max(32, b - 48)},0.58)`;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(-len * 0.38, 0);
      ctx.lineTo(len * 0.44, 0);
      ctx.stroke();

      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Hand-painted alpha-cutout flowering blossom spray (delicate multi-petal florets on leafy sprigs)
 * for hydrangeas, cottage roses, wisteria & pergola garlands.
 */
export function createBlossomClusterTexture(seed = 202): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(seed);

  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // Delicate dark background leaves so blossoms feel nestled inside foliage
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      const d = 22 + rng() * 68;
      const cx = 128 + Math.cos(a) * d;
      const cy = 128 + Math.sin(a) * d;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.fillStyle = `rgb(${85 + Math.floor(rng() * 35)},${105 + Math.floor(rng() * 35)},${76 + Math.floor(rng() * 25)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 18 delicate 5-petal florets tinted cleanly by instance color
    for (let i = 0; i < 18; i++) {
      const a = rng() * Math.PI * 2;
      const d = 8 + Math.pow(rng(), 0.7) * 78;
      const fx = 128 + Math.cos(a) * d;
      const fy = 128 + Math.sin(a) * d;
      const pr = 9 + rng() * 9;
      const bright = 195 + Math.floor(rng() * 58);

      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(rng() * Math.PI * 2);
      for (let p = 0; p < 5; p++) {
        ctx.save();
        ctx.rotate((p / 5) * Math.PI * 2);
        ctx.fillStyle = `rgb(${bright},${Math.max(175, bright - 6)},${Math.max(175, bright - 4)})`;
        ctx.beginPath();
        ctx.ellipse(pr * 0.65, 0, pr * 0.65, pr * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // Subtle soft golden stamen dot
      ctx.fillStyle = 'rgb(218, 178, 86)';
      ctx.beginPath();
      ctx.arc(0, 0, pr * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural grayscale bump maps so soil, bark, weathered limestone, and cedar wood
 * catch raking sunlight with authentic tactile grain instead of smooth CG plastic.
 */
export function createSurfaceBumpTexture(
  kind: 'ground' | 'bark' | 'stone' | 'wood',
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(
    kind === 'ground' ? 11 : kind === 'bark' ? 22 : kind === 'stone' ? 33 : 44,
  );

  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    if (kind === 'bark') {
      for (let i = 0; i < 420; i++) {
        const x = rng() * size;
        const w = 1.5 + rng() * 6.5;
        const v = Math.floor(28 + rng() * 195);
        ctx.fillStyle = `rgba(${v},${v},${v},0.46)`;
        ctx.fillRect(x, 0, w, size);
      }
      for (let i = 0; i < 900; i++) {
        const v = Math.floor(22 + rng() * 65);
        ctx.fillStyle = `rgba(${v},${v},${v},0.4)`;
        ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2.5, 10 + rng() * 28);
      }
    } else if (kind === 'wood') {
      for (let i = 0; i < 340; i++) {
        const y = rng() * size;
        const h = 1 + rng() * 3.5;
        const v = Math.floor(65 + rng() * 135);
        ctx.fillStyle = `rgba(${v},${v},${v},0.36)`;
        ctx.fillRect(0, y, size, h);
      }
    } else if (kind === 'stone') {
      for (let i = 0; i < 1100; i++) {
        const v = Math.floor(45 + rng() * 165);
        ctx.fillStyle = `rgba(${v},${v},${v},0.28)`;
        ctx.beginPath();
        ctx.arc(rng() * size, rng() * size, 2 + rng() * 14, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      for (let i = 0; i < 4800; i++) {
        const v = Math.floor(45 + rng() * 165);
        ctx.fillStyle = `rgba(${v},${v},${v},0.3)`;
        ctx.fillRect(rng() * size, rng() * size, 1.5 + rng() * 3.5, 1.5 + rng() * 3.5);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (kind === 'bark') tex.repeat.set(1, 2);
  if (kind === 'ground') tex.repeat.set(18, 18);
  tex.anisotropy = 8;
  return tex;
}
