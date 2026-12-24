/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

// Shared wind function used by flowers, grass blades, and drifting petals
export function sampleWind(x: number, z: number, elapsed: number): number {
  const gust = Math.sin(elapsed * 0.5) * 0.14 + 0.14;
  const wave = Math.sin(elapsed * 1.85 + x * 0.42 + z * 0.12) * 0.11;
  return wave + gust;
}

// Tapered 2-segment grass blade pivoted at bottom-center (y = 0)
export function createGrassBladeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([
    // Lower quad (two triangles)
    -0.045, 0.0, 0.0,
     0.045, 0.0, 0.0,
     0.028, 0.52, 0.03,

    -0.045, 0.0, 0.0,
     0.028, 0.52, 0.03,
    -0.028, 0.52, 0.03,

    // Upper tapered tip
    -0.028, 0.52, 0.03,
     0.028, 0.52, 0.03,
     0.0,   1.0,  0.09,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

// Delicate curved petal geometry for falling petal pool
export function createPetalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0.0,   0.0,   -0.085,
    0.068, 0.018, -0.015,
    0.0,   0.012,  0.095,

    0.0,   0.0,   -0.085,
    0.0,   0.012,  0.095,
   -0.068, 0.018, -0.015,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

// Butterfly wing shape pivoted along the body centerline (x = 0)
export function createButterflyWingGeometry(
  side: -1 | 1,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  // Upper forewing curve
  shape.bezierCurveTo(
    side * 0.14, 0.22,
    side * 0.34, 0.18,
    side * 0.28, 0.02,
  );
  // Indentation to lower hindwing
  shape.bezierCurveTo(
    side * 0.22, -0.04,
    side * 0.24, -0.18,
    side * 0.11, -0.19,
  );
  shape.bezierCurveTo(
    side * 0.04, -0.18,
    side * 0.01, -0.08,
    0, -0.03,
  );
  const geo = new THREE.ShapeGeometry(shape, 8);
  // Rotate flat into XZ plane so forewings point forward (+Z) and wings extend along +/-X
  geo.rotateX(Math.PI / 2);
  return geo;
}

// Create a smooth closed 3D flight path for a butterfly
export function createButterflyCurve(
  offsetX: number,
  radiusX: number,
  radiusZ: number,
  baseY: number,
): THREE.CatmullRomCurve3 {
  const points: THREE.Vector3[] = [];
  const steps = 6;
  const phase = Math.random() * Math.PI * 2;
  for (let i = 0; i < steps; i++) {
    const a = phase + (i / steps) * Math.PI * 2;
    const figure8 = i % 2 === 0 ? 1.0 : 0.68;
    const px = offsetX + Math.cos(a) * radiusX * figure8;
    const py = baseY + Math.sin(a * 2 + phase) * 0.65;
    const pz = Math.sin(a) * radiusZ;
    points.push(new THREE.Vector3(px, py, pz));
  }
  return new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.55);
}
