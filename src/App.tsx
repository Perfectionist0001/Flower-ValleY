/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { ChevronUp, Moon, Sun } from 'lucide-react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  CYCLE_DURATION,
  INITIAL_CYCLE_TIME,
  createSkyRig,
  updateAtmosphere,
} from './flowerValley/atmosphere';
import {
  createDaisyHeadGeometry,
  createFernRosetteGeometry,
  createFoxgloveHeadGeometry,
  createGrassTuftGeometry,
  createLavenderSpikeGeometry,
  createLeafyStemGeometry,
  createPoppyHeadGeometry,
  createRoseHeadGeometry,
  createSunflowerHeadGeometry,
  createTulipHeadGeometry,
} from './flowerValley/botanical';
import { buildGardenProps } from './flowerValley/gardenProps';
import { buildGardenDetails } from './flowerValley/gardenDetails';
import { createButterflyWingGeometry } from './flowerValley/geometries';
import {
  GpuMeadowUniforms,
  patchButterflyMaterial,
  patchFernMaterial,
  patchFlowerHeadMaterial,
  patchFlowerStemMaterial,
  patchGrassMaterial,
  patchTerrainMaterial,
} from './flowerValley/gpuShaders';
import {
  EYE_HEIGHT,
  GardenColliders,
  applyScrollImpulse,
  createInitialPlayerState,
  updatePlayerPhysics,
} from './flowerValley/physics';
import { GradeVignetteShader } from './flowerValley/postProcess';
import {
  PLAZA_CENTER,
  TERRAIN_SIZE,
  WORLD_TILE,
  createMeadowGroundTexture,
  createMountainRidge,
  pathDistance,
} from './flowerValley/terrain';

type FlowerType =
  | 'rose'
  | 'bloom'
  | 'tulip'
  | 'daisy'
  | 'sunflower'
  | 'lavender'
  | 'foxglove';

const FLOWER_COUNT = 7000;
const GRASS_TUFT_COUNT = 8500; // 8,500 curved 3-blade tufts = 25,500 grass blades
const FERN_COUNT = 650;
const BUTTERFLY_COUNT = 18;

const DAY_CYCLE_TIME = INITIAL_CYCLE_TIME; // Noon (0.25 of cycle)
const NIGHT_CYCLE_TIME = CYCLE_DURATION * 0.75; // Midnight (0.75 of cycle)
const DAY_NIGHT_TRANSITION_SECONDS = 2.6;

// Authentic sunlit botanical palettes across 7 flower species (rich velvet roses!)
const PALETTES: Record<FlowerType, number[]> = {
  rose: [
    0x9e192d, // deep velvet crimson rose
    0xbd243b, // classic garden red rose
    0xd45b7e, // English rose pink
    0xe69db1, // soft blush rose
    0xdf7b56, // warm coral peach rose
    0xf2e7dc, // creamy ivory rose
    0xdfc154, // golden tea rose
  ],
  bloom: [
    0xc43f35, // field poppy crimson
    0xd46a44, // warm rust apricot
    0xcf6c8a, // dusty wild rose
    0xe0a2b4, // soft blush pink
    0x7e64ad, // meadow violet
    0x4f78b8, // cornflower blue
    0xd9b043, // golden buttercup
  ],
  tulip: [
    0xb3344a, // heritage crimson
    0xc2547c, // muted magenta rose
    0xd47f46, // warm peach apricot
    0xdfb945, // soft sunlit yellow
    0x8562ab, // garden lavender
    0xe8d4dc, // pale blush rose
    0xebe6dc, // warm cream ivory
  ],
  daisy: [
    0xede8dc, // warm meadow white
    0xdc8ca6, // dusty rose daisy
    0x6d96c4, // soft sky aster
    0x987ebf, // pale lilac daisy
    0xd9a841, // golden marigold
    0xe3cc6f, // muted butter yellow
  ],
  sunflower: [
    0xe6b52c, // sunlit golden yellow
    0xd9a224, // warm amber gold
    0xf0c948, // bright honey yellow
  ],
  lavender: [
    0x7458a8, // classic English lavender
    0x8a6ec0, // soft lilac spike
    0x5e498c, // deep royal purple
    0x9c82c9, // pale heather
  ],
  foxglove: [
    0xc7698e, // dusty rose foxglove
    0xebe0e4, // cream white bell
    0x966cb3, // plum violet spire
    0xd98f7c, // soft apricot foxglove
    0x6e8ac2, // delphinium blue
  ],
};

// Companion color drifts so flowers grow in authentic meadow colonies instead of random confetti
const DRIFT_THEMES: { types: FlowerType[]; colors: number[] }[] = [
  { types: ['rose'], colors: [0x9e192d, 0xbd243b, 0xd45b7e, 0xe69db1] }, // velvet crimson & blush rose bed
  { types: ['rose', 'lavender'], colors: [0xd45b7e, 0xf2e7dc, 0x7458a8, 0x8a6ec0] }, // English roses & lavender
  { types: ['sunflower', 'daisy'], colors: [0xe6b52c, 0xd9a224, 0xede8dc, 0xf0c948] }, // sunflower & chamomile patch
  { types: ['lavender'], colors: [0x7458a8, 0x8a6ec0, 0x5e498c, 0x9c82c9] }, // sweeping lavender drift
  { types: ['foxglove', 'rose'], colors: [0xc7698e, 0xebe0e4, 0xdf7b56, 0x9e192d] }, // cottage foxglove & roses
  { types: ['daisy', 'bloom'], colors: [0xede8dc, 0xd9b043, 0xe3cc6f, 0xd9a841] }, // ox-eye daisies & buttercups
  { types: ['bloom', 'foxglove'], colors: [0x4f78b8, 0x6e8ac2, 0x7e64ad, 0x966cb3] }, // blue delphinium & cornflower
  { types: ['bloom', 'tulip'], colors: [0xc43f35, 0xd46a44, 0xcf6c8a, 0xe0a2b4] }, // poppies & blush tulips
  { types: ['tulip', 'rose'], colors: [0xc2547c, 0xf2e7dc, 0xdfc154, 0xe69db1] }, // tea roses & tulips
];

