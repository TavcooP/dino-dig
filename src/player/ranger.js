// The Field Ranger: a jointed character built from rounded shapes with a procedural walk, run,
// jump and idle, plus the movement controller (camera-relative, stays on walkable ground).
import * as THREE from 'three/webgpu';
import { clamp, damp, wrapAngle, TAU } from '../engine/util.js';
import { mergeRigidParts } from '../engine/merge.js';
import { WATER_LEVEL } from '../world/layout.js';

const COLORS = {
  shirt: '#71804c', vest: '#a98b5c', pants: '#5b5844', boots: '#3a2a1c', skin: '#c99a74',
  hat: '#b99b69', band: '#4a3524', pack: '#6c5b3b', scarf: '#b4432f', eye: '#1b1410',
};

function mat(c, rough = 0.85) {
  const m = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(c), roughness: rough, metalness: 0 });
  return m;
}

function capsule(r, len, m, y = -len / 2 - r) {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), m);
  mesh.position.y = y;
  mesh.castShadow = true;
  return mesh;
}

export class Ranger {
  constructor(scene, world) {
    this.world = world;
    this.root = new THREE.Group();
    this.root.name = 'ranger';
    this.position = this.root.position;
    this.heading = Math.PI;
    this.vel = new THREE.Vector3();
    this.speed = 0;
    this.vy = 0;
    this.onGround = true;
    this.phase = 0;
    this.idleT = 0;
    this.radius = 0.35;
    this.frozen = false;
    this.onStep = null; // (surface) => void
    this.onLand = null;
    this.build();
    scene.add(this.root);
  }

