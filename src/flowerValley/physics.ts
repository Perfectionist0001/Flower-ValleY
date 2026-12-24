/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { PLAZA_CENTER, WORLD_TILE, endlessHeight, endlessSlope, wrapCoord } from './terrain';

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
}

export interface BoxCollider {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  cosY: number;
  sinY: number;
}

export interface GardenColliders {
  circles: CircleCollider[];
  boxes: BoxCollider[];
  tileSize: number;
}

export interface PlayerInput {
  forward: number; // -1..1
  right: number; // -1..1
  jog: boolean;
  jumpPressed: boolean;
}

// 4-point breadcrumb trail behind footsteps so bent grass & roses spring back organically
export const WAKE_TRAIL_LENGTH = 4;

export interface PlayerPhysicsState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  wakeTrail: THREE.Vector4[]; // x, y, z, strength (0..1)
  wakeSampleTimer: number;
  shock: THREE.Vector4; // x = originX, y = originZ, z = radius, w = strength
  yaw: number;
  prevYaw: number;
  pitch: number;
  cameraRoll: number;
  grounded: boolean;
  coyoteTimer: number;
  bobPhase: number;
  bobAmp: number;
  landDip: number;
  landDipVel: number;
  lastGroundY: number;
}

export const EYE_HEIGHT = 1.72;
export const PLAYER_RADIUS = 0.48;
export const GRAVITY = 22.0;
export const JUMP_SPEED = 7.8;
export const WALK_SPEED = 5.6;
export const JOG_SPEED = 9.4;
const GROUND_ACCEL = 34.0;
const GROUND_FRICTION = 7.0;
const AIR_ACCEL = 8.5;
const AIR_DRAG = 1.1;

export function createInitialPlayerState(): PlayerPhysicsState {
  // Scenic arrival facing the carved stone birdbath, flanking rose bushes & blossom pergola
  const startX = PLAZA_CENTER.x + 0.1;
  const startZ = PLAZA_CENTER.z + 4.3;
  const startY = endlessHeight(startX, startZ);
  const wakeTrail: THREE.Vector4[] = [];
  for (let i = 0; i < WAKE_TRAIL_LENGTH; i++) {
    wakeTrail.push(new THREE.Vector4(startX, startY, startZ, i === 0 ? 0.85 : 0));
  }
  return {
    pos: new THREE.Vector3(startX, startY, startZ),
    vel: new THREE.Vector3(0, 0, 0),
    wakeTrail,
    wakeSampleTimer: 0,
    shock: new THREE.Vector4(startX, startZ, 0, 0),
    yaw: 0,
    prevYaw: 0,
    pitch: -0.04,
    cameraRoll: 0,
    grounded: true,
    coyoteTimer: 0.12,
    bobPhase: 0,
    bobAmp: 0,
    landDip: 0,
    landDipVel: 0,
    lastGroundY: startY,
  };
}

function resolveCircle(pos: THREE.Vector3, cx: number, cz: number, radius: number): void {
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const minDist = radius + PLAYER_RADIUS;
  const distSq = dx * dx + dz * dz;
  if (distSq < minDist * minDist) {
    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const push = minDist - dist;
      pos.x += (dx / dist) * push;
      pos.z += (dz / dist) * push;
    } else {
      pos.x += minDist;
    }
  }
}

function resolveOrientedBox(pos: THREE.Vector3, box: BoxCollider, bx: number, bz: number): void {
  const dx = pos.x - bx;
  const dz = pos.z - bz;
  const lx = dx * box.cosY + dz * box.sinY;
  const lz = -dx * box.sinY + dz * box.cosY;

  const clampedX = THREE.MathUtils.clamp(lx, -box.halfW, box.halfW);
  const clampedZ = THREE.MathUtils.clamp(lz, -box.halfD, box.halfD);

  const rx = lx - clampedX;
  const rz = lz - clampedZ;
  const distSq = rx * rx + rz * rz;

  if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
    let pushX = 0;
    let pushZ = 0;

    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const overlap = PLAYER_RADIUS - dist;
      pushX = (rx / dist) * overlap;
      pushZ = (rz / dist) * overlap;
    } else {
      const penX = box.halfW - Math.abs(lx);
      const penZ = box.halfD - Math.abs(lz);
      if (penX < penZ) {
        pushX = (lx >= 0 ? 1 : -1) * (penX + PLAYER_RADIUS);
      } else {
        pushZ = (lz >= 0 ? 1 : -1) * (penZ + PLAYER_RADIUS);
      }
    }

    pos.x += pushX * box.cosY - pushZ * box.sinY;
    pos.z += pushX * box.sinY + pushZ * box.cosY;
  }
}