// Natural outdoor meadow grass blend: shadowed forest green, olive, moss, plus ~18% dry golden blades
const GRASS_COLORS = [
  0x3b582c,
  0x456333,
  0x334d26,
  0x4f6d37,
  0x415c30,
  0x576e3a,
  0x385229,
  0x4a6434,
  0x5d723c,
  0x7c7a42, // dry sunlit meadow grass
  0x8c8248, // warm straw blade
];

const FERN_COLORS = [0x2d4f24, 0x385e2b, 0x426b32, 0x315426, 0x4a7036];

const BUTTERFLY_COLORS = [
  0xb8652b, // monarch amber
  0x4c87ab, // meadow blue
  0xbf9f42, // brimstone yellow
  0xad6582, // dusty rose
  0x7d659c, // lavender
  0xd9d5cc, // cabbage white
];

const FLOWER_TYPES: FlowerType[] = [
  'rose',
  'bloom',
  'tulip',
  'daisy',
  'sunflower',
  'lavender',
  'foxglove',
];

function isBlockedByProp(x: number, z: number, colliders: GardenColliders, pad: number): boolean {
  for (let i = 0; i < colliders.circles.length; i++) {
    const c = colliders.circles[i];
    const r = c.radius + pad;
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz < r * r) return true;
  }
  for (let i = 0; i < colliders.boxes.length; i++) {
    const b = colliders.boxes[i];
    const dx = x - b.x;
    const dz = z - b.z;
    const lx = dx * b.cosY + dz * b.sinY;
    const lz = -dx * b.sinY + dz * b.cosY;
    if (Math.abs(lx) < b.halfW + pad && Math.abs(lz) < b.halfD + pad) return true;
  }
  return false;
}

function sampleTileSpot(
  minPathDist: number,
  colliders: GardenColliders,
  propPad: number,
): { x: number; z: number } {
  const half = WORLD_TILE * 0.5;
  for (let tries = 0; tries < 24; tries++) {
    const x = (Math.random() * 2 - 1) * half;
    const z = (Math.random() * 2 - 1) * half;
    if (pathDistance(x, z) < minPathDist) continue;
    if (isBlockedByProp(x, z, colliders, propPad)) continue;
    return { x, z };
  }
  return {
    x: (Math.random() * 2 - 1) * half,
    z: (Math.random() * 2 - 1) * half,
  };
}

