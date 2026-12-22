// Ambient life: fireflies drifting through the jungle and flocks of birds circling over the valley.
// Both are single meshes (2 draw calls) and cheap: fireflies are billboards animated on the GPU,
// birds are one merged mesh whose few vertices are flapped on the CPU each frame.
import * as THREE from 'three/webgpu';
import {
  attribute, positionLocal, positionWorld, cameraPosition, cameraWorldMatrix, vec3, vec4, float, sin, cos, pow, max,
  mix, smoothstep, dot, length, exp, time, uniform, vertexColor,
} from 'three/tsl';
import { rng, TAU, clamp, smoothstep as sstep } from '../engine/util.js';
import { jungleFactor } from './terrain.js';

const FLY_MAX = 150;
const FLY_RADIUS = 30; // fireflies live within this distance of the player

export class Ambient {
  constructor(scene, terrain, quality) {
    this.scene = scene;
    this.terrain = terrain;
    this.quality = quality;
    this.t = 0;
    this.gain = uniform(0);
    this.buildFireflies();
    this.buildBirds();
  }

  // ---- Fireflies --------------------------------------------------------------------------------
  buildFireflies() {
    const N = FLY_MAX, r = rng(41);
    const pos = new Float32Array(N * 4 * 3), corner = new Float32Array(N * 4 * 2);
    const seed = new Float32Array(N * 4), live = new Float32Array(N * 4), idx = new Uint16Array(N * 6);
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    this.flies = [];
    for (let i = 0; i < N; i++) {
      const s = r();
      for (let k = 0; k < 4; k++) {
        corner.set(C[k], (i * 4 + k) * 2);
        seed[i * 4 + k] = s;
      }
      idx.set([0, 1, 2, 0, 2, 3].map((v) => v + i * 4), i * 6);
      this.flies.push({ x: 0, y: -500, z: 0, live: 0 });
    }
    const g = new THREE.BufferGeometry();
    this.flyPos = new THREE.BufferAttribute(pos, 3);
    this.flyLive = new THREE.BufferAttribute(live, 1);
    this.flyPos.setUsage(THREE.DynamicDrawUsage);
    this.flyLive.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.flyPos);
    g.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    g.setAttribute('live', this.flyLive);
    g.setIndex(new THREE.BufferAttribute(idx, 1));

    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const cr = attribute('corner', 'vec2'), sd = attribute('seed', 'float'), lv = attribute('live', 'float');
    const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz, up = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
    // A lazy wander around the home point, different for every firefly.
    const ph = sd.mul(61.7);
    const wander = vec3(
      sin(time.mul(0.45).add(ph)).add(sin(time.mul(0.9).add(ph.mul(1.7))).mul(0.5)),
      sin(time.mul(0.6).add(ph.mul(2.3))).mul(0.45),
      cos(time.mul(0.4).add(ph.mul(1.3))).add(cos(time.mul(0.8).add(ph.mul(0.6))).mul(0.5)),
    ).mul(0.9);
    const center = positionLocal.add(wander);
    m.positionNode = center.add(right.mul(cr.x).mul(0.34)).add(up.mul(cr.y).mul(0.34));
    // Blink slowly, mostly dim with a bright pulse; fade out near the camera and at the edge of range.
    const blink = pow(max(sin(time.mul(sd.mul(1.1).add(1.5)).add(ph)), 0), 2.5).mul(0.85).add(0.2);
    const r2 = dot(cr, cr);
    const glow = exp(r2.mul(-4.5)).add(exp(r2.mul(-26)).mul(1.5));
    const dist = length(positionWorld.sub(cameraPosition));
    const fade = smoothstep(0.8, 2.5, dist).mul(smoothstep(FLY_RADIUS + 4, FLY_RADIUS - 8, dist));
    m.colorNode = mix(vec3(0.55, 1.0, 0.25), vec3(1.0, 0.95, 0.5), exp(r2.mul(-18))).mul(4.5);
    m.opacityNode = glow.mul(blink).mul(fade).mul(lv).mul(this.gain);
    this.flyMesh = new THREE.Mesh(g, m);
    this.flyMesh.frustumCulled = false;
    this.flyMesh.renderOrder = 5;
    this.flyMesh.matrixAutoUpdate = false;
    this.scene.add(this.flyMesh);
  }

  /** Puts a firefly somewhere new near the player (in the jungle); returns false if it found no spot. */
  placeFly(f, px, pz, minD) {
    for (let tries = 0; tries < 4; tries++) {
      const a = Math.random() * TAU, d = minD + Math.random() * (FLY_RADIUS - 4 - minD);
      const x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      if (jungleFactor(x, z) < 0.3) continue;
      f.x = x; f.z = z;
      f.y = this.terrain.heightAt(x, z) + 0.5 + Math.random() * Math.random() * 3.2;
      f.live = 1;
      return true;
    }
    f.live = 0;
    return false;
  }

  updateFireflies(dt, focus, jungle) {
    const want = Math.round(FLY_MAX * clamp(this.quality.config.foliage, 0.3, 1));
    this.gain.value += (smoothstep01(0.12, 0.6, jungle) - this.gain.value) * Math.min(1, dt * 2);
    const active = this.gain.value > 0.01;
    this.flyMesh.visible = active;
    if (!active) return;
    let budget = this.firstFly ? 14 : 400;
    this.firstFly = true;
    for (let i = 0; i < FLY_MAX && budget > 0; i++) {
      const f = this.flies[i];
      const off = i >= want;
      const far = Math.hypot(f.x - focus.x, f.z - focus.z) > FLY_RADIUS - 2;
      if (!off && f.live && !far) continue;
      if (off) { if (!f.live) continue; f.live = 0; } else { budget--; this.placeFly(f, focus.x, focus.z, f.live ? FLY_RADIUS * 0.55 : 3); }
      for (let k = 0; k < 4; k++) {
        this.flyPos.setXYZ(i * 4 + k, f.x, f.y, f.z);
        this.flyLive.setX(i * 4 + k, f.live);
      }
      this.flyPos.needsUpdate = true;
      this.flyLive.needsUpdate = true;
    }
  }

  // ---- Birds ------------------------------------------------------------------------------------
  buildBirds() {
    // One flock = a loop in the sky (center, radii, speed) and a few birds in a loose V.
    const defs = [
      { cx: -20, cz: 35, rx: 80, rz: 55, speed: 9, dir: 1, n: 7, size: 1.9, lift: 40 },
      { cx: 70, cz: -15, rx: 70, rz: 45, speed: 7.5, dir: -1, n: 5, size: 1.8, lift: 48 },
      { cx: 0, cz: 15, rx: 120, rz: 75, speed: 11, dir: 1, n: 3, size: 2.1, lift: 64 },
    ];
    this.flocks = [];
    let total = 0;
    for (const [fi, d] of defs.entries()) {
      const birds = [];
      for (let i = 0; i < d.n; i++) {
        const rank = Math.ceil(i / 2), side = i === 0 ? 0 : (i % 2 ? 1 : -1);
        birds.push({ ox: side * rank * 2.9, oz: -rank * 2.4, ph: i * 1.9 + fi, base: total });
        total++;
      }
      this.flocks.push({ ...d, birds, theta: fi * 2.1, y: null });
    }
    const V = 14, T = 8;
    this.birdCount = total;
    const pos = new Float32Array(total * V * 3), col = new Float32Array(total * V * 3), nor = new Float32Array(total * V * 3);
    const idx = new Uint16Array(total * T * 3);
    // Body, then for each wing: A root-front, B root-back, C mid-front, D mid-back, E tip.
    const cream = [0.93, 0.89, 0.8], dark = [0.16, 0.15, 0.18], tail = [0.7, 0.66, 0.6];
    const colors = [cream, tail, cream, cream, cream, cream, cream, dark, dark, cream, cream, cream, dark, dark];
    const tris = [[0, 2, 1], [0, 1, 3], [4, 6, 7], [4, 7, 5], [6, 8, 7], [9, 11, 12], [9, 12, 10], [11, 13, 12]];
    for (let b = 0; b < total; b++) {
      for (let v = 0; v < V; v++) {
        col.set(colors[v], (b * V + v) * 3);
        nor.set([0, 1, 0], (b * V + v) * 3);
      }
      tris.forEach((tr, k) => idx.set(tr.map((v) => v + b * V), (b * T + k) * 3));
    }
    const g = new THREE.BufferGeometry();
    this.birdPos = new THREE.BufferAttribute(pos, 3);
    this.birdPos.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.birdPos);
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, flatShading: true });
    m.emissiveNode = vertexColor().mul(0.32); // a little self-glow so they read against the dark hills
    this.birdMesh = new THREE.Mesh(g, m);
    this.birdMesh.frustumCulled = false;
    this.birdMesh.castShadow = false;
    this.scene.add(this.birdMesh);
  }

  updateBirds(dt) {
    const t = this.t, P = this.birdPos;
    for (const [fi, f] of this.flocks.entries()) {
      const avgR = (f.rx + f.rz) / 2;
      f.theta += (f.dir * f.speed / avgR) * dt;
      const th = f.theta, cx = f.cx + Math.cos(th) * f.rx, cz = f.cz + Math.sin(th) * f.rz;
      const vx = -Math.sin(th) * f.rx * f.dir, vz = Math.cos(th) * f.rz * f.dir;
      const psi = Math.atan2(vx, vz), sn = Math.sin(psi), cs = Math.cos(psi);
      const ground = this.terrain.heightAt(cx, cz) + f.lift;
      f.y = f.y === null ? ground : f.y + (ground - f.y) * Math.min(1, dt * 0.5);
      const bank = -clamp((f.dir * f.speed / avgR) * 7, -0.45, 0.45), cb = Math.cos(bank), sb = Math.sin(bank);
      const S = f.size;
      for (const b of f.birds) {
        const flapRate = 6.4 + Math.sin(b.ph * 3.1) * 0.5;
        const amp = 0.2 + 0.8 * sstep(-0.35, 0.35, Math.sin(t * 0.33 + b.ph + fi * 1.3)); // now and then they glide
        const ph = t * flapRate + b.ph;
        const y1 = 0.08 + Math.sin(ph) * 0.3 * amp, y2 = 0.14 + Math.sin(ph - 0.9) * 0.78 * amp;
        const bob = Math.sin(t * 0.8 + b.ph * 2.3) * 1.1;
        // Place the formation offset in the flock's heading frame, then the bird's own shape on top.
        const bx = cx + (b.ox * cs + b.oz * sn), bz = cz + (-b.ox * sn + b.oz * cs), by = f.y + bob;
        const verts = [
          [0, 0.02, 0.62], [0, 0, -0.62], [-0.1, 0.02, 0.0], [0.1, 0.02, 0.0],
          [-0.1, 0.03, 0.26], [-0.1, 0.03, -0.24], [-0.95, y1, 0.3], [-0.85, y1, -0.2], [-1.75, y2, -0.08],
          [0.1, 0.03, 0.26], [0.1, 0.03, -0.24], [0.95, y1, 0.3], [0.85, y1, -0.2], [1.75, y2, -0.08],
        ];
        for (let v = 0; v < 14; v++) {
          const [x, y, z] = verts[v];
          const rx = (x * cb - y * sb) * S, ry = (x * sb + y * cb) * S, rz = z * S;
          P.setXYZ(b.base * 14 + v, bx + rx * cs + rz * sn, by + ry, bz - rx * sn + rz * cs);
        }
      }
    }
    P.needsUpdate = true;
  }

  update(dt, focus, jungle) {
    this.t += dt;
    this.updateFireflies(dt, focus, jungle);
    this.updateBirds(dt);
  }
}

const smoothstep01 = (a, b, v) => sstep(a, b, v);
