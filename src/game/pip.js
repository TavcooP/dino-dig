// Dr. Pip in 3D: a friendly parrot paleontologist built from rounded shapes, with a field hat and
// round glasses. Pip rides on the ranger's shoulder, perches, bobs and tilts its head, looks at
// the ranger, chatters while talking, and flies between spots with flapping wings.
import * as THREE from 'three/webgpu';
import { clamp, damp, lerp, smooth, wrapAngle, TAU } from '../engine/util.js';
import { mergeRigidParts } from '../engine/merge.js';

const mat = (c, r = 0.7) => new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(c), roughness: r, metalness: 0 });

function mesh(geo, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  o.castShadow = true;
  return o;
}

export class Pip {
  constructor(scene, world) {
    this.world = world;
    this.root = new THREE.Group();
    this.root.name = 'pip';
    this.build();
    this.scale = 0.85;
    this.root.scale.setScalar(this.scale);
    scene.add(this.root);
    this.mode = 'perch'; // perch | shoulder | fly
    this.perch = new THREE.Vector3();
    this.heading = 0;
    this.lookAt = null; // Vector3 to face
    this.talking = false;
    this.t = Math.random() * 10;
    this.tilt = 0;
    this.tiltT = 2;
    this.flight = null;
    this._v = new THREE.Vector3();
  }