function detectSoftwareGl(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') || probe.getContext('webgl');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function detectMobileDevice(): boolean {
  const ua = navigator.userAgent || '';
  const isMobileUa = /Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isCompactTouch =
    (navigator.maxTouchPoints > 1 || window.matchMedia?.('(pointer: coarse)').matches) &&
    Math.min(window.screen.width, window.innerWidth) <= 1024;
  return isMobileUa || isCompactTouch;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const isNightRef = useRef<boolean>(false);
  const transitionProgressRef = useRef<number>(0);

  // Zero-rerender refs for silky-smooth mobile joystick & jump controls
  const touchMoveRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchJumpRef = useRef<boolean>(false);
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyKnobRef = useRef<HTMLDivElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);

  const [isNight, setIsNight] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [showTouchControls] = useState(() =>
    typeof window !== 'undefined' ? detectMobileDevice() : false,
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const isMobile = detectMobileDevice();
    const useComposer = !isSoftwareGl && !isMobile;
    const maxDpr = isSoftwareGl ? 1 : isMobile ? 1.25 : 2;
    const flowerCount = isMobile ? 2400 : FLOWER_COUNT;
    const grassCount = isMobile ? 3000 : GRASS_TUFT_COUNT;
    const fernCount = isMobile ? 220 : FERN_COUNT;
    const butterflyCount = isMobile ? 10 : BUTTERFLY_COUNT;

    // ---------- Scene & Balanced Renderer ----------
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x98c1de);
    scene.fog = new THREE.Fog(0x98c1de, isMobile ? 22 : 26, isMobile ? 58 : 72);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 380);
    camera.rotation.order = 'YXZ';

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && !isMobile,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxDpr));
    renderer.setSize(width, height);
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const player = createInitialPlayerState();

    // Shared GPU uniforms updated once per frame (zero CPU instance loops)
    const gpuUniforms: GpuMeadowUniforms = {
      uTime: { value: 0 },
      uPlayerPos: { value: player.pos.clone() },
      uPlayerVel: { value: player.vel.clone() },
      uWake0: { value: player.wakeTrail[0].clone() },
      uWake1: { value: player.wakeTrail[1].clone() },
      uWake2: { value: player.wakeTrail[2].clone() },
      uWake3: { value: player.wakeTrail[3].clone() },
      uShock: { value: player.shock.clone() },
      uWindDir: { value: new THREE.Vector2(0.86, 0.51) },
      uSunDir: { value: new THREE.Vector3(0.0, 0.42, -0.9).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1d8) },
      uNightFactor: { value: 0 },
    };

    // ---------- Balanced Outdoor Lighting & Sky Rig ----------
    const hemiLight = new THREE.HemisphereLight(0xbcd8ee, 0x2f4220, 0.72);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff0d6, 1.55);
    dirLight.position.set(10, 22, 12);
    dirLight.castShadow = !isSoftwareGl;
    const shadowSize = isMobile ? 1024 : 2048;
    const shadowSpan = isMobile ? 16 : 24;
    dirLight.shadow.mapSize.set(shadowSize, shadowSize);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 92;
    dirLight.shadow.camera.left = -shadowSpan;
    dirLight.shadow.camera.right = shadowSpan;
    dirLight.shadow.camera.top = shadowSpan;
    dirLight.shadow.camera.bottom = -shadowSpan;
    dirLight.shadow.bias = -0.0004;
    dirLight.shadow.normalBias = 0.025;
    scene.add(dirLight);
    scene.add(dirLight.target);

    const skyRig = createSkyRig(!useComposer, isMobile);
    scene.add(skyRig.dome);
    scene.add(skyRig.sunGroup);
    scene.add(skyRig.moonGroup);

    // Distant 360-degree mountain silhouettes following the player endlessly
    const ridgeNear = createMountainRidge(122, 5.5, 22, 1.2, 0x3f5e4d);
    const ridgeFar = createMountainRidge(172, 11.5, 34, 3.8, 0x638299);
    scene.add(ridgeFar);
    scene.add(ridgeNear);

    // Endless rolling terrain mesh tracking player XZ
    const maxAniso = isMobile ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const meadowTex = createMeadowGroundTexture();
    meadowTex.anisotropy = maxAniso;
    const terrainSegs = isMobile ? 52 : 96;
    const groundGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, terrainSegs, terrainSegs);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: meadowTex,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.1,
    });
    patchTerrainMaterial(groundMat, gpuUniforms, 'fv-endless-terrain-v2');
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.frustumCulled = false;
    ground.receiveShadow = true;
    scene.add(ground);

    // ---------- Endlessly Wrapped Garden Props & Exact Colliders ----------
    const gardenProps = buildGardenProps(gpuUniforms, isSoftwareGl, isMobile);
    scene.add(gardenProps.group);
    const colliders = gardenProps.colliders;

    // Handcrafted garden micro-details (wheelbarrow, terracotta urns, split-rail accents, cobbles, fallen petals, pebbles, birds & pollen)
    const gardenDetails = buildGardenDetails(gpuUniforms, colliders, isSoftwareGl);
    scene.add(gardenDetails.group);

    const staticMatrix = new THREE.Matrix4();
    const tempColor = new THREE.Color();

    // ---------- 7,000 Endless Flowers Across 7 Species in Natural Botanical Drifts ----------
    const stemBasePos = new Float32Array(flowerCount * 2);
    const stemPhase = new Float32Array(flowerCount);
    const stemHeight = new Float32Array(flowerCount);

    const headData: Record<
      FlowerType,
      {
        basePos: number[];
        phase: number[];
        height: number[];
        params: number[];
        colors: number[];
      }
    > = {
      rose: { basePos: [], phase: [], height: [], params: [], colors: [] },
      bloom: { basePos: [], phase: [], height: [], params: [], colors: [] },
      tulip: { basePos: [], phase: [], height: [], params: [], colors: [] },
      daisy: { basePos: [], phase: [], height: [], params: [], colors: [] },
      sunflower: { basePos: [], phase: [], height: [], params: [], colors: [] },
      lavender: { basePos: [], phase: [], height: [], params: [], colors: [] },
      foxglove: { basePos: [], phase: [], height: [], params: [], colors: [] },
    };

    // Build 28 organic drift colonies — with hero rose, lavender & sunflower drifts right near the plaza!
    const drifts: { x: number; z: number; rx: number; rz: number; angle: number; theme: (typeof DRIFT_THEMES)[number] }[] = [
      { x: PLAZA_CENTER.x - 6.8, z: PLAZA_CENTER.z - 2.2, rx: 5.5, rz: 4.2, angle: 0.4, theme: DRIFT_THEMES[0] }, // crimson rose bed
      { x: PLAZA_CENTER.x + 6.9, z: PLAZA_CENTER.z - 1.8, rx: 5.2, rz: 4.0, angle: -0.35, theme: DRIFT_THEMES[1] }, // blush roses & lavender
      { x: PLAZA_CENTER.x - 5.4, z: PLAZA_CENTER.z + 6.8, rx: 4.8, rz: 3.8, angle: 0.7, theme: DRIFT_THEMES[2] }, // golden sunflowers & daisies
      { x: PLAZA_CENTER.x + 5.8, z: PLAZA_CENTER.z + 7.2, rx: 5.0, rz: 3.8, angle: -0.5, theme: DRIFT_THEMES[4] }, // foxglove & roses
    ];
    const driftCount = 28;
    for (let d = drifts.length; d < driftCount; d++) {
      const center = sampleTileSpot(1.6, colliders, 0.9);
      drifts.push({
        x: center.x,
        z: center.z,
        rx: 4.5 + Math.random() * 5.8,
        rz: 3.4 + Math.random() * 4.4,
        angle: Math.random() * Math.PI * 2,
        theme: DRIFT_THEMES[d % DRIFT_THEMES.length],
      });
    }
    const halfTile = WORLD_TILE * 0.5;

    const stemGeo = createLeafyStemGeometry();
    const stemMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.1,
      side: THREE.DoubleSide,
    });
    patchFlowerStemMaterial(stemMat, gpuUniforms, 'fv-endless-stem-v2');

    const stemDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
    });
    patchFlowerStemMaterial(stemDepthMat, gpuUniforms, 'fv-endless-stem-depth-v2');

    const stemMesh = new THREE.InstancedMesh(stemGeo, stemMat, flowerCount);
    stemMesh.customDepthMaterial = stemDepthMat;
    stemMesh.frustumCulled = false;
    stemMesh.castShadow = false; // Tiny thin stems add heavy shadow cost with minimal visual difference
    stemMesh.receiveShadow = !isSoftwareGl && !isMobile;

    staticMatrix.identity();
    for (let i = 0; i < flowerCount; i++) {
      let sx = 0;
      let sz = 0;
      let type: FlowerType;
      let colorHex: number;

      if (Math.random() < 0.84) {
        const drift = drifts[Math.floor(Math.random() * drifts.length)];
        const ca = Math.cos(drift.angle);
        const sa = Math.sin(drift.angle);
        let placed = false;
        for (let tries = 0; tries < 8; tries++) {
          const lx = (Math.random() + Math.random() + Math.random() - 1.5) * 0.85 * drift.rx;
          const lz = (Math.random() + Math.random() + Math.random() - 1.5) * 0.85 * drift.rz;
          const cx = drift.x + lx * ca - lz * sa;
          const cz = drift.z + lx * sa + lz * ca;
          const wx = ((((cx + halfTile) % WORLD_TILE) + WORLD_TILE) % WORLD_TILE) - halfTile;
          const wz = ((((cz + halfTile) % WORLD_TILE) + WORLD_TILE) % WORLD_TILE) - halfTile;
          if (pathDistance(wx, wz) >= 0.58 && !isBlockedByProp(wx, wz, colliders, 0.45)) {
            sx = wx;
            sz = wz;
            placed = true;
            break;
          }
        }
        if (!placed) {
          const fallback = sampleTileSpot(0.58, colliders, 0.45);
          sx = fallback.x;
          sz = fallback.z;
        }
        const tPool = drift.theme.types;
        type = tPool[Math.floor(Math.random() * tPool.length)];
        const cPool = drift.theme.colors;
        colorHex = cPool[Math.floor(Math.random() * cPool.length)];
        // Keep roses/sunflowers/lavender colors authentic to their species when paired in mixed drifts
        if (type === 'rose' && !PALETTES.rose.includes(colorHex)) {
          colorHex = PALETTES.rose[Math.floor(Math.random() * PALETTES.rose.length)];
        } else if (type === 'sunflower') {
          colorHex = PALETTES.sunflower[Math.floor(Math.random() * PALETTES.sunflower.length)];
        } else if (type === 'lavender') {
          colorHex = PALETTES.lavender[Math.floor(Math.random() * PALETTES.lavender.length)];
        }
      } else {
        const solo = sampleTileSpot(0.58, colliders, 0.45);
        sx = solo.x;
        sz = solo.z;
        type = FLOWER_TYPES[Math.floor(Math.random() * FLOWER_TYPES.length)];
        const p = PALETTES[type];
        colorHex = p[Math.floor(Math.random() * p.length)];
      }

      // Species-authentic heights & bloom scales
      let h = 0.68 + Math.random() * 0.62;
      let s = 0.85 + Math.random() * 0.4;
      if (type === 'rose') {
        h = 0.78 + Math.random() * 0.46;
        s = 0.96 + Math.random() * 0.42;
      } else if (type === 'sunflower') {
        h = 1.25 + Math.random() * 0.62;
        s = 1.0 + Math.random() * 0.34;
      } else if (type === 'foxglove') {
        h = 0.92 + Math.random() * 0.5;
        s = 0.92 + Math.random() * 0.3;
      } else if (type === 'lavender') {
        h = 0.56 + Math.random() * 0.34;
        s = 0.98 + Math.random() * 0.36;
      }

      const rot = Math.random() * Math.PI * 2;
      const phase = Math.random() * 10;

      stemMesh.setMatrixAt(i, staticMatrix);
      stemBasePos[i * 2] = sx;
      stemBasePos[i * 2 + 1] = sz;
      stemPhase[i] = phase;
      stemHeight[i] = h;

      const bucket = headData[type];
      bucket.basePos.push(sx, sz);
      bucket.phase.push(phase);
      bucket.height.push(h);
      bucket.params.push(rot, s);
      bucket.colors.push(colorHex);
    }

    stemGeo.setAttribute('aBasePos', new THREE.InstancedBufferAttribute(stemBasePos, 2));
    stemGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(stemPhase, 1));
    stemGeo.setAttribute('aStemHeight', new THREE.InstancedBufferAttribute(stemHeight, 1));
    stemMesh.instanceMatrix.needsUpdate = true;
    scene.add(stemMesh);

    const headGeo: Record<FlowerType, THREE.BufferGeometry> = {
      rose: createRoseHeadGeometry(),
      bloom: createPoppyHeadGeometry(),
      tulip: createTulipHeadGeometry(),
      daisy: createDaisyHeadGeometry(),
      sunflower: createSunflowerHeadGeometry(),
      lavender: createLavenderSpikeGeometry(),
      foxglove: createFoxgloveHeadGeometry(),
    };

    const createPetalMaterial = (doubleSide: boolean, cacheKey: string) => {
      const mat = isMobile
        ? new THREE.MeshStandardMaterial({
            roughness: 0.6,
            metalness: 0.0,
            envMapIntensity: 0.14,
            side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
          })
        : new THREE.MeshPhysicalMaterial({
            roughness: 0.58,
            metalness: 0.0,
            sheen: 0.38,
            sheenRoughness: 0.68,
            sheenColor: new THREE.Color(0xfaf0e6),
            envMapIntensity: 0.16,
            side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
          });
      if (cacheKey) {
        patchFlowerHeadMaterial(mat, gpuUniforms, cacheKey);
      }
      return mat;
    };

    const headDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
    });
    patchFlowerHeadMaterial(headDepthMat, gpuUniforms, 'fv-endless-head-depth-v2');

    const headMats: Record<FlowerType, THREE.Material> = {
      rose: createPetalMaterial(true, 'fv-endless-head-rose-v2'),
      bloom: createPetalMaterial(true, 'fv-endless-head-bloom-v2'),
      tulip: createPetalMaterial(true, 'fv-endless-head-tulip-v2'),
      daisy: createPetalMaterial(true, 'fv-endless-head-daisy-v2'),
      sunflower: createPetalMaterial(true, 'fv-endless-head-sunflower-v2'),
      lavender: createPetalMaterial(true, 'fv-endless-head-lavender-v2'),
      foxglove: createPetalMaterial(true, 'fv-endless-head-foxglove-v2'),
    };
    const heads = {} as Record<FlowerType, THREE.InstancedMesh>;

    for (const type of FLOWER_TYPES) {
      const bucket = headData[type];
      const count = bucket.phase.length;
      if (count === 0) continue;
      const geo = headGeo[type];
      const tints = new Float32Array(count * 3);

      geo.setAttribute('aBasePos', new THREE.InstancedBufferAttribute(new Float32Array(bucket.basePos), 2));
      geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(bucket.phase), 1));
      geo.setAttribute('aStemHeight', new THREE.InstancedBufferAttribute(new Float32Array(bucket.height), 1));
      geo.setAttribute('aHeadParams', new THREE.InstancedBufferAttribute(new Float32Array(bucket.params), 2));

      const mesh = new THREE.InstancedMesh(geo, headMats[type], count);
      mesh.customDepthMaterial = headDepthMat;
      mesh.frustumCulled = false;
      mesh.castShadow = !isSoftwareGl && !isMobile;
      mesh.receiveShadow = !isSoftwareGl && !isMobile;

      for (let i = 0; i < count; i++) {
        mesh.setMatrixAt(i, staticMatrix);
        tempColor.setHex(bucket.colors[i]);
        const lumVar = 0.88 + Math.random() * 0.22;
        tints[i * 3] = Math.min(1, tempColor.r * lumVar);
        tints[i * 3 + 1] = Math.min(1, tempColor.g * lumVar);
        tints[i * 3 + 2] = Math.min(1, tempColor.b * lumVar);
      }
      geo.setAttribute('aInstanceTint', new THREE.InstancedBufferAttribute(tints, 3));
      mesh.instanceMatrix.needsUpdate = true;
      heads[type] = mesh;
      scene.add(mesh);
    }

    // ---------- 650 Woodland Ferns (GPU wrap + spring wind + player wake) ----------
    const fernGeo = createFernRosetteGeometry();
    const fernBasePos = new Float32Array(fernCount * 2);
    const fernPhase = new Float32Array(fernCount);
    const fernParams = new Float32Array(fernCount * 2);
    const fernMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.11,
    });
    patchFernMaterial(fernMat, gpuUniforms, 'fv-endless-fern-v1');
    const fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, fernCount);
    fernMesh.frustumCulled = false;
    fernMesh.castShadow = !isSoftwareGl && !isMobile;
    fernMesh.receiveShadow = !isSoftwareGl && !isMobile;
    for (let i = 0; i < fernCount; i++) {
      const spot = sampleTileSpot(1.15, colliders, 0.35);
      fernMesh.setMatrixAt(i, staticMatrix);
      fernBasePos[i * 2] = spot.x;
      fernBasePos[i * 2 + 1] = spot.z;
      fernPhase[i] = Math.random() * 10;
      fernParams[i * 2] = 0.72 + Math.random() * 0.65;
      fernParams[i * 2 + 1] = Math.random() * Math.PI * 2;
      tempColor.setHex(FERN_COLORS[Math.floor(Math.random() * FERN_COLORS.length)]);
      fernMesh.setColorAt(i, tempColor);
    }
    fernGeo.setAttribute('aBasePos', new THREE.InstancedBufferAttribute(fernBasePos, 2));
    fernGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(fernPhase, 1));
    fernGeo.setAttribute('aFernParams', new THREE.InstancedBufferAttribute(fernParams, 2));
    fernMesh.instanceMatrix.needsUpdate = true;
    if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
    scene.add(fernMesh);

    // ---------- 7,500 Endless 3-Blade Grass Tufts (= 22,500 blades, GPU wrap + wake) ----------
    const grassGeo = createGrassTuftGeometry();
    const grassBasePos = new Float32Array(grassCount * 2);
    const grassPhase = new Float32Array(grassCount);
    const grassParams = new Float32Array(grassCount * 3);

    const grassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.12,
    });
    patchGrassMaterial(grassMat, gpuUniforms, 'fv-endless-grass-v1');

    const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    grassMesh.frustumCulled = false;
    grassMesh.receiveShadow = !isSoftwareGl && !isMobile;

    for (let i = 0; i < grassCount; i++) {
      const spot = sampleTileSpot(0.28, colliders, 0.25);
      grassMesh.setMatrixAt(i, staticMatrix);
      grassBasePos[i * 2] = spot.x;
      grassBasePos[i * 2 + 1] = spot.z;
      grassPhase[i] = Math.random() * 10;
      grassParams[i * 3] = 0.82 + Math.random() * 0.72;
      grassParams[i * 3 + 1] = 0.36 + Math.random() * 0.62;
      grassParams[i * 3 + 2] = Math.random() * Math.PI * 2;

      tempColor.setHex(GRASS_COLORS[Math.floor(Math.random() * GRASS_COLORS.length)]);
      grassMesh.setColorAt(i, tempColor);
    }
    grassGeo.setAttribute('aBasePos', new THREE.InstancedBufferAttribute(grassBasePos, 2));
    grassGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(grassPhase, 1));
    grassGeo.setAttribute('aGrassParams', new THREE.InstancedBufferAttribute(grassParams, 3));
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    scene.add(grassMesh);

    // ---------- 18 Endless Butterflies (GPU X/Z wrap + figure-8 flight) ----------
    const pathParams = new Float32Array(butterflyCount * 4);
    const flightParams = new Float32Array(butterflyCount * 4);
    const flapSpeeds = new Float32Array(butterflyCount);

    for (let i = 0; i < butterflyCount; i++) {
      pathParams[i * 4] = (Math.random() * 2 - 1) * 24;
      pathParams[i * 4 + 1] = 1.45 + Math.random() * 1.4;
      pathParams[i * 4 + 2] = (Math.random() * 2 - 1) * 24;
      pathParams[i * 4 + 3] = 0.42 + Math.random() * 0.34;

      flightParams[i * 4] = 3.2 + Math.random() * 4.2;
      flightParams[i * 4 + 1] = 3.2 + Math.random() * 4.6;
      flightParams[i * 4 + 2] = Math.random() * Math.PI * 2;
      flightParams[i * 4 + 3] = 0.8 + Math.random() * 0.45;

      flapSpeeds[i] = 10 + Math.random() * 6;
    }

    const leftWingGeo = createButterflyWingGeometry(-1);
    const rightWingGeo = createButterflyWingGeometry(1);
    const bodyGeo = new THREE.CylinderGeometry(0.015, 0.011, 0.22, 5).rotateX(Math.PI / 2);

    const attachButterflyAttrs = (geo: THREE.BufferGeometry) => {
      geo.setAttribute('aPathParams', new THREE.InstancedBufferAttribute(pathParams, 4));
      geo.setAttribute('aFlightParams', new THREE.InstancedBufferAttribute(flightParams, 4));
      geo.setAttribute('aFlapSpeed', new THREE.InstancedBufferAttribute(flapSpeeds, 1));
    };
    attachButterflyAttrs(leftWingGeo);
    attachButterflyAttrs(rightWingGeo);
    attachButterflyAttrs(bodyGeo);

    const wingMat = isMobile
      ? new THREE.MeshStandardMaterial({
          side: THREE.DoubleSide,
          roughness: 0.5,
          metalness: 0.0,
          envMapIntensity: 0.18,
        })
      : new THREE.MeshPhysicalMaterial({
          side: THREE.DoubleSide,
          roughness: 0.48,
          metalness: 0.0,
          sheen: 0.3,
          sheenColor: new THREE.Color(0xfff5eb),
          envMapIntensity: 0.2,
        });
    patchButterflyMaterial(wingMat, gpuUniforms, 'fv-endless-bfly-wing-v1', true);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x211d1a,
      roughness: 0.74,
      metalness: 0.0,
    });
    patchButterflyMaterial(bodyMat, gpuUniforms, 'fv-endless-bfly-body-v1', false);

    const leftWingMesh = new THREE.InstancedMesh(leftWingGeo, wingMat, butterflyCount);
    const rightWingMesh = new THREE.InstancedMesh(rightWingGeo, wingMat, butterflyCount);
    const bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, butterflyCount);
    leftWingMesh.frustumCulled = false;
    rightWingMesh.frustumCulled = false;
    bodyMesh.frustumCulled = false;

    const wingTints = new Float32Array(butterflyCount * 3);
    for (let i = 0; i < butterflyCount; i++) {
      leftWingMesh.setMatrixAt(i, staticMatrix);
      rightWingMesh.setMatrixAt(i, staticMatrix);
      bodyMesh.setMatrixAt(i, staticMatrix);
      tempColor.setHex(BUTTERFLY_COLORS[i % BUTTERFLY_COLORS.length]);
      wingTints[i * 3] = tempColor.r;
      wingTints[i * 3 + 1] = tempColor.g;
      wingTints[i * 3 + 2] = tempColor.b;
    }
    const wingTintAttr = new THREE.InstancedBufferAttribute(wingTints, 3);
    leftWingGeo.setAttribute('aInstanceTint', wingTintAttr);
    rightWingGeo.setAttribute('aInstanceTint', wingTintAttr);
    leftWingMesh.instanceMatrix.needsUpdate = true;
    rightWingMesh.instanceMatrix.needsUpdate = true;
    bodyMesh.instanceMatrix.needsUpdate = true;
    scene.add(leftWingMesh);
    scene.add(rightWingMesh);
    scene.add(bodyMesh);

    // ---------- Restrained Post-Processing (Desktop only; phones render directly for 60 FPS) ----------
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let gradePass: ShaderPass | null = null;
    if (useComposer) {
      const pr = Math.min(window.devicePixelRatio, maxDpr);
      composer = new EffectComposer(renderer);
      composer.setPixelRatio(pr);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));

      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.065,
        0.35,
        1.02,
      );
      composer.addPass(bloomPass);

      gradePass = new ShaderPass(GradeVignetteShader);
      gradePass.uniforms.uResolution.value.set(width * pr, height * pr);
      composer.addPass(gradePass);
      composer.addPass(new OutputPass());
      renderer.compile(scene, camera);
    }

    // ---------- Inputs: WASD/Arrows, 2D Scroll, Mouse Look, and Multi-Touch Look ----------
    const keys = new Set<string>();
    let jumpQueued = false;
    let dragging = false;
    let lookPointerId: number | null = null;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let targetYaw = player.yaw;
    let targetPitch = player.pitch;

    // Normalized mouse position for effortless hover look/steering (with center deadzone)
    let mouseActive = false;
    let mouseNormX = 0;
    let mouseNormY = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }
      if (e.code === 'Space' && !e.repeat) {
        jumpQueued = true;
      }
      keys.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const onBlur = () => {
      keys.clear();
      dragging = false;
      lookPointerId = null;
      mouseActive = false;
      touchMoveRef.current.x = 0;
      touchMoveRef.current.y = 0;
      renderer.domElement.style.cursor = 'grab';
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Clamp free-spin mouse wheel bursts so motion always feels smooth & grounded
      const dy = THREE.MathUtils.clamp(e.deltaY, -180, 180);
      const dx = THREE.MathUtils.clamp(e.deltaX, -180, 180);
      let fwdDelta = -dy * 0.048;
      let rightDelta = dx * 0.048;
      if (e.shiftKey && Math.abs(dx) < 0.01) {
        rightDelta = dy * 0.048;
        fwdDelta = 0;
      }
      applyScrollImpulse(player, fwdDelta, rightDelta);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (lookPointerId !== null) return;
      lookPointerId = e.pointerId;
      dragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (dragging && e.pointerId === lookPointerId) {
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        const sensitivity = e.pointerType === 'touch' ? 0.0065 : 0.0046;
        targetYaw -= dx * sensitivity;
        targetPitch = THREE.MathUtils.clamp(targetPitch - dy * sensitivity, -1.18, 1.05);
        return;
      }

      if (e.pointerType === 'mouse') {
        // Ignore mouse steering while hovering UI controls (e.g., top-right Day/Night symbol)
        if (e.target !== renderer.domElement) {
          mouseActive = false;
          return;
        }
        const rect = renderer.domElement.getBoundingClientRect();
        mouseNormX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        mouseNormY = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
        mouseActive = true;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === lookPointerId) {
        lookPointerId = null;
        dragging = false;
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerLeave = () => {
      mouseActive = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    // ---------- Animation & Physics Loop ----------
    let elapsed = 0;
    let lastPerf = performance.now();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function updateAndRender(now: number) {
      const dt = Math.min((now - lastPerf) / 1000, 0.05);
      lastPerf = now;
      elapsed += dt;

      // Effortless mouse hover look/steering when not dragging (calm center deadzone)
      if (!dragging && mouseActive) {
        const deadzoneX = 0.22;
        const absX = Math.abs(mouseNormX);
        if (absX > deadzoneX) {
          const strength = (absX - deadzoneX) / (1 - deadzoneX);
          const signed = Math.sign(mouseNormX) * strength * strength;
          targetYaw -= signed * 1.35 * dt;
        }
        const desiredPitch = THREE.MathUtils.clamp(-mouseNormY * 0.34 - 0.04, -0.5, 0.45);
        targetPitch = THREE.MathUtils.lerp(targetPitch, desiredPitch, 1 - Math.exp(-3.2 * dt));
      }

      const lookLerp = 1 - Math.exp(-16 * dt);
      player.yaw = THREE.MathUtils.lerp(player.yaw, targetYaw, lookLerp);
      player.pitch = THREE.MathUtils.lerp(player.pitch, targetPitch, lookLerp);

      const keyForward =
        (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
        (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const keyRight =
        (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
        (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const joyX = touchMoveRef.current.x;
      const joyY = touchMoveRef.current.y;
      const joyMag = Math.hypot(joyX, joyY);
      const forward = THREE.MathUtils.clamp(keyForward + joyY, -1, 1);
      const right = THREE.MathUtils.clamp(keyRight + joyX, -1, 1);
      const jog =
        keys.has('ShiftLeft') || keys.has('ShiftRight') || joyMag > 0.86;
      const jumpPressed = jumpQueued || touchJumpRef.current;

      updatePlayerPhysics(
        player,
        { forward, right, jog, jumpPressed },
        colliders,
        dt,
      );
      jumpQueued = false;
      touchJumpRef.current = false;

      // Smooth Day / Night transition through golden dusk
      const targetProgress = isNightRef.current ? 1 : 0;
      const step = dt / DAY_NIGHT_TRANSITION_SECONDS;
      if (transitionProgressRef.current < targetProgress) {
        transitionProgressRef.current = Math.min(targetProgress, transitionProgressRef.current + step);
      } else if (transitionProgressRef.current > targetProgress) {
        transitionProgressRef.current = Math.max(targetProgress, transitionProgressRef.current - step);
      }
      const p = transitionProgressRef.current;
      const easedP = p * p * (3 - 2 * p);
      const currentCycleTime = THREE.MathUtils.lerp(DAY_CYCLE_TIME, NIGHT_CYCLE_TIME, easedP);

      const nightFactor = updateAtmosphere(
        currentCycleTime,
        elapsed,
        player.pos.x,
        player.pos.z,
        scene,
        skyRig,
        hemiLight,
        dirLight,
        groundMat,
        ridgeNear.material as THREE.MeshStandardMaterial,
        ridgeFar.material as THREE.MeshStandardMaterial,
      );

      // Keep terrain plane, mountain silhouettes, birdbath ripples, lanterns & benches synced
      ground.position.set(player.pos.x, 0, player.pos.z);
      ridgeNear.position.set(player.pos.x, 0, player.pos.z);
      ridgeFar.position.set(player.pos.x, 0, player.pos.z);
      gardenProps.updateWrap(player.pos.x, player.pos.z, nightFactor, elapsed);
      gardenDetails.update(player.pos.x, player.pos.z, nightFactor, elapsed);

      const bobY = Math.sin(player.bobPhase) * player.bobAmp;
      const bobX = Math.cos(player.bobPhase * 0.5) * player.bobAmp * 0.45;
      const rightX = Math.cos(player.yaw);
      const rightZ = -Math.sin(player.yaw);

      camera.position.set(
        player.pos.x + rightX * bobX,
        player.pos.y + EYE_HEIGHT + bobY - player.landDip,
        player.pos.z + rightZ * bobX,
      );
      camera.rotation.y = player.yaw;
      camera.rotation.x = player.pitch;
      camera.rotation.z = player.cameraRoll;

      // Gently drifting wind direction sweeping coherently across petals, trees, ferns & grass
      const windAngle = 0.54 + Math.sin(elapsed * 0.08) * 0.35 + Math.cos(elapsed * 0.03) * 0.22;
      gpuUniforms.uWindDir.value.set(Math.cos(windAngle), Math.sin(windAngle));

      gpuUniforms.uTime.value = elapsed;
      gpuUniforms.uPlayerPos.value.copy(player.pos);
      gpuUniforms.uPlayerVel.value.copy(player.vel);
      gpuUniforms.uWake0.value.copy(player.wakeTrail[0]);
      gpuUniforms.uWake1.value.copy(player.wakeTrail[1]);
      gpuUniforms.uWake2.value.copy(player.wakeTrail[2]);
      gpuUniforms.uWake3.value.copy(player.wakeTrail[3]);
      gpuUniforms.uShock.value.copy(player.shock);
      gpuUniforms.uSunDir.value.copy(skyRig.domeMat.uniforms.uSunDir.value);
      gpuUniforms.uSunColor.value.copy(dirLight.color);
      gpuUniforms.uNightFactor.value = nightFactor;

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    }

    function tick(now: number) {
      if (disposed) return;
      updateAndRender(now);
      if (isSoftwareGl) {
        afterDraw(() => tick(performance.now()));
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    const onResize = () => {
      const nextW = container.clientWidth || window.innerWidth;
      const nextH = container.clientHeight || window.innerHeight;
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      const pr = Math.min(window.devicePixelRatio, maxDpr);
      renderer.setPixelRatio(pr);
      renderer.setSize(nextW, nextH);
      if (composer) composer.setSize(nextW, nextH);
      if (bloomPass) bloomPass.resolution.set(nextW, nextH);
      if (gradePass) gradePass.uniforms.uResolution.value.set(nextW * pr, nextH * pr);
    };

    window.addEventListener('resize', onResize);

    tick(performance.now());

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);

      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', onResize);

      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      envTarget.dispose();
      if (composer) composer.dispose();
      gardenProps.dispose();
      gardenDetails.dispose();
      meadowTex.dispose();
      ridgeNear.geometry.dispose();
      (ridgeNear.material as THREE.Material).dispose();
      ridgeFar.geometry.dispose();
      (ridgeFar.material as THREE.Material).dispose();
      skyRig.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      stemGeo.dispose();
      stemMat.dispose();
      stemDepthMat.dispose();
      headDepthMat.dispose();
      for (const type of FLOWER_TYPES) {
        headGeo[type].dispose();
        headMats[type].dispose();
      }
      grassGeo.dispose();
      grassMat.dispose();
      fernGeo.dispose();
      fernMat.dispose();
      leftWingGeo.dispose();
      rightWingGeo.dispose();
      wingMat.dispose();
      bodyGeo.dispose();
      bodyMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleToggleDayNight = () => {
    const next = !isNightRef.current;
    isNightRef.current = next;
    setIsNight(next);
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const base = joyBaseRef.current;
    const knob = joyKnobRef.current;
    if (!base || !knob) return;
    const rect = base.getBoundingClientRect();
    const maxRadius = rect.width * 0.36;
    let dx = clientX - (rect.left + rect.width * 0.5);
    let dy = clientY - (rect.top + rect.height * 0.5);
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    knob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    touchMoveRef.current.x = dx / maxRadius;
    touchMoveRef.current.y = -dy / maxRadius;
  };

  const resetJoystick = () => {
    joyPointerIdRef.current = null;
    touchMoveRef.current.x = 0;
    touchMoveRef.current.y = 0;
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyPointerIdRef.current !== null) return;
    joyPointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerId !== joyPointerIdRef.current) return;
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerId !== joyPointerIdRef.current) return;
    resetJoystick();
  };

  const handleJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    touchJumpRef.current = true;
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#8cb8d6] select-none">
      <div ref={mountRef} className="h-full w-full touch-none" />

      {contextLost && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#8cb8d6]/95 text-sm text-slate-900">
          Graphics context paused. Restoring garden view...
        </div>
      )}

      <button
        type="button"
        onClick={handleToggleDayNight}
        aria-label={isNight ? 'Switch to day' : 'Switch to night'}
        aria-pressed={isNight}
        title={isNight ? 'Day' : 'Night'}
        className="fixed top-4 right-4 z-10 cursor-pointer rounded-full p-2 transition-transform duration-200 hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
      >
        {isNight ? (
          <Sun
            className="h-6 w-6 text-amber-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]"
            aria-hidden="true"
          />
        ) : (
          <Moon
            className="h-6 w-6 text-white drop-shadow-[0_1px_4px_rgba(15,23,42,0.55)]"
            aria-hidden="true"
          />
        )}
      </button>

      {showTouchControls && (
        <>
          <div
            ref={joyBaseRef}
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            aria-label="Move joystick"
            className="fixed bottom-6 left-5 z-10 flex h-28 w-28 touch-none items-center justify-center rounded-full border border-white/35 bg-black/20 shadow-[0_2px_10px_rgba(0,0,0,0.22)]"
          >
            <span className="pointer-events-none absolute top-2 h-1.5 w-1.5 rounded-full bg-white/45" />
            <span className="pointer-events-none absolute bottom-2 h-1.5 w-1.5 rounded-full bg-white/45" />
            <span className="pointer-events-none absolute left-2 h-1.5 w-1.5 rounded-full bg-white/45" />
            <span className="pointer-events-none absolute right-2 h-1.5 w-1.5 rounded-full bg-white/45" />
            <div
              ref={joyKnobRef}
              className="pointer-events-none h-11 w-11 rounded-full border border-white/60 bg-white/35 shadow-[0_2px_8px_rgba(0,0,0,0.28)]"
            />
          </div>

          <button
            type="button"
            onPointerDown={handleJumpDown}
            aria-label="Jump"
            className="fixed right-6 bottom-9 z-10 flex h-14 w-14 touch-none items-center justify-center rounded-full border border-white/35 bg-black/20 text-white shadow-[0_2px_10px_rgba(0,0,0,0.22)] active:scale-95 active:bg-white/25"
          >
            <ChevronUp className="h-7 w-7 drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}