  build() {
    const M = {};
    for (const [k, c] of Object.entries(COLORS)) M[k] = mat(c);
    M.boots.roughness = 0.6;
    const body = (this.body = new THREE.Group());
    body.position.y = 0.74;
    this.root.add(body);
    // Legs.
    const leg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.1, 0, 0);
      const thigh = capsule(0.075, 0.22, M.pants, -0.18);
      const knee = new THREE.Group();
      knee.position.y = -0.37;
      const shin = capsule(0.065, 0.2, M.pants, -0.16);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.24), M.boots);
      boot.position.set(0, -0.32, 0.04);
      boot.castShadow = true;
      knee.add(shin, boot);
      hip.add(thigh, knee);
      body.add(hip);
      return { hip, knee };
    };
    this.legL = leg(1);
    this.legR = leg(-1);
    // Torso.
    const torso = (this.torso = new THREE.Group());
    body.add(torso);
    const chest = capsule(0.17, 0.2, M.shirt, 0.22);
    chest.scale.set(1, 1, 0.75);
    const vest = capsule(0.178, 0.14, M.vest, 0.24);
    vest.scale.set(1.02, 1, 0.8);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12), M.band);
    belt.position.y = 0.04;
    belt.scale.z = 0.8;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.14), M.pack);
    pack.position.set(0, 0.3, -0.17);
    pack.castShadow = true;
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 8), M.vest);
    roll.rotation.z = Math.PI / 2;
    roll.position.set(0, 0.5, -0.17);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.03, 6, 12), M.scarf);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.47;
    torso.add(chest, vest, belt, pack, roll, scarf);
    // Head and hat.
    const head = (this.head = new THREE.Group());
    head.position.y = 0.6;
    torso.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 12), M.skin);
    skull.scale.set(0.95, 1.05, 1);
    skull.castShadow = true;
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), M.skin);
    nose.position.set(0, -0.01, 0.13);
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), M.eye);
    eyeL.position.set(0.045, 0.025, 0.118);
    const eyeR = eyeL.clone();
    eyeR.position.x = -0.045;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.018, 20), M.hat);
    brim.position.y = 0.075;
    brim.castShadow = true;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.135, 0.13, 16), M.hat);
    crown.position.y = 0.14;
    crown.castShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.137, 0.137, 0.035, 16), M.band);
    band.position.y = 0.1;
    head.add(skull, nose, eyeL, eyeR, brim, crown, band);
    // Arms.
    const arm = (side) => {
      const sh = new THREE.Group();
      sh.position.set(side * 0.21, 0.47, 0);
      const upper = capsule(0.05, 0.17, M.shirt, -0.13);
      const elbow = new THREE.Group();
      elbow.position.y = -0.27;
      const fore = capsule(0.042, 0.15, M.skin, -0.12);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), M.skin);
      hand.position.y = -0.26;
      elbow.add(fore, hand);
      sh.add(upper, elbow);
      torso.add(sh);
      return { sh, elbow };
    };
    this.armL = arm(1);
    this.armR = arm(-1);
    // Soft blob shadow helps read the jump height.
    this.root.traverse((o) => { if (o.isMesh) o.receiveShadow = false; });
    this.mergeInfo = mergeRigidParts(this.root); // ~30 primitives -> one mesh per joint
  }

  /** Puts the ranger at a spot facing a heading. */
  place(x, z, heading) {
    this.position.set(x, this.world.heightAt(x, z), z);
    this.heading = heading;
    this.vel.set(0, 0, 0);
    this.vy = 0;
  }

  /**
   * @param input  { move:{x,y}, jump }
   * @param camYaw heading the camera faces
   */
  update(dt, input, camYaw) {
    const W = this.world;
    const p = this.position;
    let mx = this.frozen ? 0 : input.move.x, my = this.frozen ? 0 : input.move.y;
    const mag = Math.min(1, Math.hypot(mx, my));
    const ground = W.heightAt(p.x, p.z);
    const wet = ground < WATER_LEVEL + 0.05;
    const top = (wet ? 3.0 : 5.6);
    const target = mag * top;
    let dx = 0, dz = 0;
    if (mag > 0.05) {
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
      const rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
      dx = fx * my + rx * mx; dz = fz * my + rz * mx;
      const l = Math.hypot(dx, dz);
      dx /= l; dz /= l;
      const want = Math.atan2(dx, dz);
      this.heading += wrapAngle(want - this.heading) * damp(12, dt);
    }
    this.speed += (target - this.speed) * damp(mag > 0.05 ? 8 : 10, dt);
    const sp = this.speed;
    const vx = Math.sin(this.heading) * sp, vz = Math.cos(this.heading) * sp;
    // Try the move; slide along blockers.
    const tryMove = (ax, az) => {
      const nx = p.x + ax * dt, nz = p.z + az * dt;
      if (!W.walkable(nx, nz)) return false;
      const len = Math.hypot(ax, az) || 1;
      const probe = W.heightAt(nx + (ax / len) * 0.45, nz + (az / len) * 0.45);
      const here = W.heightAt(p.x, p.z);
      if (this.onGround && (probe - here > 0.5 || probe - here < -0.75)) return false;
      p.x = nx; p.z = nz;
      return true;
    };
    if (sp > 0.01 && !tryMove(vx, vz)) {
      if (!tryMove(vx, 0)) tryMove(0, vz);
    }
    W.resolve(p, this.radius);

    // Jump and gravity.
    if (input.jump && this.onGround && !this.frozen) {
      this.vy = 5.3;
      this.onGround = false;
      input.jump = false;
    }
    const g = W.heightAt(p.x, p.z);
    this.vy -= 16 * dt;
    p.y += this.vy * dt;
    if (p.y <= g) {
      if (!this.onGround && this.vy < -3) this.onLand?.();
      p.y = g; this.vy = 0; this.onGround = true;
    } else if (this.onGround && p.y - g < 0.35 && this.vy <= 0) {
      p.y = g; this.vy = 0; // stick to slopes when walking downhill
    } else {
      this.onGround = false;
    }
    this.root.rotation.y = this.heading;
    this.animate(dt, wet);
  }

  animate(dt, wet) {
    const sp = this.speed;
    const run = clamp((sp - 2.5) / 3);
    const moving = clamp(sp / 1.2);
    const stride = 1.05 + run * 0.65;
    const prev = this.phase;
    this.phase += (sp * dt / stride) * Math.PI;
    if (this.onGround && Math.floor(prev / Math.PI) !== Math.floor(this.phase / Math.PI) && sp > 0.5) this.onStep?.(wet ? 'water' : 'ground');
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    const swing = (0.45 + run * 0.35) * moving;
    const air = this.onGround ? 0 : 1;
    // Legs.
    this.legL.hip.rotation.x = air ? -0.5 : s * swing;
    this.legR.hip.rotation.x = air ? -0.15 : -s * swing;
    this.legL.knee.rotation.x = air ? 1.1 : Math.max(0, -c) * (0.5 + run * 0.9) * moving + 0.05;
    this.legR.knee.rotation.x = air ? 0.5 : Math.max(0, c) * (0.5 + run * 0.9) * moving + 0.05;
    // Arms swing opposite the legs.
    this.armL.sh.rotation.x = air ? -2.4 : -s * swing * 0.9;
    this.armR.sh.rotation.x = air ? -2.2 : s * swing * 0.9;
    this.armL.sh.rotation.z = air ? 0.3 : 0.08;
    this.armR.sh.rotation.z = air ? -0.3 : -0.08;
    this.armL.elbow.rotation.x = -(0.25 + run * 0.9) * (air ? 0.4 : 1);
    this.armR.elbow.rotation.x = -(0.25 + run * 0.9) * (air ? 0.4 : 1);
    // Body bob and lean.
    this.idleT += dt;
    const breathe = Math.sin(this.idleT * 2.2) * 0.008 * (1 - moving);
    this.body.position.y = 0.74 + Math.abs(c) * 0.05 * moving - 0.03 * moving + breathe;
    this.torso.rotation.x = run * 0.22 + moving * 0.05;
    this.torso.rotation.y = s * 0.12 * moving;
    this.head.rotation.x = -this.torso.rotation.x * 0.6;
    this.head.rotation.y = (1 - moving) * Math.sin(this.idleT * 0.4) * 0.35;
  }
}
