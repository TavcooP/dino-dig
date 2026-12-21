// Dinosaurs: loads the species models, gives them a procedural skin (scales, blotches and lighter
// bellies, no textures needed), blends idle/walk/run by speed, turns heads toward things they look
// at, and keeps feet on the ground.
import * as THREE from 'three/webgpu';
import {
  uniform, positionGeometry, vec3, float, mix, smoothstep, normalView, positionView, normalize, dot,
  pow, max, mx_worley_noise_float, mx_noise_float, attribute,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { assets } from '../engine/assets.js';
import { clamp, damp, wrapAngle } from '../engine/util.js';

// Native model sizes are large (Quaternius units); scale brings them to life size.
export const SPECIES = {
  triceratops: {
    name: 'Triceratops', file: 'triceratops.json', scale: 0.4, height: 9.43,
    walk: 1.7, run: 5.5, turn: 0.9, len: 8, bodyR: 0.15, voice: 'low',
    skin: { freq: 1.6, belly: [0.72, 0.62, 0.48], gain: 1.45 },
    tints: [[1, 1, 1], [1.08, 1.0, 0.9], [0.92, 0.98, 1.05]],
  },
  parasaurolophus: {
    name: 'Parasaurolophus', file: 'parasaurolophus.json', scale: 0.74, height: 5.68,
    walk: 1.9, run: 6.5, turn: 1.1, len: 9, bodyR: 0.1, voice: 'horn',
    skin: { freq: 2.4, belly: [0.78, 0.74, 0.55], gain: 1.4 },
    tints: [[1, 1, 1], [1.1, 1.0, 0.85], [0.95, 1.05, 0.95]],
  },
  apatosaurus: {
    name: 'Apatosaurus', file: 'apatosaurus.json', scale: 0.6, height: 11.68,
    walk: 1.6, run: 3.8, turn: 0.45, len: 28, bodyR: 0.085, voice: 'deep',
    skin: { freq: 0.75, belly: [0.66, 0.6, 0.5], gain: 1.6 },
    tints: [[1, 1, 1], [1.05, 1.0, 0.92], [0.94, 0.97, 1.02]],
  },
};

const lib = new Map();

/** Loads and prepares the models (shared materials per species and part). */
export async function loadSpecies(base = 'assets/models/dinos/') {
  await Promise.all(Object.entries(SPECIES).map(async ([key, def]) => {
    const gltf = await assets.gltf(base + def.file);
    const scene = gltf.scene;
    const tint = uniform(new THREE.Color(1, 1, 1)).onObjectUpdate(({ object }) => object.userData.tint || WHITE);
    const mat = skinMaterial(def, tint);
    mergeParts(scene, def);
    scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false; // skinned bounds do not follow the animation
      o.material = mat;
    });
    const clips = {};
    for (const c of gltf.animations) clips[c.name] = c;
    lib.set(key, { scene, clips, def });
  }));
}

const WHITE = new THREE.Color(1, 1, 1);

/**
 * Merges the 2-4 skinned parts of each model (body, horns, eyes...) into one mesh, so each
 * dinosaur is one draw call. Each part's base colour moves into a per-vertex colour.
 */
function mergeParts(scene, def) {
  const groups = new Map();
  scene.traverse((o) => { if (o.isSkinnedMesh) { if (!groups.has(o.parent)) groups.set(o.parent, []); groups.get(o.parent).push(o); } });
  for (const [parent, parts] of groups) {
    const first = parts[0];
    const geos = parts.map((m) => {
      const g = m.geometry.clone();
      const n = g.attributes.position.count, c = m.material.color.clone().multiplyScalar(def.skin.gain);
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight', 'color'].includes(k)) g.deleteAttribute(k);
      return g;
    });
    const same = parts.every((m) => m.skeleton === first.skeleton && m.bindMatrix.equals(first.bindMatrix) && m.matrix.equals(first.matrix));
    const merged = same && mergeGeometries(geos, false);
    if (!merged) { parts.forEach((m, i) => { m.geometry.dispose(); m.geometry = geos[i]; }); continue; } // keep the parts, coloured
    const mesh = new THREE.SkinnedMesh(merged, first.material);
    mesh.name = first.name;
    mesh.matrix.copy(first.matrix);
    mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    parent.add(mesh);
    mesh.bind(first.skeleton, first.bindMatrix);
    for (const m of parts) { parent.remove(m); m.geometry.dispose(); }
    for (const g of geos) g.dispose();
  }
}

