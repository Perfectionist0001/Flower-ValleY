/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { TERRAIN_GLSL } from './terrain';

export interface GpuMeadowUniforms {
  uTime: { value: number };
  uPlayerPos: { value: THREE.Vector3 };
  uPlayerVel: { value: THREE.Vector3 };
  uWake0: { value: THREE.Vector4 };
  uWake1: { value: THREE.Vector4 };
  uWake2: { value: THREE.Vector4 };
  uWake3: { value: THREE.Vector4 };
  uShock: { value: THREE.Vector4 }; // x: originX, y: originZ, z: radius, w: strength
  uWindDir: { value: THREE.Vector2 };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uNightFactor: { value: number };
}

const SHARED_GLSL_HELPERS = /* glsl */ `
  uniform float uTime;
  uniform vec3 uPlayerPos;
  uniform vec3 uPlayerVel;
  uniform vec4 uWake0;
  uniform vec4 uWake1;
  uniform vec4 uWake2;
  uniform vec4 uWake3;
  uniform vec4 uShock;
  uniform vec2 uWindDir;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uNightFactor;

  ${TERRAIN_GLSL}

  // Analytical drifting overhead cloud shadow mask (0.62 = cloud shade, 1.0 = full direct sun)
  // Breaks up flat uniform CG lighting across hills, meadows, roses & paths (Ghost of Tsushima / RDR2 trick)
  float fvSampleCloudShadow(vec2 worldXZ) {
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

  // Coherent traveling spatial wind field sweeping visibly across hills, roses, ferns & grass
  vec2 fvSampleWindVec(float x, float z, float phase, float stiffness) {
    float proj = dot(vec2(x, z), uWindDir);
    float gustWave = sin(uTime * 0.62 - proj * 0.14) * 0.5 + 0.5;
    float gustBand = 0.045 + gustWave * gustWave * 0.145;
    float crossEddy = sin(uTime * 1.42 + phase + x * 0.32 - z * 0.28) * 0.068;
    float micro = sin(uTime * (2.25 + stiffness * 0.8) + phase * 1.9) * 0.028;
    float along = (gustBand + micro) / max(0.55, stiffness);
    vec2 perp = vec2(-uWindDir.y, uWindDir.x);
    return uWindDir * along + perp * (crossEddy / max(0.55, stiffness));
  }

  vec2 fvApplyWakePoint(vec2 worldXZ, vec4 wakePt, float radius, float pushScale, float phase, float springOsc) {
    if (wakePt.w < 0.01) return vec2(0.0);
    vec2 toPlant = worldXZ - wakePt.xz;
    float d = length(toPlant);
    if (d >= radius) return vec2(0.0);
    vec2 dir = d > 0.001 ? toPlant / d : vec2(1.0, 0.0);
    float falloff = 1.0 - smoothstep(0.12, radius, d);
    float osc = 1.0 + sin(uTime * 7.8 + phase * 2.3) * springOsc * (1.0 - wakePt.w * 0.5);
    return dir * (falloff * wakePt.w * pushScale * osc);
  }

  // Multi-point velocity-coupled foliage parting + trailing elastic wake + radial jump-landing shockwave
  vec2 fvSamplePlayerBend(vec2 worldXZ, float phase) {
    vec2 bend = vec2(0.0);

    vec2 toPlayer = worldXZ - uPlayerPos.xz;
    float d = length(toPlayer);
    if (d < 1.65 && uWake0.w > 0.01) {
      vec2 dir = d > 0.001 ? toPlayer / d : vec2(1.0, 0.0);
      float contact = (1.0 - smoothstep(0.12, 1.65, d)) * uWake0.w;
      float speed = length(uPlayerVel.xz);
      vec2 velPush = speed > 0.2 ? (uPlayerVel.xz / speed) * min(0.58, speed * 0.068) : vec2(0.0);
      bend += (dir * 0.88 + velPush) * contact;
    }

    bend += fvApplyWakePoint(worldXZ, uWake1, 1.38, 0.56, phase, 0.14);
    bend += fvApplyWakePoint(worldXZ, uWake2, 1.24, 0.36, phase, 0.22);
    bend += fvApplyWakePoint(worldXZ, uWake3, 1.12, 0.20, phase, 0.28);

    if (uShock.w > 0.01) {
      vec2 fromShock = worldXZ - uShock.xy;
      float sd = length(fromShock);
      float ringDist = abs(sd - uShock.z);
      if (ringDist < 1.45) {
        vec2 sDir = sd > 0.001 ? fromShock / sd : vec2(1.0, 0.0);
        float ring = (1.0 - smoothstep(0.0, 1.45, ringDist)) * uShock.w;
        bend += sDir * ring * 0.72;
      }
    }

    float mag = length(bend);
    if (mag > 1.12) bend = (bend / mag) * 1.12;
    return bend;
  }

  vec3 fvRotX(vec3 v, float a) {
    float c = cos(a), s = sin(a);
    return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
  }

  vec3 fvRotY(vec3 v, float a) {
    float c = cos(a), s = sin(a);
    return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
  }

  vec3 fvRotZ(vec3 v, float a) {
    float c = cos(a), s = sin(a);
    return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z);
  }
`;

