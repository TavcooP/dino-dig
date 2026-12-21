// Hand-built props: the ranger camp, the baby pen, the dig site and the overlook railing.
// Everything is simple geometry merged per material, so the whole set costs a few draw calls.
import * as THREE from 'three/webgpu';
import {
  positionWorld, texture, uv, vec3, float, mix, smoothstep, sin, time, mx_noise_float, positionLocal,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SPOTS } from './layout.js';
import { rng, TAU } from '../engine/util.js';

class Batch {
  constructor() { this.parts = new Map(); }
  add(geo, mat, x, y, z, ry = 0, rx = 0, rz = 0, s = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s));
    g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
  }
  build(group, { cast = true } = {}) {
    for (const [mat, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  }
}

function woodMaterial(t, tint) {
  const m = new THREE.MeshStandardNodeMaterial();
  m.map = t.bark;
  m.color.set(tint);
  m.roughness = 0.85;
  return m;
}

function plainMaterial(color, rough = 0.8, noiseAmt = 0.12, double = false) {
  const m = new THREE.MeshStandardNodeMaterial({ side: double ? THREE.DoubleSide : THREE.FrontSide });
  const n = mx_noise_float(positionWorld.mul(1.7)).mul(noiseAmt).add(1);
  m.colorNode = vec3(...new THREE.Color(color).toArray()).mul(n);
  m.roughnessNode = float(rough);
  m.metalnessNode = float(0);
  return m;
}

function signTexture(lines, w = 512, h = 192) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#6b4a2b';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) {
    g.strokeStyle = `rgba(40,25,10,${0.15 + Math.random() * 0.15})`;
    g.lineWidth = 2 + Math.random() * 3;
    g.beginPath(); g.moveTo(0, Math.random() * h); g.bezierCurveTo(w * 0.3, Math.random() * h, w * 0.7, Math.random() * h, w, Math.random() * h); g.stroke();
  }
  g.strokeStyle = '#3c2814'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = '#f6e7c8';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const size = lines.length > 1 ? 54 : 72;
  g.font = `700 ${size}px Lexend, Atkinson Hyperlegible, sans-serif`;
  lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export class Props {
  constructor(scene, terrain, textures) {
    this.scene = scene;
    this.T = terrain;
    this.t = textures;
    this.group = new THREE.Group();
    this.group.name = 'props';
    this.colliders = [];
    this.anchors = {}; // named points used by gameplay (perch, trough, basket, tiles, ...)
    this.updaters = [];
  }

  h(x, z) { return this.T.heightAt(x, z); }

  build() {
    const t = this.t;
    this.mat = {
      wood: woodMaterial(t, '#c9a27a'),
      darkWood: woodMaterial(t, '#7b5a3e'),
      canvas: plainMaterial('#b9a57c', 0.9, 0.08, true),
      canvasDark: plainMaterial('#6f6a4c', 0.9, 0.08, true),
      rope: plainMaterial('#a88c5e', 0.95, 0.2),
      stone: plainMaterial('#77736a', 0.9, 0.25),
      metal: plainMaterial('#4a4a48', 0.45, 0.05),
      hay: plainMaterial('#c9a74f', 0.95, 0.3),
      red: plainMaterial('#9c2f24', 0.6, 0.05),
      dirt: plainMaterial('#5a4330', 0.95, 0.35),
    };
    const B = new Batch();
    this.camp(B);
    this.pen(B);
    this.dig(B);
    this.overlook(B);
    B.build(this.group);
    this.scene.add(this.group);
    return this;
  }

  post(B, mat, x, z, h = 1.2, r = 0.09, y0 = null) {
    const y = y0 ?? this.h(x, z);
    B.add(new THREE.CylinderGeometry(r * 0.85, r, h + 0.4, 6), mat, x, y + h / 2 - 0.2, z);
    return y;
  }

  rail(B, mat, ax, az, ay, bx, bz, by, r = 0.05) {
    const len = Math.hypot(bx - ax, bz - az, by - ay);
    const g = new THREE.CylinderGeometry(r, r, len, 5);
    g.rotateZ(Math.PI / 2);
    const ry = -Math.atan2(bz - az, bx - ax);
    const rz = Math.atan2(by - ay, Math.hypot(bx - ax, bz - az));
    B.add(g, mat, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, ry, 0, rz);
  }

  /** A wooden sign at (x, z) readable from the point (fx, fz). */
  sign(lines, x, z, fx, fz, h = 1.6) {
    const y = this.h(x, z);
    const faceYaw = Math.atan2(fx - x, fz - z);
    const tex = signTexture(lines);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 0.06), [
      this.mat.darkWood, this.mat.darkWood, this.mat.darkWood, this.mat.darkWood,
      new THREE.MeshStandardNodeMaterial({ map: tex, roughness: 0.8 }), this.mat.darkWood,
    ]);
    board.position.set(x, y + h, z);
    board.rotation.y = faceYaw;
    board.castShadow = true;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, h + 0.3, 6), this.mat.darkWood);
    pole.position.set(x, y + (h + 0.3) / 2 - 0.15, z);
    pole.castShadow = true;
    this.group.add(board, pole);
  }

  camp(B) {
    const { x: cx, z: cz } = SPOTS.camp;
    const y = this.h(cx, cz);
    const m = this.mat;
    // A-frame tent.
    const tx = cx - 5, tz = cz - 3.5, ty = this.h(tx, tz), tr = 0.5;
    const w = 3.2, L = 4, H = 2.3;
    const roof = new THREE.BufferGeometry();
    const v = [-w / 2, 0, -L / 2, 0, H, -L / 2, 0, H, L / 2, -w / 2, 0, L / 2, w / 2, 0, -L / 2, w / 2, 0, L / 2, 0, H, L / 2, 0, H, -L / 2];
    roof.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    roof.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]);
    roof.computeVertexNormals();
    B.add(roof, m.canvas, tx, ty + 0.05, tz, tr);
    const back = new THREE.BufferGeometry();
    back.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, -L / 2, w / 2, 0, -L / 2, 0, H, -L / 2], 3));
    back.setIndex([0, 1, 2]);
    back.computeVertexNormals();
    B.add(back, m.canvasDark, tx, ty + 0.05, tz, tr);
    for (const s of [-1, 1]) B.add(new THREE.CylinderGeometry(0.04, 0.04, H + 0.1, 5), m.darkWood, tx + Math.sin(tr) * s * L / 2, ty + H / 2, tz + Math.cos(tr) * s * L / 2);
    this.colliders.push({ x: tx, z: tz, r: 2.2 });

    // Table with a lantern and a field notebook.
    const bx = cx + 2.5, bz = cz - 4.5, by = this.h(bx, bz);
    B.add(new THREE.BoxGeometry(2.2, 0.08, 1.0), m.wood, bx, by + 0.9, bz, 0.3);
    for (const [dx, dz] of [[-1, -0.42], [1, -0.42], [-1, 0.42], [1, 0.42]]) {
      const c = Math.cos(0.3), s = Math.sin(0.3);
      B.add(new THREE.BoxGeometry(0.08, 0.9, 0.08), m.darkWood, bx + dx * c + dz * s, by + 0.45, bz - dx * s + dz * c);
    }
    B.add(new THREE.BoxGeometry(0.5, 0.05, 0.36), m.red, bx - 0.4, by + 0.965, bz + 0.1, 0.5);
    this.colliders.push({ x: bx, z: bz, r: 1.2 });
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.26, 8), new THREE.MeshStandardNodeMaterial({ color: 0x222222, emissive: new THREE.Color(1.0, 0.65, 0.3), emissiveIntensity: 2.2 }));
    lantern.position.set(bx + 0.6, by + 1.07, bz - 0.1);
    this.group.add(lantern);

    // Crates.
    for (const [dx, dz, s, r] of [[-1.5, -6.6, 0.9, 0.2], [-0.6, -7.2, 0.7, 0.8], [-1.2, -6.9, 0.55, 1.4]]) {
      const x = cx + dx, z = cz + dz;
      B.add(new THREE.BoxGeometry(s, s, s), m.wood, x, this.h(x, z) + s / 2 + (s === 0.55 ? 0.9 : 0), z, r);
    }
    this.colliders.push({ x: cx - 1.2, z: cz - 6.9, r: 1.0 });

    // Campfire with stones, logs and flickering flames.
    const fx = cx + 1.5, fz = cz + 1.0, fy = this.h(fx, fz);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      B.add(new THREE.DodecahedronGeometry(0.22, 0), m.stone, fx + Math.cos(a) * 0.75, fy + 0.08, fz + Math.sin(a) * 0.75, a, 0.3, 0.2);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      const g = new THREE.CylinderGeometry(0.07, 0.08, 1.1, 6);
      g.rotateZ(Math.PI / 2 - 0.35);
      B.add(g, m.darkWood, fx + Math.cos(a) * 0.22, fy + 0.25, fz + Math.sin(a) * 0.22, -a);
    }
    const flameMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const fl = sin(time.mul(13).add(positionLocal.y.mul(9))).mul(0.5).add(0.5);
    flameMat.colorNode = mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.85, 0.4), smoothstep(0.5, 0.0, uv().y)).mul(fl.mul(0.5).add(1.2));
    flameMat.opacityNode = smoothstep(1.0, 0.25, uv().y).mul(0.85);
    flameMat.positionNode = positionLocal.add(vec3(sin(time.mul(7).add(positionLocal.y.mul(6))).mul(0.05).mul(positionLocal.y), 0, 0));
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.28 - i * 0.06, 0.9 + i * 0.25, 8, 4, true), flameMat);
      f.position.set(fx + (i - 1) * 0.08, fy + 0.55 + i * 0.1, fz + (i % 2) * 0.06);
      f.rotation.y = i;
      this.group.add(f);
    }
    const fire = new THREE.PointLight(0xff8a3a, 6, 14, 1.6);
    fire.position.set(fx, fy + 1.0, fz);
    this.group.add(fire);
    this.updaters.push((tt) => { fire.intensity = 5.5 + Math.sin(tt * 11) * 0.8 + Math.sin(tt * 23.7) * 0.5; });
    this.colliders.push({ x: fx, z: fz, r: 0.9 });
    // Logs to sit on.
    for (const [dx, dz, r] of [[2.2, 0.2, 1.3], [0.2, 2.5, 0.1]]) {
      const g = new THREE.CylinderGeometry(0.22, 0.22, 1.8, 7);
      g.rotateZ(Math.PI / 2);
      B.add(g, m.darkWood, fx + dx, this.h(fx + dx, fz + dz) + 0.2, fz + dz, r);
    }

    // Dr. Pip's perch.
    const px = cx - 1.5, pz = cz + 2.6, py = this.h(px, pz);
    B.add(new THREE.CylinderGeometry(0.05, 0.07, 1.9, 6), m.darkWood, px, py + 0.95, pz);
    const bar = new THREE.CylinderGeometry(0.035, 0.035, 0.8, 6);
    bar.rotateZ(Math.PI / 2);
    B.add(bar, m.darkWood, px, py + 1.85, pz, 0.6);
    this.anchors.perchCamp = new THREE.Vector3(px, py + 1.88, pz);
    this.colliders.push({ x: px, z: pz, r: 0.3 });

    this.sign(['Ranger Camp'], cx + 6.5, cz + 6.5, cx - 6, cz + 22);
    this.sign(['To the', 'Baby Pen'], cx + 9, cz - 2, cx, cz, 1.4);
    this.sign(['To the', 'Dig Site'], cx - 8.5, cz + 7, cx, cz, 1.4);
    this.anchors.camp = new THREE.Vector3(cx, y, cz);
  }

  pen(B) {
    const { x: cx, z: cz } = SPOTS.pen;
    const m = this.mat;
    const R = 13, posts = 30;
    // Gate faces the camp (north-west).
    const gateA = Math.atan2(SPOTS.camp.z - cz, SPOTS.camp.x - cx);
    const pts = [];
    for (let i = 0; i <= posts; i++) {
      const a = gateA + 0.22 + (i / posts) * (TAU - 0.44);
      const x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R;
      const y = this.post(B, m.darkWood, x, z, 1.3, 0.1);
      pts.push([x, y, z]);
      this.colliders.push({ x, z, r: 0.45 });
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1];
      this.rail(B, m.wood, ax, az, ay + 0.55, bx, bz, by + 0.55, 0.05);
      this.rail(B, m.wood, ax, az, ay + 1.05, bx, bz, by + 1.05, 0.05);
      // Extra colliders between posts.
      this.colliders.push({ x: (ax + bx) / 2, z: (az + bz) / 2, r: 0.45 });
    }
    // Trough on the side facing the gate, and the berry basket.
    const tA = gateA + Math.PI;
    const trx = cx + Math.cos(gateA) * 3.5, trz = cz + Math.sin(gateA) * 3.5;
    const ty = this.h(trx, trz);
    const ry = -gateA + Math.PI / 2;
    B.add(new THREE.BoxGeometry(5.6, 0.12, 0.9), m.wood, trx, ty + 0.35, trz, ry);
    for (const s of [-1, 1]) {
      B.add(new THREE.BoxGeometry(5.6, 0.32, 0.08), m.wood, trx + Math.cos(gateA) * 0.42 * s, ty + 0.5, trz + Math.sin(gateA) * 0.42 * s, ry);
    }
    for (const s of [-2.4, 2.4]) {
      const lx = trx + Math.cos(ry) * s, lz = trz - Math.sin(ry) * s;
      B.add(new THREE.BoxGeometry(0.12, 0.4, 0.8), m.darkWood, lx, ty + 0.18, lz, ry);
    }
    this.colliders.push({ x: trx, z: trz, r: 1.0 }, { x: trx + Math.cos(ry) * 2, z: trz - Math.sin(ry) * 2, r: 0.9 }, { x: trx - Math.cos(ry) * 2, z: trz + Math.sin(ry) * 2, r: 0.9 });
    this.anchors.trough = { x: trx, z: trz, y: ty + 0.45, along: new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry)), facing: gateA };
    // The ranger stands at the outer side of the trough (toward the gate) to feed.
    this.anchors.feedSpot = new THREE.Vector3(cx + Math.cos(gateA) * 6.2, 0, cz + Math.sin(gateA) * 6.2);
    this.anchors.feedSpot.y = this.h(this.anchors.feedSpot.x, this.anchors.feedSpot.z);
    // Basket of berries on a stump.
    const kx = this.anchors.feedSpot.x + Math.cos(ry) * 2.2, kz = this.anchors.feedSpot.z - Math.sin(ry) * 2.2, ky = this.h(kx, kz);
    B.add(new THREE.CylinderGeometry(0.4, 0.45, 0.55, 9), m.darkWood, kx, ky + 0.27, kz);
    B.add(new THREE.CylinderGeometry(0.42, 0.3, 0.35, 10, 1, true), m.hay, kx, ky + 0.72, kz);
    this.anchors.basket = new THREE.Vector3(kx, ky + 0.85, kz);
    this.colliders.push({ x: kx, z: kz, r: 0.6 });
    // Hay piles and a little shelter roof.
    for (const [a, d] of [[tA + 0.6, 9], [tA - 0.9, 8.5]]) {
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      B.add(new THREE.SphereGeometry(1.1, 9, 6, 0, TAU, 0, Math.PI / 2), m.hay, x, this.h(x, z) - 0.15, z, a);
    }
    const sx = cx + Math.cos(tA) * 7, sz = cz + Math.sin(tA) * 7, sy = this.h(sx, sz);
    for (const [dx, dz] of [[-1.6, -1.4], [1.6, -1.4], [-1.6, 1.4], [1.6, 1.4]]) {
      this.post(B, m.darkWood, sx + dx, sz + dz, 2.3, 0.08, sy);
    }
    B.add(new THREE.BoxGeometry(4.0, 0.1, 3.6), m.canvasDark, sx, sy + 2.35, sz, 0, 0.12);
    this.anchors.pen = new THREE.Vector3(cx, this.h(cx, cz), cz);
    this.anchors.penGate = new THREE.Vector3(cx + Math.cos(gateA) * R, 0, cz + Math.sin(gateA) * R);
    this.sign(['Baby Pen'], cx + Math.cos(gateA + 0.35) * (R + 1.2), cz + Math.sin(gateA + 0.35) * (R + 1.2), cx + Math.cos(gateA) * (R + 12), cz + Math.sin(gateA) * (R + 12), 1.5);
  }

  dig(B) {
    const { x: cx, z: cz } = SPOTS.dig;
    const m = this.mat;
    // Rope barrier with an opening facing the path (east).
    const R = 7.2, n = 12;
    const open = 0; // radians: east
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = open + 0.42 + (i / n) * (TAU - 0.84);
      const x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R;
      const y = this.post(B, m.darkWood, x, z, 0.95, 0.06);
      pts.push([x, y, z]);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1];
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, my = (ay + by) / 2 + 0.72;
      this.rail(B, m.rope, ax, az, ay + 0.85, mx, mz, my, 0.025);
      this.rail(B, m.rope, mx, mz, my, bx, bz, by + 0.85, 0.025);
    }
    // Tarp shade on poles.
    const tx = cx - 3.5, tz = cz - 3.5, ty = this.h(tx, tz);
    for (const [dx, dz, h] of [[-2, -2, 2.8], [2, -2, 2.8], [-2, 2, 2.3], [2, 2, 2.3]]) this.post(B, m.darkWood, tx + dx, tz + dz, h, 0.06, ty);
    B.add(new THREE.BoxGeometry(4.4, 0.05, 4.4), m.canvas, tx, ty + 2.6, tz, 0, 0.12);
    // Sieve, buckets and tools.
    B.add(new THREE.BoxGeometry(1.2, 0.08, 0.8), m.wood, tx, ty + 0.7, tz, 0.3);
    B.add(new THREE.CylinderGeometry(0.22, 0.18, 0.4, 10, 1, true), m.metal, tx + 1.2, ty + 0.2, tz + 0.8);
    B.add(new THREE.CylinderGeometry(0.22, 0.18, 0.4, 10, 1, true), m.red, tx - 1.0, ty + 0.2, tz + 1.1);
    this.colliders.push({ x: tx, z: tz, r: 1.1 });
    // Excavation grid: 2 x 3 tiles in the pit, plus string lines.
    const gy = this.h(cx, cz);
    this.anchors.dig = new THREE.Vector3(cx, gy, cz);
    this.anchors.digTiles = [];
    const tw = 1.5;
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 3; i++) {
        const x = cx + (i - 1) * tw, z = cz + (j - 0.5) * tw;
        this.anchors.digTiles.push(new THREE.Vector3(x, this.h(x, z), z));
      }
    }
    for (let i = 0; i <= 3; i++) {
      const x = cx + (i - 1.5) * tw;
      this.rail(B, m.rope, x, cz - tw, gy + 0.12, x, cz + tw, gy + 0.12, 0.012);
    }
    for (let j = 0; j <= 2; j++) {
      const z = cz + (j - 1) * tw;
      this.rail(B, m.rope, cx - tw * 1.5, z, gy + 0.12, cx + tw * 1.5, z, gy + 0.12, 0.012);
    }
    for (const [dx, dz] of [[-1.5, -1], [1.5, -1], [-1.5, 1], [1.5, 1]]) this.post(B, m.wood, cx + dx * tw, cz + dz * tw, 0.3, 0.03, gy);
    this.anchors.digSpot = new THREE.Vector3(cx + 3.2, 0, cz);
    this.anchors.digSpot.y = this.h(this.anchors.digSpot.x, this.anchors.digSpot.z);
    this.anchors.perchDig = new THREE.Vector3(tx + 2, ty + 2.85, tz - 2);
    this.sign(['Dig Site'], cx + R + 1.5, cz - 2.5, cx + R + 15, cz, 1.5);
  }

  overlook(B) {
    const { x: ox, z: oz } = SPOTS.overlook;
    const m = this.mat;
    // Railing along the lip so nobody tumbles down the cliff.
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 1.08 + (i / 10) * Math.PI * 0.84; // north-facing arc
      const x = ox + Math.cos(a) * 6.2, z = oz + 1.5 + Math.sin(a) * 6.2;
      const y = this.post(B, m.darkWood, x, z, 1.05, 0.08);
      pts.push([x, y, z]);
      this.colliders.push({ x, z, r: 0.5 });
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1];
      this.rail(B, m.wood, ax, az, ay + 0.95, bx, bz, by + 0.95, 0.055);
      this.rail(B, m.wood, ax, az, ay + 0.5, bx, bz, by + 0.5, 0.04);
      this.colliders.push({ x: (ax + bx) / 2, z: (az + bz) / 2, r: 0.5 });
    }
    this.sign(['Fossil Valley'], ox + 4.5, oz + 4.2, ox, oz + 16, 1.3);
    this.anchors.overlook = new THREE.Vector3(ox, this.h(ox, oz), oz + 2);
  }

  update(t) { for (const f of this.updaters) f(t); }
}

export { signTexture, rng };
