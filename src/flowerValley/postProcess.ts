/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

// Subtle natural vignette & gentle filmic color grading (never blows out highlights)
export const GradeVignetteShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSharpen: { value: 0.22 },
    uVignetteDarkness: { value: 0.16 },
    uVignetteStart: { value: 0.56 },
    uVignetteEnd: { value: 1.24 },
    uContrast: { value: 1.09 },
    uSaturation: { value: 1.07 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uSharpen;
    uniform float uVignetteDarkness;
    uniform float uVignetteStart;
    uniform float uVignetteEnd;
    uniform float uContrast;
    uniform float uSaturation;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec2 stepUv = 1.0 / max(uResolution, vec2(1.0));
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, stepUv.y)).rgb;
      vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, stepUv.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(stepUv.x, 0.0)).rgb;
      vec3 w = texture2D(tDiffuse, vUv - vec2(stepUv.x, 0.0)).rgb;
      vec3 blur = (n + s + e + w) * 0.25;
      // Gentle optical clarity sharpening (clamped to avoid halos around bright sky edges)
      vec3 col = clamp(texel.rgb + (texel.rgb - blur) * uSharpen, 0.0, 2.0);

      // Subtle cool sky shadows / warm golden highlights split-toning
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.95, 0.985, 1.04);
      vec3 highlightTint = vec3(1.03, 1.008, 0.96);
      col *= mix(shadowTint, highlightTint, smoothstep(0.10, 0.84, luma));

      // Gentle contrast & saturation around natural mid-gray
      col = max((col - 0.18) * uContrast + 0.18, 0.0);
      float newLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(newLuma), col, uSaturation);

      // Soft radial vignette framing the valley path
      float dist = length((vUv - 0.5) * 1.45);
      float vig = 1.0 - smoothstep(uVignetteStart, uVignetteEnd, dist) * uVignetteDarkness;
      col *= vig;

      gl_FragColor = vec4(col, texel.a);
    }
  `,
};