// Reusable fragment-side cloud shadow + backlit subsurface scattering snippet
const FRAG_CLOUD_SSS_PARS = /* glsl */ `
  uniform float uTime;
  uniform vec2 uWindDir;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uNightFactor;

  float fvFragCloudShadow(vec2 worldXZ) {
    vec2 drift = uWindDir * (uTime * 1.45);
    vec2 p = (worldXZ - drift) * 0.032;
    float w1 = sin(p.x * 1.3 + sin(p.y * 0.9) * 0.85) * 0.5 + 0.5;
    float w2 = cos(p.y * 1.5 - p.x * 0.7 + cos(p.x * 1.1) * 0.6) * 0.5 + 0.5;
    float w3 = sin((p.x + p.y) * 2.15 + 1.4) * 0.5 + 0.5;
    float density = w1 * 0.45 + w2 * 0.35 + w3 * 0.2;
    float shade = smoothstep(0.42, 0.76, density);
    float dayWeight = 1.0 - smoothstep(0.25, 0.82, uNightFactor);
    return mix(1.0, 1.0 - shade * 0.42, dayWeight);
  }

  // Real cloud shadows tint cool sky-blue instead of neutral gray (blocked sun leaves blue skylight)
  vec3 fvCloudLightTint(vec2 worldXZ) {
    float c = fvFragCloudShadow(worldXZ);
    vec3 skyBounce = vec3(0.76, 0.87, 1.04);
    float shadowAmt = clamp((1.0 - c) * 2.1, 0.0, 1.0);
    return mix(vec3(1.0), skyBounce, shadowAmt) * c;
  }

  float fvHash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
`;

function bindSharedUniforms(
  shader: THREE.WebGLProgramParametersWithUniforms,
  uniforms: GpuMeadowUniforms,
): void {
  shader.uniforms.uTime = uniforms.uTime;
  shader.uniforms.uPlayerPos = uniforms.uPlayerPos;
  shader.uniforms.uPlayerVel = uniforms.uPlayerVel;
  shader.uniforms.uWake0 = uniforms.uWake0;
  shader.uniforms.uWake1 = uniforms.uWake1;
  shader.uniforms.uWake2 = uniforms.uWake2;
  shader.uniforms.uWake3 = uniforms.uWake3;
  shader.uniforms.uShock = uniforms.uShock;
  shader.uniforms.uWindDir = uniforms.uWindDir;
  shader.uniforms.uSunDir = uniforms.uSunDir;
  shader.uniforms.uSunColor = uniforms.uSunColor;
  shader.uniforms.uNightFactor = uniforms.uNightFactor;
}