export function applyScrollImpulse(
  state: PlayerPhysicsState,
  forwardDelta: number,
  rightDelta: number,
): void {
  const f = THREE.MathUtils.clamp(forwardDelta, -6.5, 6.5);
  const r = THREE.MathUtils.clamp(rightDelta, -6.5, 6.5);
  const fwdX = -Math.sin(state.yaw);
  const fwdZ = -Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  state.vel.x += fwdX * f + rightX * r;
  state.vel.z += fwdZ * f + rightZ * r;

  const maxScrollSpeed = 16.0;
  const speed = Math.hypot(state.vel.x, state.vel.z);
  if (speed > maxScrollSpeed) {
    const scale = maxScrollSpeed / speed;
    state.vel.x *= scale;
    state.vel.z *= scale;
  }
}

export function updatePlayerPhysics(
  state: PlayerPhysicsState,
  input: PlayerInput,
  colliders: GardenColliders,
  dt: number,
): void {
  const fwdX = -Math.sin(state.yaw);
  const fwdZ = -Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  let wishX = fwdX * input.forward + rightX * input.right;
  let wishZ = fwdZ * input.forward + rightZ * input.right;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1e-4) {
    wishX /= Math.max(1, wishLen);
    wishZ /= Math.max(1, wishLen);
  }

  // Real slope-climbing physics: uphill resistance, downhill momentum & subtle gravity tug
  const slope = endlessSlope(state.pos.x, state.pos.z);
  const slopeMag = Math.hypot(slope.gx, slope.gz);
  const slopeAlign = wishLen > 1e-4 ? slope.gx * wishX + slope.gz * wishZ : 0;
  const slopeScale = state.grounded
    ? THREE.MathUtils.clamp(1.0 - slopeAlign * 0.52, 0.55, 1.24)
    : 1.0;

  const maxSpeed = (input.jog ? JOG_SPEED : WALK_SPEED) * slopeScale;
  const targetVx = wishX * maxSpeed;
  const targetVz = wishZ * maxSpeed;

  const accel = state.grounded ? GROUND_ACCEL : AIR_ACCEL;
  if (wishLen > 1e-4) {
    const blend = 1 - Math.exp(-accel * dt * 0.3);
    state.vel.x = THREE.MathUtils.lerp(state.vel.x, targetVx, blend);
    state.vel.z = THREE.MathUtils.lerp(state.vel.z, targetVz, blend);
  } else {
    const drag = state.grounded ? GROUND_FRICTION : AIR_DRAG;
    const damp = Math.exp(-drag * dt);
    state.vel.x *= damp;
    state.vel.z *= damp;
    // Slight realistic downhill drift on steeper hillsides
    if (state.grounded && slopeMag > 0.24) {
      state.vel.x -= slope.gx * 1.45 * dt;
      state.vel.z -= slope.gz * 1.45 * dt;
    }
    if (Math.hypot(state.vel.x, state.vel.z) < 0.02) {
      state.vel.x = 0;
      state.vel.z = 0;
    }
  }

  if (state.grounded) {
    state.coyoteTimer = 0.12;
  } else {
    state.coyoteTimer = Math.max(0, state.coyoteTimer - dt);
  }

  if (input.jumpPressed && state.coyoteTimer > 0) {
    state.vel.y = JUMP_SPEED;
    state.grounded = false;
    state.coyoteTimer = 0;
    // Slight upward leap launch pulse rustles nearby blossoms directly beneath your feet
    state.shock.set(state.pos.x, state.pos.z, 0.25, 0.45);
  }

  state.vel.y -= GRAVITY * dt;
  state.pos.x += state.vel.x * dt;
  state.pos.z += state.vel.z * dt;
  state.pos.y += state.vel.y * dt;

  // Iterative sliding collision resolution against endlessly wrapped trees, rose bushes, benches & rocks
  const prevX = state.pos.x;
  const prevZ = state.pos.z;
  const tile = colliders.tileSize || WORLD_TILE;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.circles.length; i++) {
      const c = colliders.circles[i];
      const wx = wrapCoord(c.x, state.pos.x, tile);
      const wz = wrapCoord(c.z, state.pos.z, tile);
      resolveCircle(state.pos, wx, wz, c.radius);
    }
    for (let i = 0; i < colliders.boxes.length; i++) {
      const b = colliders.boxes[i];
      const wx = wrapCoord(b.x, state.pos.x, tile);
      const wz = wrapCoord(b.z, state.pos.z, tile);
      resolveOrientedBox(state.pos, b, wx, wz);
    }
  }

  const corrX = state.pos.x - prevX;
  const corrZ = state.pos.z - prevZ;
  if (corrX !== 0 || corrZ !== 0) {
    const corrLen = Math.hypot(corrX, corrZ);
    const nx = corrX / corrLen;
    const nz = corrZ / corrLen;
    const into = state.vel.x * nx + state.vel.z * nz;
    if (into < 0) {
      state.vel.x -= nx * into;
      state.vel.z -= nz * into;
    }
  }

  // Exact ground height collision + spring-damper knee compression + radial landing shockwave!
  const groundY = endlessHeight(state.pos.x, state.pos.z);
  const wasGrounded = state.grounded;
  if (state.pos.y <= groundY + (wasGrounded ? 0.14 : 0.0) && state.vel.y <= 0.6) {
    if (!wasGrounded && state.vel.y < -1.8) {
      const impact = THREE.MathUtils.clamp(-state.vel.y / 11.5, 0.2, 1.15);
      // Downward impulse into spring-damper knee dip
      state.landDipVel += impact * 2.15;
      // Trigger outward radial wind/footstep gust flattening surrounding flowers & grass
      state.shock.set(state.pos.x, state.pos.z, 0.25, Math.min(1.0, 0.45 + impact * 0.6));
    }
    state.pos.y = groundY;
    state.vel.y = 0;
    state.grounded = true;
  } else {
    state.grounded = false;
  }
  state.lastGroundY = groundY;

  // Second-order damped spring for realistic weighted landing cushion & rebound
  const stiffness = 128.0;
  const damping = 16.5;
  const accelDip = -stiffness * state.landDip - damping * state.landDipVel;
  state.landDipVel += accelDip * dt;
  state.landDip = THREE.MathUtils.clamp(state.landDip + state.landDipVel * dt, -0.04, 0.28);

  // Subtle physically grounded lateral camera roll when strafing or turning
  const horizSpeed = Math.hypot(state.vel.x, state.vel.z);
  const lateralVel = state.vel.x * rightX + state.vel.z * rightZ;
  const yawRate = dt > 1e-4 ? (state.yaw - state.prevYaw) / dt : 0;
  state.prevYaw = state.yaw;
  const targetRoll = THREE.MathUtils.clamp(
    -lateralVel * 0.0042 + yawRate * 0.0065,
    -0.032,
    0.032,
  );
  state.cameraRoll = THREE.MathUtils.lerp(state.cameraRoll, targetRoll, 1 - Math.exp(-9 * dt));

  // Natural footstep head-bob matching ground velocity & jog cadence
  if (state.grounded && horizSpeed > 0.15) {
    const cadence = input.jog ? 2.15 : 1.72;
    state.bobPhase += horizSpeed * dt * cadence;
    const targetAmp = Math.min(0.068, horizSpeed * 0.0076);
    state.bobAmp = THREE.MathUtils.lerp(state.bobAmp, targetAmp, 1 - Math.exp(-10 * dt));
  } else {
    state.bobAmp *= Math.exp(-9 * dt);
  }

  // Advance radial landing shockwave ring outward across flowers & grass
  if (state.shock.w > 0.005) {
    state.shock.z += 7.8 * dt;
    state.shock.w *= Math.exp(-3.4 * dt);
    if (state.shock.w < 0.005) state.shock.w = 0;
  }

  // Multi-point decaying footstep wake trail so roses, lavender & grass bend & spring back behind you
  const airHeight = Math.max(0, state.pos.y - groundY);
  const contactStrength = Math.max(0, 1 - airHeight / 1.45);
  state.wakeSampleTimer += dt;
  const head = state.wakeTrail[0];
  const distFromHead = Math.hypot(state.pos.x - head.x, state.pos.z - head.z);
  if (distFromHead > 0.58 || state.wakeSampleTimer > 0.16) {
    state.wakeSampleTimer = 0;
    for (let i = WAKE_TRAIL_LENGTH - 1; i > 0; i--) {
      state.wakeTrail[i].copy(state.wakeTrail[i - 1]);
    }
    state.wakeTrail[0].set(state.pos.x, state.pos.y, state.pos.z, contactStrength * 0.9);
  }
  for (let i = 0; i < WAKE_TRAIL_LENGTH; i++) {
    const rate = i === 0 ? 1.55 : 2.1 + i * 0.45;
    state.wakeTrail[i].w *= Math.exp(-rate * dt);
  }
  state.wakeTrail[0].x = state.pos.x;
  state.wakeTrail[0].y = state.pos.y;
  state.wakeTrail[0].z = state.pos.z;
  state.wakeTrail[0].w = Math.max(state.wakeTrail[0].w, contactStrength * 0.92);
}