  build() {
    const g = { green: mat('#3fae5e'), dark: mat('#2a8546'), belly: mat('#8fd694'), beak: mat('#f29a38', 0.45), black: mat('#141010', 0.3),
      white: mat('#f7f1df', 0.6), hat: mat('#cfae72', 0.9), band: mat('#6b4a2a', 0.8), blue: mat('#2f6fb8', 0.6), red: mat('#c9452f', 0.6),
      yellow: mat('#f2c94c', 0.6), foot: mat('#d9925a', 0.7), glass: mat('#6b4a2a', 0.4) };
    const S = (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
    const body = (this.body = new THREE.Group());
    body.position.y = 0.06;
    this.root.add(body);
    const torso = mesh(S(0.15), g.green, 0, 0.24, 0, 1, 1.4, 1.05);
    torso.rotation.x = 0.28;
    const belly = mesh(S(0.12), g.belly, 0, 0.2, 0.06, 0.95, 1.25, 0.8);
    belly.rotation.x = 0.28;
    body.add(torso, belly);
    // Head.
    const head = (this.head = new THREE.Group());
    head.position.set(0, 0.47, 0.06);
    body.add(head);
    head.add(mesh(S(0.115), g.green, 0, 0, 0));
    for (const s of [-1, 1]) {
      head.add(mesh(S(0.05, 10, 8), g.white, s * 0.07, 0.01, 0.06, 1, 1, 0.6));
      head.add(mesh(S(0.022, 8, 6), g.black, s * 0.085, 0.015, 0.085));
      head.add(mesh(S(0.008, 6, 4), g.white, s * 0.088, 0.024, 0.104));
      const ring = mesh(new THREE.TorusGeometry(0.036, 0.006, 6, 18), g.glass, s * 0.078, 0.015, 0.088);
      ring.rotation.y = s * 0.55;
      head.add(ring);
      head.add(mesh(S(0.03, 8, 6), g.yellow, s * 0.08, -0.05, 0.03, 1, 0.7, 0.6));
    }
    const upper = new THREE.ConeGeometry(0.045, 0.11, 10);
    upper.rotateX(Math.PI / 2 + 0.6);
    head.add(mesh(upper, g.beak, 0, -0.02, 0.13));
    const lower = (this.jaw = new THREE.Group());
    lower.position.set(0, -0.045, 0.09);
    const lg = new THREE.ConeGeometry(0.03, 0.06, 8);
    lg.rotateX(Math.PI / 2 + 0.3);
    lower.add(mesh(lg, g.beak, 0, 0, 0.03));
    head.add(lower);
    // Field hat: brim, crown and band.
    const hat = new THREE.Group();
    hat.position.set(0, 0.085, -0.005);
    hat.rotation.x = -0.12;
    hat.add(mesh(new THREE.CylinderGeometry(0.165, 0.17, 0.014, 22), g.hat, 0, 0, 0));
    hat.add(mesh(new THREE.SphereGeometry(0.1, 16, 8, 0, TAU, 0, Math.PI / 2), g.hat, 0, 0.004, 0, 1, 0.9, 1));
    hat.add(mesh(new THREE.CylinderGeometry(0.101, 0.101, 0.026, 18, 1, true), g.band, 0, 0.018, 0));
    head.add(hat);
    // Head crest feathers peeking out the back.
    for (let i = 0; i < 3; i++) {
      const f = mesh(new THREE.ConeGeometry(0.018, 0.08, 6), g.dark, (i - 1) * 0.025, 0.06, -0.1);
      f.rotation.x = -1.9;
      head.add(f);
    }
    // Wings (pivot at the shoulder).
    this.wings = [];
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(s * 0.13, 0.34, -0.01);
      const blade = mesh(S(0.1, 12, 10), g.dark, s * 0.02, -0.12, -0.02, 0.32, 1.45, 0.95);
      const tip = mesh(S(0.07, 10, 8), g.blue, s * 0.02, -0.25, -0.05, 0.3, 1.2, 0.8);
      const band = mesh(S(0.06, 10, 8), g.red, s * 0.025, -0.05, 0.01, 0.3, 0.6, 0.8);
      w.add(blade, tip, band);
      body.add(w);
      this.wings.push({ g: w, s });
    }
    // Long tail feathers.
    const tail = (this.tail = new THREE.Group());
    tail.position.set(0, 0.12, -0.11);
    for (const [x, c, l, r] of [[-0.03, g.blue, 0.34, -0.14], [0, g.red, 0.4, 0], [0.03, g.blue, 0.34, 0.14]]) {
      const f = mesh(new THREE.BoxGeometry(0.045, l, 0.012), c, x, -l / 2, 0);
      f.rotation.z = r;
      tail.add(f);
    }
    tail.rotation.x = -0.55;
    body.add(tail);
    // Feet.
    for (const s of [-1, 1]) {
      const f = mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.09, 6), g.foot, s * 0.05, 0.04, 0.02);
      this.root.add(f);
      const toes = mesh(new THREE.BoxGeometry(0.05, 0.015, 0.07), g.foot, s * 0.05, 0.0, 0.035);
      this.root.add(toes);
    }
    this.mergeInfo = mergeRigidParts(this.root); // ~20 primitives -> one mesh per moving part
  }

  /** Sits at a point (a perch top), facing a heading. */
  sitAt(p, heading = this.heading) {
    this.mode = 'perch';
    this.perch.copy(p);
    this.root.position.copy(p);
    this.heading = heading;
    this.scale = 0.85; // placed, not flown: no easing
  }

  rideShoulder(ranger) { this.mode = 'shoulder'; this.ranger = ranger; this.scale = 0.55; }

  /** Flies to a point; resolves on landing. */
  flyTo(to, { heading, speed = 8, height } = {}) {
    const from = this.root.position.clone();
    const d = from.distanceTo(to);
    const dur = clamp(d / speed, 1.2, 16);
    this.mode = 'fly';
    this.flight?.resolve(); // a new flight replaces the old one: let anyone waiting on it go on
    return new Promise((resolve) => {
      this.flight = { from, to: to.clone(), t: 0, dur, arc: height ?? clamp(3 + d * 0.12, 3, 26), heading, resolve };
    });
  }

  update(dt, camera) {
    this.t += dt;
    const R = this.root;
    let flap = 0;
    if (this.mode === 'shoulder' && this.ranger) {
      const r = this.ranger;
      const h = r.heading;
      // Left shoulder of the ranger (right = (-cos h, sin h)).
      const ox = Math.cos(h) * 0.2, oz = -Math.sin(h) * 0.2;
      R.position.set(r.position.x + ox - Math.sin(h) * 0.02, r.position.y + 1.37 + (r.body ? r.body.position.y - 0.74 : 0), r.position.z + oz - Math.cos(h) * 0.02);
      this.heading = h;
    }
    // Smaller on the shoulder; ease the size so take-off and landing don't pop.
    this.scale += ((this.mode === 'shoulder' && this.ranger ? 0.55 : 0.85) - this.scale) * damp(4, dt);
    R.scale.setScalar(this.scale);
    if (this.mode === 'fly' && this.flight) {
      const f = this.flight;
      f.t += dt;
      const k = clamp(f.t / f.dur);
      const e = smooth(k);
      const x = lerp(f.from.x, f.to.x, e), z = lerp(f.from.z, f.to.z, e);
      let y = lerp(f.from.y, f.to.y, e) + Math.sin(Math.PI * k) * f.arc;
      const clear = smooth(clamp(k / 0.2)) * smooth(clamp((1 - k) / 0.2));
      y = Math.max(y, this.world.heightAt(x, z) + 1 + clear * Math.min(f.arc, 14));
      const dx = f.to.x - f.from.x, dz = f.to.z - f.from.z;
      const want = Math.atan2(dx, dz);
      this.heading += wrapAngle(want - this.heading) * damp(5, dt);
      R.position.set(x, y, z);
      flap = 1;
      this.body.rotation.x = 0.5 * Math.sin(Math.PI * k);
      if (k >= 1) {
        this.flight = null;
        this.mode = 'perch';
        this.perch.copy(f.to);
        if (f.heading !== undefined) this.heading = f.heading;
        this.body.rotation.x = 0;
        f.resolve();
      }
    } else if (this.mode === 'perch') {
      R.position.copy(this.perch);
      if (this.lookAt) {
        const want = Math.atan2(this.lookAt.x - R.position.x, this.lookAt.z - R.position.z);
        this.heading += wrapAngle(want - this.heading) * damp(2.5, dt);
      }
      this.body.rotation.x += (0 - this.body.rotation.x) * damp(5, dt);
    }
    R.rotation.y = this.heading;
    // Wings: fast flaps in flight, folded (with a little shuffle) when sitting.
    const ang = flap ? Math.sin(this.t * 22) * 1.15 + 0.35 : 0.12 + Math.max(0, Math.sin(this.t * 0.7)) ** 30 * 0.6;
    for (const w of this.wings) {
      w.g.rotation.z = w.s * ang;
      w.g.rotation.x = flap ? 0.25 : 0;
    }
    // Head: tilts now and then, looks at the camera while talking, beak chatters.
    this.tiltT -= dt;
    if (this.tiltT <= 0) { this.tilt = (Math.random() - 0.5) * 0.7; this.tiltT = 1.5 + Math.random() * 3; }
    this.head.rotation.z += (this.tilt - this.head.rotation.z) * damp(6, dt);
    let headYaw = 0;
    if (camera && (this.talking || this.mode === 'shoulder')) {
      const cx = camera.position.x - R.position.x, cz = camera.position.z - R.position.z;
      headYaw = clamp(wrapAngle(Math.atan2(cx, cz) - this.heading), -1.2, 1.2);
      if (!this.talking) headYaw *= 0.4;
    }
    this.head.rotation.y += (headYaw - this.head.rotation.y) * damp(5, dt);
    this.jaw.rotation.x = this.talking ? Math.max(0, Math.sin(this.t * 17)) * 0.45 : 0;
    this.body.position.y = 0.06 + (this.talking ? Math.abs(Math.sin(this.t * 8.5)) * 0.015 : Math.sin(this.t * 2) * 0.006);
    this.tail.rotation.x = -0.55 + Math.sin(this.t * 1.7) * 0.05 + (flap ? 0.4 : 0);
  }
}