// Endless rolling terrain with multi-scale soil/grass mixing + sweeping cloud shadows
export function patchTerrainMaterial(
  mat: THREE.MeshStandardMaterial,
  uniforms: GpuMeadowUniforms,
  cacheKey: string,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    bindSharedUniforms(shader, uniforms);

    shader.vertexShader =
      /* glsl */ `
      varying vec3 vTerrainWorldPos;
      ${SHARED_GLSL_HELPERS}
      ` + shader.vertexShader;

    if (shader.vertexShader.includes('#include <beginnormal_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        #include <beginnormal_vertex>
        float fvNx = position.x + uPlayerPos.x;
        float fvNz = -position.y + uPlayerPos.z;
        float fvEps = 0.45;
        float hL = fvEndlessHeight(fvNx - fvEps, fvNz);
        float hR = fvEndlessHeight(fvNx + fvEps, fvNz);
        float hD = fvEndlessHeight(fvNx, fvNz - fvEps);
        float hU = fvEndlessHeight(fvNx, fvNz + fvEps);
        vec3 wn = normalize(vec3(hL - hR, 2.0 * fvEps, hD - hU));
        objectNormal = vec3(wn.x, -wn.z, wn.y);
        `,
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      float fvWorldX = transformed.x + uPlayerPos.x;
      float fvWorldZ = -transformed.y + uPlayerPos.z;
      float fvH = fvEndlessHeight(fvWorldX, fvWorldZ);
      transformed.z += fvH;
      vTerrainWorldPos = vec3(fvWorldX, fvH, fvWorldZ);
      `,
    );

    shader.fragmentShader =
      /* glsl */ `
      varying vec3 vTerrainWorldPos;
      ${TERRAIN_GLSL}
      ${FRAG_CLOUD_SSS_PARS}
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
      vec2 fvUvNear = vTerrainWorldPos.xz * vec2(0.21, 0.21);
      vec2 fvUvFar = vTerrainWorldPos.xz * vec2(0.041, 0.041) + vec2(0.37, 0.71);
      vec3 texNear = texture2D( map, fvUvNear ).rgb;
      vec3 texFar = texture2D( map, fvUvFar ).rgb;
      diffuseColor.rgb *= mix(texNear, texFar, 0.36);

      // Macro damp hollow vs dry sunlit crest variation
      float macro = sin(vTerrainWorldPos.x * 0.075 + vTerrainWorldPos.z * 0.055) * 0.5 + 0.5;
      float microPatch = cos(vTerrainWorldPos.x * 0.24 - vTerrainWorldPos.z * 0.21) * 0.5 + 0.5;
      vec3 mossTint = vec3(0.82, 0.94, 0.74);
      vec3 warmGrassTint = vec3(1.06, 0.98, 0.76);
      diffuseColor.rgb *= mix(mossTint, warmGrassTint, macro * 0.55 + microPatch * 0.14);

      // Organic crushed-gravel soil bed along walkways with damp dark borders & pebbled micro-texture
      float fvPDist = fvPathDistance(vTerrainWorldPos.x, vTerrainWorldPos.z);
      float fvEdgeNoise = sin(vTerrainWorldPos.z * 0.75 + vTerrainWorldPos.x * 0.9) * 0.24
                        + cos(vTerrainWorldPos.x * 1.6 - vTerrainWorldPos.z * 1.3) * 0.11;
      float fvPathMask = 1.0 - smoothstep(0.0, 0.72 + max(-0.22, fvEdgeNoise), fvPDist);
      float pebbleFine = fvHash2(floor(vTerrainWorldPos.xz * 26.0)) * 0.16;
      float grit = 0.80 + pebbleFine + 0.18 * sin(vTerrainWorldPos.x * 11.2) * cos(vTerrainWorldPos.z * 12.1);
      vec3 fvSoilColor = vec3(0.23, 0.18, 0.125) * grit;
      // Rich dark damp loam margin right where turf meets the walkway
      float fvEdgeAO = 1.0 - smoothstep(0.0, 0.38, abs(fvPDist - 0.52)) * 0.22;
      float fvHillShade = mix(0.82, 1.05, clamp((vTerrainWorldPos.y + 1.8) / 4.2, 0.0, 1.0));
      // Subtle world-locked ground micro-grain contrast (eliminates sliding UV bump artifacts)
      float turfGrain = 0.92 + 0.16 * sin(vTerrainWorldPos.x * 5.8 + sin(vTerrainWorldPos.z * 4.7)) * cos(vTerrainWorldPos.z * 6.3);
      diffuseColor.rgb = mix(diffuseColor.rgb * fvHillShade * fvEdgeAO * turfGrain, fvSoilColor, fvPathMask * 0.84);

      // Moving cool sky-blue cloud shadows sweeping softly across meadow hills
      diffuseColor.rgb *= fvCloudLightTint(vTerrainWorldPos.xz);
      `,
    );

    if (shader.fragmentShader.includes('#include <normal_fragment_maps>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        // World-locked micro-normal relief so soil/turf texture stays anchored as you walk
        float mnX = cos(vTerrainWorldPos.x * 14.5 + vTerrainWorldPos.z * 3.1) * 0.065
                  + cos(vTerrainWorldPos.x * 32.0 - vTerrainWorldPos.z * 19.0) * 0.032;
        float mnZ = sin(vTerrainWorldPos.z * 15.2 - vTerrainWorldPos.x * 4.3) * 0.065
                  + sin(vTerrainWorldPos.z * 29.0 + vTerrainWorldPos.x * 21.0) * 0.032;
        normal = normalize(normal + vec3(mnX, mnZ, 0.0));
        `,
      );
    }
  };
}

// GPU endless wrap + coherent wind gust bend + velocity wake + arc-length drop + cloud shadows
export function patchFlowerStemMaterial(
  mat: THREE.Material,
  uniforms: GpuMeadowUniforms,
  cacheKey: string,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    bindSharedUniforms(shader, uniforms);

    shader.vertexShader =
      /* glsl */ `
      attribute vec2 aBasePos;
      attribute float aPhase;
      attribute float aStemHeight;
      varying vec2 vStemWorldXZ;
      varying float vStemH;
      ${SHARED_GLSL_HELPERS}
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec2 fvWPos = fvWrapXZ(aBasePos, uPlayerPos.xz, FV_TILE);
      float fvGroundY = fvEndlessHeight(fvWPos.x, fvWPos.y);
      float fvStiff = clamp(1.35 / max(0.55, aStemHeight), 0.72, 1.35);
      vec2 fvWind = fvSampleWindVec(fvWPos.x, fvWPos.y, aPhase, fvStiff);
      vec2 fvPush = fvSamplePlayerBend(fvWPos, aPhase);
      float fvH = clamp(position.y, 0.0, 1.0);
      float fvBend = fvH * fvH;

      vec2 fvDisp = fvWind * aStemHeight + fvPush * aStemHeight * 0.88;
      float fvLen = length(fvDisp);
      float fvDropY = min(aStemHeight * 0.68, (fvLen * fvLen) / max(0.2, 2.0 * aStemHeight)) * fvBend;

      transformed.y = transformed.y * aStemHeight - fvDropY + fvGroundY;
      transformed.x += fvWPos.x + fvDisp.x * fvBend;
      transformed.z += fvWPos.y + fvDisp.y * fvBend;
      vStemWorldXZ = vec2(transformed.x, transformed.z);
      vStemH = fvH;
      `,
    );

    if (shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader =
        /* glsl */ `
        varying vec2 vStemWorldXZ;
        varying float vStemH;
        ${FRAG_CLOUD_SSS_PARS}
        ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        // Strong ground contact AO at the stem root + cool blue overhead cloud shadows
        float rootAO = mix(0.42, 1.0, smoothstep(0.0, 0.48, vStemH));
        diffuseColor.rgb *= rootAO * fvCloudLightTint(vStemWorldXZ);
        `,
      );
    }
  };
}

// GPU endless wrap + tip-matched bend + backlit petal subsurface scattering (SSS) + cloud shadows
export function patchFlowerHeadMaterial(
  mat: THREE.Material,
  uniforms: GpuMeadowUniforms,
  cacheKey: string,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    bindSharedUniforms(shader, uniforms);

    shader.vertexShader =
      /* glsl */ `
      attribute vec2 aBasePos;
      attribute float aPhase;
      attribute float aStemHeight;
      attribute vec2 aHeadParams; // x: rotY, y: uniform scale
      attribute vec3 aPartColor;
      attribute float aColorMix;  // 0 = pure part color (center/calyx), 1 = tint with aInstanceTint
      attribute vec3 aInstanceTint;
      varying float vFvColorMix;
      varying vec3 vFvBaseColor;
      varying vec3 vFvInstanceTint;
      varying vec3 vHeadWorldPos;
      ${SHARED_GLSL_HELPERS}
      ` + shader.vertexShader;

    if (shader.vertexShader.includes('#include <beginnormal_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        #include <beginnormal_vertex>
        vec2 fvNWPos = fvWrapXZ(aBasePos, uPlayerPos.xz, FV_TILE);
        float fvNStiff = clamp(1.35 / max(0.55, aStemHeight), 0.72, 1.35);
        vec2 fvNWind = fvSampleWindVec(fvNWPos.x, fvNWPos.y, aPhase, fvNStiff);
        vec2 fvNPush = fvSamplePlayerBend(fvNWPos, aPhase);
        float fvNTiltX = fvNWind.y + fvNPush.y * 0.88;
        float fvNTiltZ = -fvNWind.x - fvNPush.x * 0.88;
        objectNormal = fvRotY(objectNormal, aHeadParams.x);
        objectNormal = fvRotZ(objectNormal, fvNTiltZ);
        objectNormal = fvRotX(objectNormal, fvNTiltX);
        `,
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vFvColorMix = aColorMix;
      vFvBaseColor = aPartColor;
      vFvInstanceTint = aInstanceTint;

      vec2 fvWPos = fvWrapXZ(aBasePos, uPlayerPos.xz, FV_TILE);
      float fvGroundY = fvEndlessHeight(fvWPos.x, fvWPos.y);
      float fvStiff = clamp(1.35 / max(0.55, aStemHeight), 0.72, 1.35);
      vec2 fvWind = fvSampleWindVec(fvWPos.x, fvWPos.y, aPhase, fvStiff);
      vec2 fvPush = fvSamplePlayerBend(fvWPos, aPhase);
      vec2 fvDisp = fvWind * aStemHeight + fvPush * aStemHeight * 0.88;
      float fvLen = length(fvDisp);
      float fvDropY = min(aStemHeight * 0.68, (fvLen * fvLen) / max(0.2, 2.0 * aStemHeight));

      float fvTipX = fvWPos.x + fvDisp.x;
      float fvTipZ = fvWPos.y + fvDisp.y;
      float fvTipY = fvGroundY + aStemHeight - fvDropY;

      vec3 fvP = transformed * aHeadParams.y;
      fvP = fvRotY(fvP, aHeadParams.x);
      fvP = fvRotZ(fvP, -fvWind.x - fvPush.x * 0.88);
      fvP = fvRotX(fvP, fvWind.y + fvPush.y * 0.88);
      transformed = fvP + vec3(fvTipX, fvTipY, fvTipZ);
      vHeadWorldPos = transformed;
      `,
    );

    if (shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader =
        /* glsl */ `
        varying float vFvColorMix;
        varying vec3 vFvBaseColor;
        varying vec3 vFvInstanceTint;
        varying vec3 vHeadWorldPos;
        ${FRAG_CLOUD_SSS_PARS}
        ` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec3 basePetal = mix(vFvBaseColor, vFvBaseColor * vFvInstanceTint, vFvColorMix);
        // Subtle inner-cup AO & cool blue cloud shadows give rose spirals real sculptural depth
        float petalGrad = mix(0.88, 1.08, clamp(vHeadWorldPos.y * 0.12 + 0.55, 0.0, 1.0));
        diffuseColor.rgb = basePetal * petalGrad * fvCloudLightTint(vHeadWorldPos.xz);
        `,
      );

      // Warm backlit petal subsurface scattering + delicate velvety Fresnel rim sheen
      if (shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          vec3 fvCamToVert = normalize(vHeadWorldPos - cameraPosition);
          float backLight = pow(clamp(dot(fvCamToVert, normalize(uSunDir)), 0.0, 1.0), 2.4);
          float fresnelRim = pow(1.0 - abs(dot(normalize(vNormal), -fvCamToVert)), 3.0);
          float dayGlow = (1.0 - smoothstep(0.28, 0.82, uNightFactor));
          float sssCloud = fvFragCloudShadow(vHeadWorldPos.xz);
          float sssAmt = (backLight * 0.48 + fresnelRim * 0.14) * vFvColorMix * dayGlow * sssCloud;
          totalEmissiveRadiance += diffuseColor.rgb * uSunColor * sssAmt;
          `,
        );
      }
    }
  };
}

// GPU endless wrap + hemisphere upward-biased normals + root contact AO + backlit golden-green SSS
export function patchGrassMaterial(
  mat: THREE.Material,
  uniforms: GpuMeadowUniforms,
  cacheKey: string,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    bindSharedUniforms(shader, uniforms);

    shader.vertexShader =
      /* glsl */ `
      attribute vec2 aBasePos;
      attribute float aPhase;
      attribute vec3 aGrassParams; // x: widthScale, y: height, z: rotY
      varying vec3 vGrassWorldPos;
      varying float vGrassH;
      ${SHARED_GLSL_HELPERS}
      ` + shader.vertexShader;

    if (shader.vertexShader.includes('#include <beginnormal_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        #include <beginnormal_vertex>
        // Ghost of Tsushima hemisphere-biased upward normal: prevents harsh black backside blades
        vec3 rotN = fvRotY(objectNormal, aGrassParams.z);
        objectNormal = normalize(mix(rotN, vec3(0.0, 1.0, 0.0), 0.68));
        `,
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec2 fvWPos = fvWrapXZ(aBasePos, uPlayerPos.xz, FV_TILE);
      float fvGroundY = fvEndlessHeight(fvWPos.x, fvWPos.y);
      float fvH = clamp(position.y, 0.0, 1.0);
      float fvBend = fvH * fvH;
      vec2 fvWind = fvSampleWindVec(fvWPos.x, fvWPos.y, aPhase, 0.65);
      vec2 fvPush = fvSamplePlayerBend(fvWPos, aPhase);
      vec2 fvDisp = fvWind * aGrassParams.y * 1.15 + fvPush * aGrassParams.y * 0.96;
      float fvDrop = min(aGrassParams.y * 0.56, dot(fvDisp, fvDisp) * 0.44) * fvBend;

      vec3 fvP = vec3(transformed.x * aGrassParams.x, transformed.y * aGrassParams.y, transformed.z * aGrassParams.x);
      fvP = fvRotY(fvP, aGrassParams.z);
      fvP.x += fvWPos.x + fvDisp.x * fvBend;
      fvP.z += fvWPos.y + fvDisp.y * fvBend;
      fvP.y += fvGroundY - fvDrop;
      transformed = fvP;
      vGrassWorldPos = fvP;
      vGrassH = fvH;
      `,
    );

    if (shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader =
        /* glsl */ `
        varying vec3 vGrassWorldPos;
        varying float vGrassH;
        ${FRAG_CLOUD_SSS_PARS}
        ` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        // Strong root Contact AO anchors grass blades directly into soil + cool blue cloud shadows
        float rootAO = mix(0.36, 1.08, smoothstep(0.0, 0.78, vGrassH));
        // Subtle macro warmth along hilltops matching the terrain shader
        float macro = sin(vGrassWorldPos.x * 0.075 + vGrassWorldPos.z * 0.055) * 0.5 + 0.5;
        vec3 tipWarmth = mix(vec3(0.94, 1.0, 0.90), vec3(1.14, 1.06, 0.74), vGrassH * macro * 0.52);
        diffuseColor.rgb *= rootAO * fvCloudLightTint(vGrassWorldPos.xz) * tipWarmth;
        `,
      );

      if (shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          vec3 fvGCam = normalize(vGrassWorldPos - cameraPosition);
          float gBack = pow(clamp(dot(fvGCam, normalize(uSunDir)), 0.0, 1.0), 2.8);
          float gDay = 1.0 - smoothstep(0.28, 0.8, uNightFactor);
          float gCloud = fvFragCloudShadow(vGrassWorldPos.xz);
          vec3 sssTint = mix(diffuseColor.rgb, vec3(0.90, 0.98, 0.36), 0.48);
          // Delicate sunlit dew sheen glint across blade tips
          vec3 dewHalf = normalize(normalize(uSunDir) - fvGCam);
          float dewGlint = pow(max(dot(vec3(0.0, 1.0, 0.0), dewHalf), 0.0), 42.0) * smoothstep(0.62, 1.0, vGrassH) * 0.24;
          totalEmissiveRadiance += sssTint * uSunColor * (gBack * vGrassH * 0.40 * gDay * gCloud);
          totalEmissiveRadiance += uSunColor * (dewGlint * gDay * gCloud);
          `,
        );
      }
    }
  };
}

// GPU endless wrap + upward-biased normals + root AO + sunlit translucency for woodland ferns
export function patchFernMaterial(
  mat: THREE.Material,
  uniforms: GpuMeadowUniforms,
  cacheKey: string,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    bindSharedUniforms(shader, uniforms);

    shader.vertexShader =
      /* glsl */ `
      attribute vec2 aBasePos;
      attribute float aPhase;
      attribute vec2 aFernParams; // x: scale, y: rotY
      varying vec3 vFernWorldPos;
      varying float vFernRad;
      ${SHARED_GLSL_HELPERS}
      ` + shader.vertexShader;

    if (shader.vertexShader.includes('#include <beginnormal_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        #include <beginnormal_vertex>
        vec3 rotN = fvRotY(objectNormal, aFernParams.y);
        objectNormal = normalize(mix(rotN, vec3(0.0, 1.0, 0.0), 0.42));
        `,
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec2 fvWPos = fvWrapXZ(aBasePos, uPlayerPos.xz, FV_TILE);
      float fvGroundY = fvEndlessHeight(fvWPos.x, fvWPos.y);
      float fvRad = clamp(length(position.xz), 0.0, 1.0);
      float fvFlex = fvRad * fvRad;
      vec2 fvWind = fvSampleWindVec(fvWPos.x, fvWPos.y, aPhase, 1.15);
      vec2 fvPush = fvSamplePlayerBend(fvWPos, aPhase);
      vec2 fvDisp = (fvWind * 0.55 + fvPush * 0.62) * aFernParams.x;

      vec3 fvP = transformed * aFernParams.x;
      fvP = fvRotY(fvP, aFernParams.y);
      fvP.x += fvWPos.x + fvDisp.x * fvFlex;
      fvP.z += fvWPos.y + fvDisp.y * fvFlex;
      fvP.y += fvGroundY - min(0.24 * aFernParams.x, dot(fvDisp, fvDisp) * 0.35) * fvFlex;
      transformed = fvP;
      vFernWorldPos = fvP;
      vFernRad = fvRad;
      `,
    );

    if (shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader =
        /* glsl */ `
        varying vec3 vFernWorldPos;
        varying float vFernRad;
        ${FRAG_CLOUD_SSS_PARS}
        ` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        float fAO = mix(0.38, 1.06, smoothstep(0.0, 0.72, vFernRad));
        diffuseColor.rgb *= fAO * fvCloudLightTint(vFernWorldPos.xz);
        `,
      );

      if (shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          vec3 fvFCam = normalize(vFernWorldPos - cameraPosition);
          float fBack = pow(clamp(dot(fvFCam, normalize(uSunDir)), 0.0, 1.0), 2.5);
          float fDay = 1.0 - smoothstep(0.28, 0.8, uNightFactor);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.92, 1.0, 0.55) * uSunColor * (fBack * vFernRad * 0.38 * fDay * fvFragCloudShadow(vFernWorldPos.xz));
          `,
        );
      }
    }
  };
}

// GPU endless X/Z wrap + gravity fall + coherent wind-direction drift for rose & wildflower petals
export function patchPetalMaterial(
  mat: THREE.Material,
  uniforms: GpuMeadowUniforms,
  cacheKey: string,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    bindSharedUniforms(shader, uniforms);

    shader.vertexShader =
      /* glsl */ `
      attribute vec4 aPetalSeed; // x: x0, y: z0, z: fallSpeed, w: phase
      attribute vec4 aPetalSpin; // xyz: angular speeds, w: scale
      attribute vec3 aInstanceTint;
      varying vec3 vFvInstanceTint;
      ${SHARED_GLSL_HELPERS}
      ` + shader.vertexShader;

    if (shader.vertexShader.includes('#include <beginnormal_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        #include <beginnormal_vertex>
        objectNormal = fvRotX(objectNormal, uTime * aPetalSpin.x + aPetalSeed.w);
        objectNormal = fvRotY(objectNormal, uTime * aPetalSpin.y + aPetalSeed.w * 0.7);
        objectNormal = fvRotZ(objectNormal, uTime * aPetalSpin.z + aPetalSeed.w * 1.3);
        `,
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vFvInstanceTint = aInstanceTint;
      float fvCycle = fract(aPetalSeed.w * 0.13 + uTime * aPetalSeed.z * 0.085);
      vec2 fvWindFlow = uWindDir * (uTime * (0.95 + aPetalSeed.z * 0.45));
      float fvFlutterX = sin(uTime * 0.65 + aPetalSeed.w) * 1.35 + sin(uTime * 1.45 + aPetalSeed.w * 2.1) * 0.45;
      float fvFlutterZ = cos(uTime * 0.55 + aPetalSeed.w * 1.1) * 1.35;
      vec2 fvWPos = fvWrapXZ(vec2(aPetalSeed.x + fvFlutterX, aPetalSeed.y + fvFlutterZ) + fvWindFlow, uPlayerPos.xz, 58.0);
      float fvGroundY = fvEndlessHeight(fvWPos.x, fvWPos.y);
      float fvY = fvGroundY + mix(11.0, -0.04, fvCycle);

      vec3 fvP = transformed * aPetalSpin.w;
      fvP = fvRotX(fvP, uTime * aPetalSpin.x + aPetalSeed.w);
      fvP = fvRotY(fvP, uTime * aPetalSpin.y + aPetalSeed.w * 0.7);
      fvP = fvRotZ(fvP, uTime * aPetalSpin.z + aPetalSeed.w * 1.3);
      transformed = fvP + vec3(fvWPos.x, fvY, fvWPos.y);
      `,
    );

    if (shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader =
        /* glsl */ `
        varying vec3 vFvInstanceTint;
        ` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        diffuseColor.rgb *= vFvInstanceTint;
        `,
      );
    }
  };
}

