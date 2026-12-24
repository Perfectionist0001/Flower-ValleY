/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export const CYCLE_DURATION = 180;
export const INITIAL_CYCLE_TIME = 31; // Golden mid-morning raking sun (~0.172) for sculpted shadows

export interface AtmosphereState {
  phaseLabel: 'Dawn' | 'Noon' | 'Dusk' | 'Night';
  clockText: string;
  isDark: boolean;
}

interface Keyframe {
  t: number;
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  fog: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  dirColor: THREE.Color;
  dirIntensity: number;
  groundColor: THREE.Color;
  ridgeNear: THREE.Color;
  ridgeFar: THREE.Color;
  cloudLight: THREE.Color;
  cloudShadow: THREE.Color;
  nightFactor: number;
}

const KEYFRAMES: Keyframe[] = [
  // Dawn
  {
    t: 0.0,
    skyTop: new THREE.Color(0x3a5b99),
    skyHorizon: new THREE.Color(0xdc9470),
    fog: new THREE.Color(0xc48b74),
    hemiSky: new THREE.Color(0xe6bfa8),
    hemiGround: new THREE.Color(0x2e3c20),
    hemiIntensity: 0.56,
    dirColor: new THREE.Color(0xffbe80),
    dirIntensity: 1.35,
    groundColor: new THREE.Color(0x909f74),
    ridgeNear: new THREE.Color(0x4b556b),
    ridgeFar: new THREE.Color(0x7e7a8c),
    cloudLight: new THREE.Color(0xffdfc4),
    cloudShadow: new THREE.Color(0x7c7b96),
    nightFactor: 0.15,
  },
  // Sunlit Morning / Day (strong warm key light against cool azure sky shadows)
  {
    t: 0.25,
    skyTop: new THREE.Color(0x1f559e),
    skyHorizon: new THREE.Color(0xa6cde8),
    fog: new THREE.Color(0x98c1de),
    hemiSky: new THREE.Color(0xaad0f0),
    hemiGround: new THREE.Color(0x2d401e),
    hemiIntensity: 0.62,
    dirColor: new THREE.Color(0xfff0ce),
    dirIntensity: 1.92,
    groundColor: new THREE.Color(0xffffff),
    ridgeNear: new THREE.Color(0x3a5a4a),
    ridgeFar: new THREE.Color(0x6c8ca4),
    cloudLight: new THREE.Color(0xfffcf4),
    cloudShadow: new THREE.Color(0x7c97b8),
    nightFactor: 0.0,
  },
  // Dusk
  {
    t: 0.5,
    skyTop: new THREE.Color(0x20244d),
    skyHorizon: new THREE.Color(0xc9694a),
    fog: new THREE.Color(0x9d5c52),
    hemiSky: new THREE.Color(0xd69076),
    hemiGround: new THREE.Color(0x252d1a),
    hemiIntensity: 0.46,
    dirColor: new THREE.Color(0xff9156),
    dirIntensity: 1.28,
    groundColor: new THREE.Color(0x82775f),
    ridgeNear: new THREE.Color(0x34354c),
    ridgeFar: new THREE.Color(0x5c4e64),
    cloudLight: new THREE.Color(0xffb58a),
    cloudShadow: new THREE.Color(0x504666),
    nightFactor: 0.42,
  },
  // Night
  {
    t: 0.75,
    skyTop: new THREE.Color(0x040814),
    skyHorizon: new THREE.Color(0x101d36),
    fog: new THREE.Color(0x0c162b),
    hemiSky: new THREE.Color(0x526b9c),
    hemiGround: new THREE.Color(0x0f1811),
    hemiIntensity: 0.36,
    dirColor: new THREE.Color(0xaac3ec),
    dirIntensity: 0.78,
    groundColor: new THREE.Color(0x3f5048),
    ridgeNear: new THREE.Color(0x10192b),
    ridgeFar: new THREE.Color(0x16223a),
    cloudLight: new THREE.Color(0x415273),
    cloudShadow: new THREE.Color(0x0d1526),
    nightFactor: 1.0,
  },
];

function smoothstep01(x: number): number {
  return x * x * (3 - 2 * x);
}

export function createRadialGlowTexture(
  innerHex: string,
  midHex: string,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.06,
      size / 2,
      size / 2,
      size * 0.5,
    );
    grad.addColorStop(0, innerHex);
    grad.addColorStop(0.32, midHex);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Detailed subtle lunar crater texture so the moon feels real at night
function createMoonTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#dde6f5';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 65; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 4 + Math.random() * 26;
      ctx.fillStyle =
        Math.random() < 0.6
          ? 'rgba(138, 152, 178, 0.24)'
          : 'rgba(248, 250, 255, 0.18)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface SkyRig {
  dome: THREE.Mesh;
  domeGeo: THREE.SphereGeometry;
  domeMat: THREE.ShaderMaterial;
  sunGroup: THREE.Group;
  sunDiscGeo: THREE.SphereGeometry;
  sunDiscMat: THREE.MeshBasicMaterial;
  sunHaloMat: THREE.SpriteMaterial;
  sunHaloTex: THREE.CanvasTexture;
  moonGroup: THREE.Group;
  moonDiscGeo: THREE.SphereGeometry;
  moonDiscMat: THREE.MeshBasicMaterial;
  moonTex: THREE.CanvasTexture;
  moonHaloMat: THREE.SpriteMaterial;
  moonHaloTex: THREE.CanvasTexture;
  dispose: () => void;
}

export function createSkyRig(
  applyDirectEncoding: boolean,
  isMobile = false,
): SkyRig {
  const domeGeo = new THREE.SphereGeometry(
    260,
    isMobile ? 24 : 40,
    isMobile ? 16 : 24,
  );
  const fbmOctaves = isMobile ? 4 : 5;
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color(0x255fa8) },
      uHorizonColor: { value: new THREE.Color(0x9dc9e8) },
      uCloudLight: { value: new THREE.Color(0xfaf8f2) },
      uCloudShadow: { value: new THREE.Color(0x8fa9c2) },
      uSunDir: { value: new THREE.Vector3(0, 0.37, -0.93) },
      uSunGlowColor: { value: new THREE.Color(0xffe1ad) },
      uSunGlowStrength: { value: 0.26 },
      uNightFactor: { value: 0.0 },
      uApplyEncoding: { value: applyDirectEncoding ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vSkyDir;
      void main() {
        vSkyDir = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uCloudLight;
      uniform vec3 uCloudShadow;
      uniform vec3 uSunDir;
      uniform vec3 uSunGlowColor;
      uniform float uSunGlowStrength;
      uniform float uNightFactor;
      uniform float uApplyEncoding;
      varying vec3 vSkyDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < ${fbmOctaves}; i++) {
          v += amp * noise(p);
          p = rot * p * 2.06 + vec2(13.1, 7.7);
          amp *= 0.49;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vSkyDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.54));

        // Atmospheric sun scattering halo
        vec3 sunD = normalize(uSunDir);
        float sunDot = max(dot(dir, sunD), 0.0);
        float halo = pow(sunDot, 10.0) * 0.38 + pow(sunDot, 88.0) * 0.62;
        col += uSunGlowColor * halo * uSunGlowStrength;

        // Twinkling realistic starfield at night (subtle color temperature variation)
        if (uNightFactor > 0.02 && dir.y > 0.04) {
          vec2 starUv = dir.xz / (dir.y + 0.14) * 58.0;
          vec2 cell = floor(starUv);
          vec2 f = fract(starUv) - 0.5;
          float rnd = hash21(cell);
          if (rnd > 0.968) {
            float d = length(f);
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + rnd * 90.0);
            float star = smoothstep(0.18, 0.02, d) * twinkle;
            vec3 starTint = mix(vec3(0.78, 0.86, 1.0), vec3(1.0, 0.92, 0.78), hash21(cell + 7.3));
            float horizonFade = smoothstep(0.04, 0.34, dir.y);
            col += starTint * star * uNightFactor * horizonFade * 1.15;
          }
        }

        // Rayleigh atmospheric scattering band near horizon (authentic outdoor aerial perspective)
        float horizonGlow = pow(1.0 - h, 4.2);
        vec3 scatterTint = mix(uHorizonColor, uSunGlowColor, clamp(sunDot * 0.42 + 0.08, 0.0, 0.5));
        col = mix(col, scatterTint, horizonGlow * mix(0.45, 0.16, uNightFactor));

        // Layered volumetric-feel cumulus clouds with cool shaded undersides & sunlit silver linings
        if (dir.y > 0.015) {
          vec2 cloudUv = dir.xz / (dir.y + 0.17) * 1.48 + vec2(uTime * 0.01, uTime * 0.005);
          float c1 = fbm(cloudUv);
          float c2 = fbm(cloudUv * 2.35 - vec2(uTime * 0.007, 0.0));
          float density = smoothstep(0.45, 0.77, c1 * 0.76 + c2 * 0.30);
          float litShift = fbm(cloudUv + sunD.xz * 0.11);
          float selfLit = clamp(0.42 + (c1 - litShift) * 3.4 + sunDot * 0.44, 0.0, 1.0);
          float underShade = smoothstep(0.08, 0.48, dir.y);
          vec3 cloudCol = mix(uCloudShadow * mix(0.86, 1.0, underShade), uCloudLight, selfLit);
          float silverRim = (1.0 - smoothstep(0.0, 0.46, density)) * density * pow(sunDot, 4.5) * (1.0 - uNightFactor);
          cloudCol += uSunGlowColor * silverRim * 1.55;
          float fade = smoothstep(0.015, 0.24, dir.y) * smoothstep(0.99, 0.52, dir.y);
          float cloudAlpha = density * fade * mix(0.80, 0.44, uNightFactor);
          col = mix(col, cloudCol, cloudAlpha);
        }

        gl_FragColor = vec4(col, 1.0);
        if (uApplyEncoding > 0.5) {
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      }
    `,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;

  const sunGroup = new THREE.Group();
  const sunDiscGeo = new THREE.SphereGeometry(6.0, 20, 16);
  const sunDiscMat = new THREE.MeshBasicMaterial({
    color: 0xffedd0,
    fog: false,
  });
  sunGroup.add(new THREE.Mesh(sunDiscGeo, sunDiscMat));

  const sunHaloTex = createRadialGlowTexture(
    'rgba(255, 232, 178, 0.62)',
    'rgba(255, 200, 118, 0.2)',
  );
  const sunHaloMat = new THREE.SpriteMaterial({
    map: sunHaloTex,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const sunHalo = new THREE.Sprite(sunHaloMat);
  sunHalo.scale.set(36, 36, 1);
  sunGroup.add(sunHalo);

  const moonGroup = new THREE.Group();
  const moonDiscGeo = new THREE.SphereGeometry(5.2, 24, 18);
  const moonTex = createMoonTexture();
  const moonDiscMat = new THREE.MeshBasicMaterial({
    color: 0xe6eeff,
    map: moonTex,
    fog: false,
  });
  moonGroup.add(new THREE.Mesh(moonDiscGeo, moonDiscMat));

  const moonHaloTex = createRadialGlowTexture(
    'rgba(210, 224, 250, 0.45)',
    'rgba(120, 155, 215, 0.14)',
  );
  const moonHaloMat = new THREE.SpriteMaterial({
    map: moonHaloTex,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const moonHalo = new THREE.Sprite(moonHaloMat);
  moonHalo.scale.set(24, 24, 1);
  moonGroup.add(moonHalo);

  return {
    dome,
    domeGeo,
    domeMat,
    sunGroup,
    sunDiscGeo,
    sunDiscMat,
    sunHaloMat,
    sunHaloTex,
    moonGroup,
    moonDiscGeo,
    moonDiscMat,
    moonTex,
    moonHaloMat,
    moonHaloTex,
    dispose: () => {
      domeGeo.dispose();
      domeMat.dispose();
      sunDiscGeo.dispose();
      sunDiscMat.dispose();
      sunHaloMat.dispose();
      sunHaloTex.dispose();
      moonDiscGeo.dispose();
      moonDiscMat.dispose();
      moonTex.dispose();
      moonHaloMat.dispose();
      moonHaloTex.dispose();
    },
  };
}

const _skyTop = new THREE.Color();
const _skyHorizon = new THREE.Color();
const _fogCol = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _dirCol = new THREE.Color();
const _groundCol = new THREE.Color();
const _ridgeNear = new THREE.Color();
const _ridgeFar = new THREE.Color();
const _cloudLight = new THREE.Color();
const _cloudShadow = new THREE.Color();
const _sunColorLow = new THREE.Color(0xff9452);
const _sunColorHigh = new THREE.Color(0xffedd0);

// Returns current nightFactor (0 = noon day, 1 = deep night) so lanterns & fireflies glow smoothly
export function updateAtmosphere(
  cycleTime: number,
  elapsed: number,
  centerX: number,
  centerZ: number,
  scene: THREE.Scene,
  skyRig: SkyRig,
  hemiLight: THREE.HemisphereLight,
  dirLight: THREE.DirectionalLight,
  groundMat: THREE.MeshStandardMaterial,
  ridgeNearMat: THREE.MeshStandardMaterial,
  ridgeFarMat: THREE.MeshStandardMaterial,
): number {
  const norm = ((cycleTime % CYCLE_DURATION) + CYCLE_DURATION) % CYCLE_DURATION;
  const phase = norm / CYCLE_DURATION;

  let idxA = KEYFRAMES.length - 1;
  let idxB = 0;
  for (let i = 0; i < KEYFRAMES.length; i++) {
    const nextIdx = (i + 1) % KEYFRAMES.length;
    const tA = KEYFRAMES[i].t;
    const tB = nextIdx === 0 ? 1.0 : KEYFRAMES[nextIdx].t;
    if (phase >= tA && phase < tB) {
      idxA = i;
      idxB = nextIdx;
      break;
    }
  }

  const a = KEYFRAMES[idxA];
  const b = KEYFRAMES[idxB];
  const span = b.t > a.t ? b.t - a.t : 1.0 - a.t + b.t;
  const localT = smoothstep01((phase - a.t + (phase < a.t ? 1.0 : 0.0)) / span);

  _skyTop.copy(a.skyTop).lerp(b.skyTop, localT);
  _skyHorizon.copy(a.skyHorizon).lerp(b.skyHorizon, localT);
  _fogCol.copy(a.fog).lerp(b.fog, localT);
  _hemiSky.copy(a.hemiSky).lerp(b.hemiSky, localT);
  _hemiGround.copy(a.hemiGround).lerp(b.hemiGround, localT);
  _dirCol.copy(a.dirColor).lerp(b.dirColor, localT);
  _groundCol.copy(a.groundColor).lerp(b.groundColor, localT);
  _ridgeNear.copy(a.ridgeNear).lerp(b.ridgeNear, localT);
  _ridgeFar.copy(a.ridgeFar).lerp(b.ridgeFar, localT);
  _cloudLight.copy(a.cloudLight).lerp(b.cloudLight, localT);
  _cloudShadow.copy(a.cloudShadow).lerp(b.cloudShadow, localT);
  const nightFactor = THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, localT);

  skyRig.dome.position.set(centerX, 0, centerZ);
  skyRig.domeMat.uniforms.uTime.value = elapsed;
  skyRig.domeMat.uniforms.uTopColor.value.copy(_skyTop);
  skyRig.domeMat.uniforms.uHorizonColor.value.copy(_skyHorizon);
  skyRig.domeMat.uniforms.uCloudLight.value.copy(_cloudLight);
  skyRig.domeMat.uniforms.uCloudShadow.value.copy(_cloudShadow);
  skyRig.domeMat.uniforms.uNightFactor.value = nightFactor;

  if (scene.background instanceof THREE.Color) {
    scene.background.copy(_fogCol);
  }
  if (scene.fog instanceof THREE.Fog) {
    scene.fog.color.copy(_fogCol);
  }

  hemiLight.color.copy(_hemiSky);
  hemiLight.groundColor.copy(_hemiGround);
  hemiLight.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, localT);

  dirLight.color.copy(_dirCol);
  dirLight.intensity = THREE.MathUtils.lerp(a.dirIntensity, b.dirIntensity, localT);

  groundMat.color.copy(_groundCol);
  ridgeNearMat.color.copy(_ridgeNear);
  ridgeFarMat.color.copy(_ridgeFar);

  const angle = phase * Math.PI * 2;
  const sunRelX = Math.cos(angle) * 115;
  const sunY = Math.sin(angle) * 62;
  const sunRelZ = -155;
  skyRig.sunGroup.position.set(centerX + sunRelX, sunY, centerZ + sunRelZ);
  skyRig.sunGroup.visible = sunY > -14;

  const sunElev = THREE.MathUtils.clamp(sunY / 50, 0, 1);
  skyRig.sunDiscMat.color.copy(_sunColorLow).lerp(_sunColorHigh, sunElev);
  skyRig.sunHaloMat.opacity = THREE.MathUtils.clamp((sunY + 10) / 28, 0, 1) * 0.65;

  skyRig.domeMat.uniforms.uSunDir.value.set(sunRelX, sunY, sunRelZ).normalize();
  skyRig.domeMat.uniforms.uSunGlowColor.value.copy(skyRig.sunDiscMat.color);
  skyRig.domeMat.uniforms.uSunGlowStrength.value =
    THREE.MathUtils.clamp((sunY + 16) / 36, 0, 1) * 0.28;

  const moonRelX = -sunRelX;
  const moonY = -sunY;
  skyRig.moonGroup.position.set(centerX + moonRelX, moonY, centerZ + sunRelZ);
  skyRig.moonGroup.visible = moonY > -14;
  skyRig.moonHaloMat.opacity = THREE.MathUtils.clamp((moonY + 10) / 24, 0, 1) * 0.58;

  // Align directional key light truly with the sky sun/moon vector so shadows & backlit SSS match!
  dirLight.target.position.set(centerX, 0, centerZ);
  dirLight.target.updateMatrixWorld();

  const keyX = sunY >= -2 ? sunRelX : moonRelX;
  const keyY = sunY >= -2 ? Math.max(sunY, 22.0) : Math.max(moonY, 22.0);
  const keyZ = sunRelZ;
  const invLen = 1 / Math.max(1, Math.hypot(keyX, keyY, keyZ));
  dirLight.position.set(
    centerX + keyX * invLen * 44,
    keyY * invLen * 44,
    centerZ + keyZ * invLen * 44,
  );

  return nightFactor;
}