function skinMaterial(def, tint) {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = def.name;
  const base = attribute('color', 'vec3');
  const p = positionGeometry; // bind pose: the pattern stays put on the body while it moves
  const f = def.skin.freq;
  const cells = mx_worley_noise_float(p.mul(f));
  const scales = smoothstep(0.08, 0.42, cells);
  const blotch = mx_noise_float(p.mul(f * 0.22)).mul(0.5).add(0.5);
  const yN = p.y.div(def.height);
  const belly = smoothstep(0.42, 0.2, yN);
  const back = smoothstep(0.55, 0.85, yN);
  let c = base.mul(scales.mul(0.24).add(0.78)).mul(blotch.mul(0.3).add(0.85));
  c = mix(c, c.mul(vec3(...def.skin.belly)).mul(1.7), belly.mul(0.75));
  c = c.mul(float(1).sub(back.mul(0.22)));
  m.colorNode = c.mul(tint);
  m.roughnessNode = mix(float(0.62), float(0.85), scales);
  m.metalnessNode = float(0);
  // A soft rim of sky light keeps silhouettes readable against dark jungle.
  const v = normalize(positionView).negate();
  const rim = pow(float(1).sub(max(dot(normalView, v), 0)), 3);
  m.emissiveNode = vec3(0.32, 0.3, 0.28).mul(rim).mul(0.12);
  return m;
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qp = new THREE.Quaternion();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

export class Dino {
  constructor(species, opts = {}) {
    const L = lib.get(species);
    if (!L) throw new Error(`species not loaded: ${species}`);
    this.species = species;
    this.def = L.def;
    this.baby = !!opts.baby;
    this.size = (opts.size ?? 1) * (this.baby ? 0.3 : 1);
    this.root = new THREE.Group();
    this.root.name = species;
    this.model = cloneSkinned(L.scene);
    this.model.scale.setScalar(this.def.scale * this.size);
    this.root.add(this.model);
    const t = this.def.tints[(opts.variant ?? 0) % this.def.tints.length];
    this.tint = new THREE.Color(...t);
    if (this.baby) this.tint.multiplyScalar(1.12);
    this.model.traverse((o) => { if (o.isMesh) o.userData.tint = this.tint; });
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const name of ['Idle', 'Walk', 'Run']) {
      const a = this.mixer.clipAction(L.clips[name]);
      a.play();
      a.setEffectiveWeight(name === 'Idle' ? 1 : 0);
      a.time = Math.random() * L.clips[name].duration;
      this.actions[name] = a;
    }
    this.jumpAction = this.mixer.clipAction(L.clips.Jump);
    this.jumpAction.setLoop(THREE.LoopOnce, 1);
    this.jumpAction.clampWhenFinished = false;
    this.speed = 0;
    this.head = this.model.getObjectByName('Head');
    this.headScale = this.head ? this.head.scale.x : 1;
    this.neck = this.model.getObjectByName('Neck');
    this.look = { target: new THREE.Vector3(), weight: 0, want: 0 };
    this.graze = 0; // 0..1 head lowered to eat
    this.pitch = 0;
    this.animScale = 1 / Math.sqrt(this.size); // small bodies take quicker steps
  }

  get position() { return this.root.position; }

  hop() {
    const a = this.jumpAction;
    a.reset();
    a.setEffectiveWeight(1);
    a.fadeIn(0.15);
    a.play();
  }

  lookAt(point, weight = 1) {
    if (point) this.look.target.copy(point);
    this.look.want = point ? weight : 0;
  }

  /** Places the body on the terrain, tilted to match the slope. */
  ground(terrain, dt, heading) {
    const p = this.root.position;
    const half = this.def.len * this.size * 0.35;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const hf = terrain.heightAt(p.x + fx * half, p.z + fz * half);
    const hb = terrain.heightAt(p.x - fx * half, p.z - fz * half);
    const h = terrain.heightAt(p.x, p.z);
    p.y = Math.min(h, (hf + hb) / 2 + 0.05) - 0.05 * this.size;
    const pitch = clamp(Math.atan2(hb - hf, half * 2), -0.35, 0.35);
    this.pitch += (pitch - this.pitch) * damp(6, dt);
    this.root.rotation.set(0, heading, 0);
    this.model.rotation.x = this.pitch;
  }

  update(dt) {
    const d = this.def, s = this.speed / this.size ** 0.5;
    let wi, ww, wr;
    if (s < d.walk) { const k = s / d.walk; wi = 1 - k; ww = k; wr = 0; }
    else { const k = clamp((s - d.walk) / (d.run - d.walk)); wi = 0; ww = 1 - k; wr = k; }
    const jw = this.jumpAction.isRunning() ? this.jumpAction.getEffectiveWeight() : 0;
    const rest = 1 - jw;
    this.actions.Idle.setEffectiveWeight(wi * rest);
    this.actions.Walk.setEffectiveWeight(ww * rest);
    this.actions.Run.setEffectiveWeight(wr * rest);
    this.actions.Walk.timeScale = Math.max(0.6, s / d.walk) * this.animScale;
    this.actions.Run.timeScale = Math.max(0.7, s / d.run) * this.animScale;
    this.actions.Idle.timeScale = this.animScale * 0.9;
    this.mixer.update(dt);

    // Head and neck turn toward what the dinosaur is looking at (or down to graze).
    const L = this.look;
    L.weight += (L.want - L.weight) * damp(3, dt);
    if (this.head && (L.weight > 0.01 || this.graze > 0.01)) {
      this.model.updateMatrixWorld(true);
      this.head.getWorldPosition(_v);
      let yaw = 0, pitch = 0;
      if (L.weight > 0.01) {
        _v2.copy(L.target).sub(_v);
        const inv = this.root.rotation.y;
        const lx = _v2.x * Math.cos(-inv) + _v2.z * Math.sin(-inv);
        const lz = -_v2.x * Math.sin(-inv) + _v2.z * Math.cos(-inv);
        yaw = clamp(wrapAngle(Math.atan2(lx, lz)), -1.1, 1.1) * L.weight;
        pitch = clamp(Math.atan2(_v2.y, Math.hypot(lx, lz)), -0.5, 0.45) * L.weight;
      }
      pitch -= this.graze * 0.7;
      this.turnBone(this.neck, yaw * 0.5, pitch * 0.5);
      this.turnBone(this.head, yaw * 0.5, pitch * 0.5);
    }
    if (this.baby && this.head) this.head.scale.setScalar(this.headScale * 1.45);
  }

  /** Rotates a bone by a yaw (around world up) and pitch (around the body's side axis). */
  turnBone(bone, yaw, pitch) {
    if (!bone) return;
    bone.getWorldQuaternion(_q);
    const side = _v2.set(1, 0, 0).applyQuaternion(this.root.quaternion);
    _q2.setFromAxisAngle(_up, yaw);
    _qp.setFromAxisAngle(side, -pitch);
    _q2.multiply(_qp).multiply(_q);
    bone.parent.getWorldQuaternion(_qp).invert();
    bone.quaternion.copy(_qp.multiply(_q2));
    bone.updateMatrixWorld(true);
  }
}