// GPU endless X/Z wrap + figure-8 flight path + rotated normals + sine wing flap for butterflies
export function patchButterflyMaterial(
  mat: THREE.Material,
  uniforms: GpuMeadowUniforms,
  cacheKey: string,
  isWing: boolean,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    bindSharedUniforms(shader, uniforms);

    shader.vertexShader =
      /* glsl */ `
      attribute vec4 aPathParams; // x: centerX, y: baseY, z: centerZ, w: speed
      attribute vec4 aFlightParams; // x: radiusX, y: radiusZ, z: phase, w: scale
      attribute float aFlapSpeed;
      ${isWing ? 'attribute vec3 aInstanceTint;\nvarying vec3 vFvInstanceTint;' : ''}
      ${SHARED_GLSL_HELPERS}
      ` + shader.vertexShader;

    if (shader.vertexShader.includes('#include <beginnormal_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        #include <beginnormal_vertex>
        float fvNA = aFlightParams.z + uTime * aPathParams.w;
        float fvNVx = -sin(fvNA) * aFlightParams.x;
        float fvNVz = cos(fvNA) * aFlightParams.y + cos(fvNA * 2.0) * 2.2;
        objectNormal = fvRotY(objectNormal, atan(fvNVx, fvNVz));
        `,
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      ${isWing ? 'vFvInstanceTint = aInstanceTint;' : ''}
      float fvA = aFlightParams.z + uTime * aPathParams.w;
      vec2 fvBaseW = fvWrapXZ(vec2(aPathParams.x, aPathParams.z), uPlayerPos.xz, 56.0);
      float fvX = fvBaseW.x + cos(fvA) * aFlightParams.x;
      float fvZ = fvBaseW.y + sin(fvA) * aFlightParams.y + sin(fvA * 2.0) * 1.1;
      float fvY = fvEndlessHeight(fvX, fvZ) + aPathParams.y + sin(fvA * 2.0 + aFlightParams.z) * 0.55;

      float fvVx = -sin(fvA) * aFlightParams.x;
      float fvVz = cos(fvA) * aFlightParams.y + cos(fvA * 2.0) * 2.2;
      float fvYaw = atan(fvVx, fvVz);

      vec3 fvP = transformed * aFlightParams.w;
      ${
        isWing
          ? /* glsl */ `
        float fvFlap = sin(uTime * aFlapSpeed + aFlightParams.z);
        float fvWingScale = 0.22 + 0.78 * abs(fvFlap);
        fvP.x *= fvWingScale;
        fvP.y += abs(fvP.x) * fvFlap * 0.35;
      `
          : ''
      }
      fvP = fvRotY(fvP, fvYaw);
      transformed = fvP + vec3(fvX, fvY, fvZ);
      `,
    );

    if (isWing && shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader =
        /* glsl */ `
        varying vec3 vFvInstanceTint;
        ` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        diffuseColor.rgb *= vFvInstanceTint;
        `,
      );
    }
  };
}

// GPU warm glowing drifting fireflies appearing smoothly at dusk & night
export function createFirefliesMesh(
  count: number,
  uniforms: GpuMeadowUniforms,
): THREE.InstancedMesh {
  const geo = new THREE.SphereGeometry(0.032, 6, 5);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    seeds[i * 4] = (Math.random() * 2 - 1) * 32;
    seeds[i * 4 + 1] = 0.5 + Math.random() * 2.9;
    seeds[i * 4 + 2] = (Math.random() * 2 - 1) * 32;
    seeds[i * 4 + 3] = Math.random() * Math.PI * 2;
  }
  geo.setAttribute('aFireflySeed', new THREE.InstancedBufferAttribute(seeds, 4));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: uniforms.uTime,
      uPlayerPos: uniforms.uPlayerPos,
      uNightFactor: uniforms.uNightFactor,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPlayerPos;
      attribute vec4 aFireflySeed;
      varying float vPulse;
      ${TERRAIN_GLSL}
      void main() {
        float t = uTime * 0.65 + aFireflySeed.w;
        vec2 base = fvWrapXZ(aFireflySeed.xz + vec2(sin(t) * 1.4, cos(t * 0.85) * 1.4), uPlayerPos.xz, 64.0);
        float gy = fvEndlessHeight(base.x, base.y);
        float py = gy + aFireflySeed.y + sin(t * 1.35 + aFireflySeed.w) * 0.45;
        vPulse = smoothstep(0.18, 0.96, sin(uTime * 2.1 + aFireflySeed.w * 3.7) * 0.5 + 0.5);
        vec3 wp = position * (0.6 + vPulse * 0.6) + vec3(base.x, py, base.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNightFactor;
      varying float vPulse;
      void main() {
        float alpha = smoothstep(0.22, 0.78, uNightFactor) * vPulse;
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(0.72, 0.62, 0.22), vec3(0.95, 0.84, 0.38), vPulse);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  const id = new THREE.Matrix4();
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, id);
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}
