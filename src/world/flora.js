// Plants. Grass is drawn on the GPU in a window that follows the camera (one draw call, no CPU
// work per frame). Trees, palms, ferns, bushes, rocks, logs and reeds are scattered once with
// simple ecological rules and drawn as instanced meshes that sway in the wind.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, attribute, positionGeometry, positionLocal, positionWorld, normalLocal, normalWorld,
  cameraPosition, cameraViewMatrix, texture, uv, vec2, vec3, vec4, float, sin, cos, floor, fract, mix,
  smoothstep, max, dot, normalize, length, pow, abs, vertexStage, time, transformNormalToView,
} from 'three/tsl';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, TAU, lerp, smoothstep as ss, makeNoise2D } from '../engine/util.js';
import { GRID, jungleFactor, distToPaths, valleyQ } from './terrain.js';
import { SPOTS, WATER_LEVEL } from './layout.js';

export const windStrength = uniform(1);
const WX = 0.83, WZ = 0.55; // prevailing wind direction (toward +x, +z)

/** Wind offset for a vertex at world position p with bend weight w (0 at the root). */
function sway(p, w, amp) {
  const ph = p.x.mul(0.11).add(p.z.mul(0.07));
  const gust = sin(time.mul(0.7).add(p.x.mul(0.021)).add(p.z.mul(0.017))).mul(0.5).add(0.5);
  const s = sin(time.mul(1.7).add(ph)).mul(0.65).add(sin(time.mul(3.4).add(ph.mul(1.9))).mul(0.3));
  const bend = s.add(0.6).mul(w).mul(amp).mul(windStrength).mul(gust.mul(0.7).add(0.3));
  return vec3(bend.mul(WX), float(0), bend.mul(WZ));
}

// ------------------------------------------------------------------------------------------
// Geometry helpers

class GeoBuilder {
  constructor() { this.p = []; this.n = []; this.t = []; this.w = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u, v, w) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.t.push(u, v); this.w.push(w);
    return this.p.length / 3 - 1;
  }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('wind', new THREE.Float32BufferAttribute(this.w, 1));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}

const norm3 = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A leaf frond: a V-folded strip along a spine that arches up and droops toward the tip. */
function frond(B, o) {
  const segs = o.segs ?? 5;
  const sa = Math.sin(o.az), ca = Math.cos(o.az);
  const side = [ca, 0, -sa];
  const pts = [[o.x, o.y, o.z]];
  let px = o.x, py = o.y, pz = o.z;
  for (let k = 1; k <= segs; k++) {
    const tm = (k - 0.5) / segs;
    const pitch = o.pitch - o.droop * tm * tm;
    const dl = o.len / segs;
    px += Math.cos(pitch) * sa * dl; py += Math.sin(pitch) * dl; pz += Math.cos(pitch) * ca * dl;
    pts.push([px, py, pz]);
  }
  const base = B.p.length / 3;
  const hw = o.width * 0.5, fold = hw * (o.fold ?? 0.28);
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(segs, k + 1)];
    const dir = norm3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const sn = cross(dir, side);
    const nn = norm3(sn[0], sn[1] + 1.1, sn[2]);
    const w = lerp(o.w0, o.w1, t);
    const [x, y, z] = pts[k];
    const taper = o.taper ? 1 - 0.85 * t * t : 1;
    B.v(x - side[0] * hw * taper, y + fold * taper, z - side[2] * hw * taper, ...nn, 0, t, w);
    B.v(x, y, z, ...nn, 0.5, t, w);
    B.v(x + side[0] * hw * taper, y + fold * taper, z + side[2] * hw * taper, ...nn, 1, t, w);
  }
  for (let k = 0; k < segs; k++) {
    const a = base + k * 3;
    B.quad(a, a + 3, a + 4, a + 1);
    B.quad(a + 1, a + 4, a + 5, a + 2);
  }
}

/** A tapered tube through points (trunks, limbs, logs). */
function tube(B, pts, radii, sides, vScale, windAt, uRepeat = 1) {
  let len = 0;
  const base = B.p.length / 3;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
    const T = norm3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ref = Math.abs(T[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const N = norm3(...cross(ref, T));
    const Bv = cross(T, N);
    if (k > 0) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]);
    for (let s = 0; s <= sides; s++) {
      const ang = (s / sides) * TAU;
      const dx = N[0] * Math.cos(ang) + Bv[0] * Math.sin(ang);
      const dy = N[1] * Math.cos(ang) + Bv[1] * Math.sin(ang);
      const dz = N[2] * Math.cos(ang) + Bv[2] * Math.sin(ang);
      const r = radii[k];
      B.v(pts[k][0] + dx * r, pts[k][1] + dy * r, pts[k][2] + dz * r, dx, dy, dz, (s / sides) * uRepeat, len / vScale, windAt(k / (pts.length - 1)));
    }
  }
  const row = sides + 1;
  for (let k = 0; k < pts.length - 1; k++) {
    for (let s = 0; s < sides; s++) {
      const a = base + k * row + s;
      B.quad(a, a + 1, a + row + 1, a + row);
    }
  }
}

/** A loose cluster of leaf cards with normals pointing out from its center (soft, rounded light). */
function leafBlob(B, r, cx, cy, cz, R, cards, flatten, w0, w1, size = 1.1) {
  for (let i = 0; i < cards; i++) {
    let dx, dy, dz;
    do { dx = r() * 2 - 1; dy = r() * 2 - 1; dz = r() * 2 - 1; } while (dx * dx + dy * dy + dz * dz > 1);
    const px = cx + dx * R, py = cy + dy * R * flatten, pz = cz + dz * R;
    const nrm = norm3(dx + (r() - 0.5) * 0.8, dy * 1.4 + 0.55, dz + (r() - 0.5) * 0.8);
    const t1 = norm3(...cross(nrm, norm3(r() - 0.5, r() - 0.5, r() - 0.5)));
    const t2 = cross(nrm, t1);
    const hs = R * size * (0.75 + r() * 0.45) * 0.5;
    const sn = norm3(dx, dy * 0.8 + 0.45, dz);
    const w = lerp(w0, w1, Math.hypot(dx, dz));
    const c = [];
    for (const [a, b, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
      c.push(B.v(px + (t1[0] * a + t2[0] * b) * hs, py + (t1[1] * a + t2[1] * b) * hs, pz + (t1[2] * a + t2[2] * b) * hs, ...sn, u, v, w));
    }
    B.quad(c[0], c[1], c[2], c[3]);
  }
}

// ------------------------------------------------------------------------------------------
// Plant kinds. Each returns { trunk?: BufferGeometry, leaves: BufferGeometry }.

function fernGeo(seed) {
  const r = rng(seed), B = new GeoBuilder();
  const n = 7;
  for (let i = 0; i < n; i++) {
    frond(B, { x: 0, y: 0.03, z: 0, az: (i / n) * TAU + (r() - 0.5) * 0.5, pitch: 0.8 + r() * 0.4,
      len: 0.95 + r() * 0.45, width: 0.46, droop: 1.3 + r() * 0.5, segs: 4, w0: 0, w1: 0.55 });
  }
  return { leaves: B.build() };
}

function treeFernGeo(seed) {
  const r = rng(seed), T = new GeoBuilder(), L = new GeoBuilder();
  const H = 2.7, lean = 0.25;
  const pts = [], radii = [];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    pts.push([lean * t * t, H * t, 0]); radii.push(0.15 - 0.04 * t + (k === 0 ? 0.06 : 0));
  }
  tube(T, pts, radii, 7, 0.9, (t) => t * t * 0.15);
  const top = pts[pts.length - 1];
  const n = 12;
  for (let i = 0; i < n; i++) {
    frond(L, { x: top[0], y: top[1], z: top[2], az: (i / n) * TAU + (r() - 0.5) * 0.4, pitch: 0.55 + r() * 0.35,
      len: 1.9 + r() * 0.6, width: 0.64, droop: 1.7 + r() * 0.5, segs: 5, w0: 0.15, w1: 0.8 });
  }
  for (let i = 0; i < 3; i++) {
    frond(L, { x: top[0], y: top[1], z: top[2], az: r() * TAU, pitch: 1.25, len: 0.9, width: 0.38, droop: 0.7, segs: 4, w0: 0.15, w1: 0.4 });
  }
  return { trunk: T.build(), leaves: L.build() };
}

function palmGeo(seed) {
  const r = rng(seed), T = new GeoBuilder(), L = new GeoBuilder();
  const H = 7.4, lean = 1.1;
  const pts = [], radii = [];
  for (let k = 0; k <= 10; k++) {
    const t = k / 10;
    pts.push([lean * t * t, H * t, 0]);
    radii.push(0.17 + 0.07 * (1 - t) + 0.12 * Math.exp(-t * 14));
  }
  tube(T, pts, radii, 8, 0.55, (t) => t * t * 0.25, 2);
  const top = pts[pts.length - 1];
  const n = 10;
  for (let i = 0; i < n; i++) {
    frond(L, { x: top[0], y: top[1] - 0.1, z: top[2], az: (i / n) * TAU + (r() - 0.5) * 0.35, pitch: 0.35 + r() * 0.45,
      len: 3.1 + r() * 0.8, width: 1.1, droop: 1.5 + r() * 0.5, segs: 6, w0: 0.25, w1: 1.0 });
  }
  for (let i = 0; i < 3; i++) {
    frond(L, { x: top[0], y: top[1], z: top[2], az: r() * TAU, pitch: 1.2, len: 2.0, width: 0.7, droop: 0.9, segs: 5, w0: 0.25, w1: 0.6 });
  }
  return { trunk: T.build(), leaves: L.build() };
}

function cycadGeo(seed) {
  const r = rng(seed), T = new GeoBuilder(), L = new GeoBuilder();
  const H = 0.85;
  tube(T, [[0, -0.1, 0], [0, H * 0.5, 0], [0, H, 0]], [0.27, 0.24, 0.19], 8, 0.5, () => 0, 2);
  const n = 16;
  for (let i = 0; i < n; i++) {
    frond(L, { x: 0, y: H, z: 0, az: (i / n) * TAU + (r() - 0.5) * 0.3, pitch: 0.6 + r() * 0.5,
      len: 1.35 + r() * 0.4, width: 0.5, droop: 0.55 + r() * 0.35, segs: 4, w0: 0.02, w1: 0.35 });
  }
  return { trunk: T.build(), leaves: L.build() };
}

function bushGeo(seed) {
  const r = rng(seed), B = new GeoBuilder();
  const leaves = 34;
  for (let i = 0; i < leaves; i++) {
    const az = r() * TAU, el = 0.15 + r() * 1.15;
    const dir = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
    const rad = 0.2 + r() * 0.55;
    const cx = dir[0] * rad * 1.15, cy = 0.12 + dir[1] * rad * 0.85, cz = dir[2] * rad * 1.15;
    const len = 0.42 + r() * 0.26, wid = len * 0.5;
    const out = norm3(dir[0], dir[1] * 0.35 - 0.2 + (r() - 0.5) * 0.3, dir[2]);
    const sd = norm3(...cross(out, [0, 1, 0]));
    const roll = (r() - 0.5) * 0.9;
    const up = cross(sd, out);
    const s2 = [sd[0] * Math.cos(roll) + up[0] * Math.sin(roll), sd[1] * Math.cos(roll) + up[1] * Math.sin(roll), sd[2] * Math.cos(roll) + up[2] * Math.sin(roll)];
    const nn = norm3(cx, cy + 0.35, cz);
    const w = 0.15 + rad * 0.4;
    const q = (a, b) => [cx + out[0] * a + s2[0] * b, cy + out[1] * a + s2[1] * b, cz + out[2] * a + s2[2] * b];
    // Texture: leaf points left (u=0 tip), petiole on the right (u=1).
    const p0 = q(0, -wid / 2), p1 = q(len, -wid / 2), p2 = q(len, wid / 2), p3 = q(0, wid / 2);
    const a = B.v(...p0, ...nn, 1, 0, w * 0.5), b = B.v(...p1, ...nn, 0, 0, w);
    const c = B.v(...p2, ...nn, 0, 1, w), d = B.v(...p3, ...nn, 1, 1, w * 0.5);
    B.quad(a, b, c, d);
  }
  return { leaves: B.build() };
}

function canopyTreeGeo(seed) {
  const r = rng(seed), T = new GeoBuilder(), L = new GeoBuilder();
  const H = 14 + r() * 3;
  const pts = [], radii = [];
  const wob = r() * TAU;
  for (let k = 0; k <= 12; k++) {
    const t = k / 12;
    pts.push([Math.sin(t * 3 + wob) * 0.35 * t, H * t, Math.cos(t * 2.3 + wob) * 0.3 * t]);
    radii.push(0.24 + 0.26 * (1 - t) + 0.75 * Math.exp(-t * 22));
  }
  tube(T, pts, radii, 9, 1.6, (t) => t * t * 0.05, 2);
  // Buttress roots: thin double-sided fins.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + r() * 0.5;
    const ca = Math.cos(a), sa = Math.sin(a);
    const reach = 1.5 + r() * 0.9, top = 1.8 + r() * 1.2;
    const nA = [-sa, 0, ca];
    const P = [[ca * 0.35, top, sa * 0.35], [ca * reach, -0.2, sa * reach], [ca * 0.35, -0.2, sa * 0.35], [ca * (reach * 0.55), top * 0.35, sa * (reach * 0.55)]];
    for (const sgn of [1, -1]) {
      const nn = [nA[0] * sgn, 0, nA[2] * sgn];
      const o = [nA[0] * 0.07 * sgn, 0, nA[2] * 0.07 * sgn];
      const v = P.map((p, j) => T.v(p[0] + o[0], p[1], p[2] + o[2], ...nn, j * 0.3, p[1] / 1.6, 0));
      if (sgn > 0) { T.i.push(v[0], v[3], v[2], v[3], v[1], v[2]); } else { T.i.push(v[0], v[2], v[3], v[3], v[2], v[1]); }
    }
  }
  // Limbs ending in leaf clusters, plus a crown on top.
  const limbs = 4 + Math.floor(r() * 2);
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * TAU + r() * 0.6;
    const y0 = H * (0.62 + r() * 0.25);
    const len = 3.4 + r() * 1.6, rise = 0.6 + r() * 0.5;
    const p0 = [Math.sin(a) * 0.2, y0, Math.cos(a) * 0.2];
    const p1 = [Math.sin(a) * len * 0.5, y0 + len * rise * 0.6, Math.cos(a) * len * 0.5];
    const p2 = [Math.sin(a) * len, y0 + len * rise, Math.cos(a) * len];
    tube(T, [p0, p1, p2], [0.18, 0.12, 0.07], 5, 1.2, (t) => 0.05 + t * 0.08);
    leafBlob(L, r, p2[0], p2[1] + 0.6, p2[2], 2.5 + r() * 0.6, 18, 0.62, 0.1, 0.32, 1.25);
  }
  leafBlob(L, r, pts[12][0], H + 1.2, pts[12][2], 3.2, 24, 0.55, 0.08, 0.28, 1.25);
  return { trunk: T.build(), leaves: L.build() };
}

function umbrellaTreeGeo(seed) {
  const r = rng(seed), T = new GeoBuilder(), L = new GeoBuilder();
  const H = 5.2 + r() * 1.2;
  tube(T, [[0, -0.2, 0], [0.1, H * 0.5, 0.05], [0.05, H, -0.05]], [0.4, 0.27, 0.22], 8, 1.4, (t) => t * 0.04, 2);
  const limbs = 4;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * TAU + r() * 0.7;
    const len = 2.8 + r() * 1.4;
    const p0 = [0.05, H, -0.05];
    const p1 = [Math.sin(a) * len * 0.55, H + 1.3, Math.cos(a) * len * 0.55];
    const p2 = [Math.sin(a) * len, H + 2.0 + r() * 0.5, Math.cos(a) * len];
    tube(T, [p0, p1, p2], [0.2, 0.13, 0.08], 6, 1.2, (t) => 0.04 + t * 0.08);
    leafBlob(L, r, p2[0], p2[1] + 0.35, p2[2], 2.4 + r() * 0.5, 15, 0.36, 0.1, 0.3, 1.3);
  }
  leafBlob(L, r, 0, H + 2.6, 0, 2.6, 16, 0.32, 0.08, 0.25, 1.3);
  return { trunk: T.build(), leaves: L.build() };
}

function reedGeo(seed) {
  const r = rng(seed), B = new GeoBuilder();
  for (let i = 0; i < 11; i++) {
    const a = r() * TAU, off = r() * 0.22;
    const ox = Math.cos(a) * off, oz = Math.sin(a) * off;
    const h = 1.1 + r() * 0.8, w = 0.035 + r() * 0.015;
    const f = r() * TAU, fx = Math.cos(f), fz = Math.sin(f);
    const la = a, lean = 0.12 + r() * 0.2;
    const base = B.p.length / 3;
    for (const [t, wf] of [[0, 1], [0.55, 0.8], [1, 0]]) {
      const bend = lean * t * t * h;
      const cx = ox + Math.cos(la) * bend, cz = oz + Math.sin(la) * bend, y = t * h;
      if (wf > 0) {
        B.v(cx - fx * w * wf, y, cz - fz * w * wf, 0, 1, 0, 0, t, t * t);
        B.v(cx + fx * w * wf, y, cz + fz * w * wf, 0, 1, 0, 1, t, t * t);
      } else B.v(cx, y, cz, 0, 1, 0, 0.5, 1, 1);
    }
    B.i.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  return { leaves: B.build() };
}

function rockGeo(seed) {
  const r = rng(seed), noise = makeNoise2D(seed);
  let g = new THREE.IcosahedronGeometry(1, 2);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g);
  const p = g.attributes.position;
  const sx = 0.9 + r() * 0.5, sz = 0.8 + r() * 0.5;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = 1 + 0.22 * noise(x * 1.3 + seed, z * 1.3 + y) + 0.1 * noise(y * 2.7, x * 2.7 - z);
    x *= d * sx; y *= d * 0.62; z *= d * sz;
    if (y < -0.25) y = -0.25 + (y + 0.25) * 0.3; // flatter underside sits in the ground
    p.setXYZ(i, x, y + 0.18, z);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return { leaves: g };
}

function logGeo(seed) {
  const r = rng(seed), T = new GeoBuilder();
  const L = 5 + r() * 2.5, R = 0.32 + r() * 0.1;
  const pts = [], radii = [];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    pts.push([(t - 0.5) * L, R * 0.85 + Math.sin(t * 5 + seed) * 0.05, Math.sin(t * 3.1 + seed) * 0.25]);
    radii.push(R * (1.12 - 0.3 * t));
  }
  tube(T, pts, radii, 8, 1.4, () => 0, 2);
  // End caps.
  for (const [k, sgn] of [[0, -1], [6, 1]]) {
    const c = pts[k], rr = radii[k];
    const center = T.v(c[0], c[1], c[2], sgn, 0, 0, 0.5, 0.5, 0);
    const ring = [];
    for (let s = 0; s <= 8; s++) {
      const a = (s / 8) * TAU;
      ring.push(T.v(c[0], c[1] + Math.cos(a) * rr, c[2] + Math.sin(a) * rr, sgn, 0, 0, 0.5 + Math.cos(a) * 0.3, 0.5 + Math.sin(a) * 0.3, 0));
    }
    for (let s = 0; s < 8; s++) {
      if (sgn > 0) T.i.push(center, ring[s], ring[s + 1]); else T.i.push(center, ring[s + 1], ring[s]);
    }
  }
  return { trunk: T.build(), length: L, radius: R };
}

// ------------------------------------------------------------------------------------------
// Materials

function leafMaterial(map, tint, amp, sun, emissive = 0.9) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.32 });
  m.map = map;
  m.color.copy(tint);
  m.roughness = 0.75;
  m.metalness = 0;
  m.positionNode = Fn(() => positionLocal.add(sway(positionLocal, attribute('wind', 'float'), amp)))();
  // Keep the authored normals on both faces: foliage shades as soft rounded volumes.
  m.normalNode = normalize(transformNormalToView(normalLocal));
  // Sunlight glowing through the leaves when the sun is behind them.
  const view = normalize(positionWorld.sub(cameraPosition));
  const back = pow(max(dot(view, sun.dir), 0), 5);
  m.emissiveNode = texture(map, uv()).rgb.mul(vec3(tint.r, tint.g, tint.b)).mul(sun.color).mul(back.mul(emissive));
  return m;
}

function barkMaterial(t, tint, amp) {
  const m = new THREE.MeshStandardNodeMaterial();
  m.map = t.bark;
  m.normalMap = t.barkN;
  m.color.copy(tint);
  m.roughness = 0.92;
  m.metalness = 0;
  m.positionNode = Fn(() => positionLocal.add(sway(positionLocal, attribute('wind', 'float'), amp)))();
  return m;
}

function rockMaterial(t) {
  const m = new THREE.MeshStandardNodeMaterial();
  const wp = positionWorld, nw = normalWorld;
  const wx = abs(nw.x), wz = abs(nw.z);
  const side = mix(texture(t.rock, wp.zy.mul(1 / 3.2)).rgb, texture(t.rock, wp.xy.mul(1 / 3.2)).rgb, wz.div(wx.add(wz).add(0.0001)));
  const top = texture(t.rock, wp.xz.mul(1 / 3.6)).rgb;
  const rockC = mix(side, top, smoothstep(0.6, 0.9, nw.y));
  const moss = texture(t.grass, wp.xz.mul(1 / 2.5)).rgb.mul(vec3(0.85, 1.0, 0.7));
  const mossAmt = smoothstep(0.45, 0.85, nw.y.add(texture(t.rock, wp.xz.mul(1 / 7)).r.sub(0.45).mul(0.8)));
  m.colorNode = mix(rockC, moss, mossAmt.mul(0.85));
  m.roughnessNode = mix(float(0.86), float(0.95), mossAmt);
  m.metalnessNode = float(0);
  return m;
}

function bladeMaterial(baseCol, tipCol, amp, sun) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  m.positionNode = Fn(() => positionLocal.add(sway(positionLocal, attribute('wind', 'float'), amp)))();
  const t = uv().y;
  const col = mix(vec3(...baseCol), vec3(...tipCol), smoothstep(0, 0.9, t));
  m.colorNode = vec4(col, 1);
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz);
  m.roughnessNode = float(0.8);
  const back = pow(max(dot(normalize(positionWorld.sub(cameraPosition)), sun.dir), 0), 5);
  m.emissiveNode = col.mul(sun.color).mul(back.mul(t).mul(0.8));
  return m;
}

// ------------------------------------------------------------------------------------------
// Grass that follows the camera

function tuftGeometry(blades) {
  const r = rng(99), B = new GeoBuilder();
  for (let b = 0; b < blades; b++) {
    const a = r() * TAU, off = r() * 0.11;
    const ox = Math.cos(a) * off, oz = Math.sin(a) * off;
    const f = r() * TAU, fx = Math.cos(f), fz = Math.sin(f);
    const la = r() * TAU, lean = 0.12 + r() * 0.3;
    const h = 0.26 + r() * 0.24, w = 0.022 + r() * 0.012;
    const base = B.p.length / 3;
    for (const [t, wf] of [[0, 1], [0.5, 0.7], [1, 0]]) {
      const bend = lean * t * t * h;
      const cx = ox + Math.cos(la) * bend, cz = oz + Math.sin(la) * bend, y = t * h;
      if (wf > 0) {
        B.v(cx - fx * w * wf, y, cz - fz * w * wf, 0, 1, 0, 0, t, 0);
        B.v(cx + fx * w * wf, y, cz + fz * w * wf, 0, 1, 0, 1, t, 0);
      } else B.v(cx, y, cz, 0, 1, 0, 0.5, 1, 0);
    }
    B.i.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  return B.build();
}

function makeGrass(terrain, maskTex, sun, maxCount, size) {
  const { n, half, step } = GRID;
  const hTex = terrain.heightTextureHalf();
  const geo = new THREE.InstancedBufferGeometry().copy(tuftGeometry(4));
  geo.deleteAttribute('wind');
  // Jittered grid of offsets inside the window, shuffled so any prefix is spread evenly.
  const k = Math.ceil(Math.sqrt(maxCount));
  const cells = [];
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) cells.push([i, j]);
  const r = rng(5);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const off = new Float32Array(maxCount * 4);
  for (let q = 0; q < maxCount; q++) {
    const [i, j] = cells[q];
    off[q * 4] = ((i + r()) / k - 0.5) * size;
    off[q * 4 + 1] = ((j + r()) / k - 0.5) * size;
    off[q * 4 + 2] = r() * 0.92 + 0.04;
    off[q * 4 + 3] = r();
  }
  geo.setAttribute('gOffset', new THREE.InstancedBufferAttribute(off, 4));
  geo.instanceCount = maxCount;

  const center = uniform(new THREE.Vector2());
  const push = uniform(new THREE.Vector3(0, -1000, 0));
  const S = float(size);
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const o = attribute('gOffset', 'vec4');
  // Each tuft keeps a fixed world spot and wraps to the far side of the window as the camera moves.
  const pXZ = o.xy.add(floor(center.sub(o.xy).div(S).add(0.5)).mul(S));
  const huv = pXZ.add(half).div(step).add(0.5).div(n);
  const gh = texture(hTex, huv).level(0).r;
  const gm = texture(maskTex, huv).level(0);
  const fade = smoothstep(S.mul(0.5), S.mul(0.33), length(pXZ.sub(center)));
  const keep = smoothstep(o.z.sub(0.08), o.z.add(0.08), gm.r);
  const tall = mix(float(1.15), float(0.75), gm.g);
  const scale = keep.mul(fade).mul(tall).mul(fract(o.w.mul(7.31)).mul(0.6).add(0.7));
  const ang = o.w.mul(TAU);
  const c = cos(ang), s = sin(ang), g = positionGeometry;
  const local = vec3(g.x.mul(c).sub(g.z.mul(s)), g.y, g.x.mul(s).add(g.z.mul(c))).mul(scale);
  const wpos = vec3(pXZ.x, gh, pXZ.y).add(local);
  const wgt = g.y.mul(1.6).pow(2).mul(scale);
  const wave = sin(dot(pXZ, vec2(WX, WZ)).mul(0.16).sub(time.mul(1.6))).mul(0.5).add(0.5);
  const flutter = sin(time.mul(4.3).add(pXZ.x.mul(0.9)).add(pXZ.y.mul(0.7))).mul(0.5);
  const bend = wave.mul(0.5).add(flutter.mul(0.16)).add(0.1).mul(windStrength).mul(wgt).mul(0.32);
  const away = wpos.xz.sub(push.xz);
  const pd = length(away);
  const pf = smoothstep(1.1, 0.2, pd).mul(smoothstep(2.5, 1.2, abs(push.y.sub(gh))));
  const pv = away.div(max(pd, 0.001)).mul(pf.mul(0.5).mul(wgt));
  m.positionNode = wpos.add(vec3(bend.mul(WX).add(pv.x), pf.mul(wgt).mul(-0.22), bend.mul(WZ).add(pv.y)));

  const vTint = vertexStage(gm.g);
  const vRand = vertexStage(fract(o.w.mul(13.7)));
  const t = uv().y;
  const tip = mix(vec3(0.1, 0.16, 0.026), vec3(0.2, 0.17, 0.045), vTint).mul(vRand.mul(0.4).add(0.8));
  const col = mix(vec3(0.02, 0.036, 0.007), tip, smoothstep(0.0, 0.85, t));
  m.colorNode = vec4(col, 1);
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz);
  m.roughnessNode = float(0.8);
  m.aoNode = vertexStage(gm.b);
  const back = pow(max(dot(normalize(positionWorld.sub(cameraPosition)), sun.dir), 0), 5);
  m.emissiveNode = tip.mul(sun.color).mul(back.mul(t).mul(0.9)).mul(vertexStage(gm.b));

  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.name = 'grass';
  return { mesh, center, push, maxCount };
}

/** Grass density (r) and dry tint (g) over the terrain grid. */
function grassMask(terrain) {
  const { n, half, step } = GRID;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -half + i * step, z = -half + j * step;
      const s = terrain.surfaceAt(x, z);
      let d = (1 - s.dirt) * (1 - s.rock) * (1 - s.mud) * (1 - 0.96 * s.litter) * ss(0.25, 0.9, s.h - WATER_LEVEL);
      d *= 1 - ss(1.15, 1.35, valleyQ(x, z)); // thin out high on the mountains
      const k = (j * n + i) * 4;
      data[k] = Math.round(Math.min(1, d * 1.05) * 255);
      data[k + 1] = Math.round(ss(0.45, 0.9, s.tint) * 255);
      data[k + 2] = Math.round(s.ao * 255);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------------------------------------
// Scattering

class Occupancy {
  constructor(cell = 4) { this.cell = cell; this.map = new Map(); this.maxR = 0; }
  key(ix, iz) { return ix * 100003 + iz; }
  free(x, z, r) {
    const c = this.cell, R = r + this.maxR;
    for (let iz = Math.floor((z - R) / c); iz <= Math.floor((z + R) / c); iz++) {
      for (let ix = Math.floor((x - R) / c); ix <= Math.floor((x + R) / c); ix++) {
        const list = this.map.get(this.key(ix, iz));
        if (!list) continue;
        for (const o of list) if (Math.hypot(o.x - x, o.z - z) < r + o.r) return false;
      }
    }
    return true;
  }
  add(x, z, r) {
    const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    if (!this.map.has(k)) this.map.set(k, []);
    this.map.get(k).push({ x, z, r });
    this.maxR = Math.max(this.maxR, r);
  }
}

const ZONES = [[SPOTS.camp, 16], [SPOTS.pen, 19], [SPOTS.dig, 13], [SPOTS.spawn, 4], [SPOTS.overlook, 6]];
const inZone = (x, z, pad = 0) => ZONES.some(([p, r]) => Math.hypot(x - p.x, z - p.z) < r + pad);

export class Flora {
  constructor(scene, terrain, textures, sky, opts = {}) {
    this.scene = scene;
    this.terrain = terrain;
    this.t = textures;
    this.sun = { dir: sky.fogSunDir, color: uniform(sky.sun.color) };
    this.foliage = opts.foliage ?? 1;
    this.group = new THREE.Group();
    this.group.name = 'flora';
    this.colliders = [];
    this.small = []; // groups hidden when far from the camera
    this.grassSize = opts.grassSize ?? 52;
    this.grassMax = opts.grassMax ?? 30000;
  }

  async build() {
    const T = this.terrain, t = this.t, sun = this.sun;
    const occ = new Occupancy(4);
    const r = rng(2024);
    const near = new Map(); // 'water' proximity cache
    const nearWater = (x, z) => {
      const key = Math.round(x / 4) * 1000 + Math.round(z / 4);
      if (near.has(key)) return near.get(key);
      let v = false;
      for (let a = 0; a < 8 && !v; a++) {
        const ang = (a / 8) * TAU;
        if (T.heightAt(x + Math.cos(ang) * 9, z + Math.sin(ang) * 9) < WATER_LEVEL - 0.2) v = true;
      }
      near.set(key, v);
      return v;
    };
    const info = (x, z) => {
      const s = T.surfaceAt(x, z);
      return { h: s.h, slope: s.slope, rock: s.rock, dirt: s.dirt, jf: jungleFactor(x, z), pathD: distToPaths(x, z), q: valleyQ(x, z) };
    };
    const place = (list, count, box, test, opt = {}) => {
      const tries = count * (opt.tries ?? 30);
      for (let i = 0; i < tries && list.length < count; i++) {
        const x = box[0] + r() * (box[2] - box[0]), z = box[1] + r() * (box[3] - box[1]);
        const sp = opt.spacing ?? 0;
        if (sp && !occ.free(x, z, sp * 0.5)) continue;
        const s = info(x, z);
        const res = test(x, z, s);
        if (!res) continue;
        const scale = (opt.scale?.[0] ?? 1) + r() * ((opt.scale?.[1] ?? 1) - (opt.scale?.[0] ?? 1));
        list.push({ x, z, y: s.h - (opt.sink ?? 0), rot: r() * TAU, s: scale, tilt: opt.tilt ? (r() - 0.5) * opt.tilt : 0, tilt2: opt.tilt ? (r() - 0.5) * opt.tilt : 0 });
        if (sp) occ.add(x, z, sp * 0.5);
        if (opt.collide) this.colliders.push({ x, z, r: opt.collide * scale });
      }
      return list;
    };
    const F = this.foliage;
    const JUNGLE = [-190, 102, 190, 262];
    const ALL = [-300, -300, 300, 300];

    // Framing palms at the overlook and around the camp (placed by hand).
    const palms = [
      { x: -13, z: 106, s: 1.08, rot: 2.6 }, { x: 10.5, z: 108, s: 0.95, rot: 0.4 }, { x: -22, z: 114, s: 1.15, rot: 1.2 },
      { x: 60, z: 52, s: 1.0, rot: 3.5 }, { x: 33, z: 40, s: 1.1, rot: 5.1 }, { x: 54, z: 32, s: 0.92, rot: 0.9 },
    ].map((p) => ({ ...p, y: T.heightAt(p.x, p.z) - 0.2, tilt: 0, tilt2: 0 }));
    for (const p of palms) { occ.add(p.x, p.z, 2.5); this.colliders.push({ x: p.x, z: p.z, r: 0.4 }); }

    const canopy = [];
    place(canopy, Math.round(240 * Math.max(0.6, F)), JUNGLE, (x, z, s) => s.jf > 0.55 && s.pathD > 5.5 && s.slope < 0.32 &&
      !inZone(x, z, 4) && Math.hypot(x - SPOTS.overlook.x, z - SPOTS.overlook.z) > 17, { spacing: 7.5, scale: [0.85, 1.2], sink: 0.4, collide: 0.9 });
    // Forest on the hills around the valley.
    place(canopy, canopy.length + 120, [-340, -340, 340, 340], (x, z, s) => s.q > 0.93 && s.q < 1.32 && s.slope < 0.45 && s.h > 5 && s.h < 75 && s.jf < 0.3,
      { spacing: 8.5, scale: [0.8, 1.15], sink: 0.5, tries: 80 });
    place(palms, palms.length + 45, ALL, (x, z, s) => s.jf < 0.3 && s.h > 0.5 && s.h < 4 && s.slope < 0.25 && nearWater(x, z) && s.pathD > 3 && !inZone(x, z, 2),
      { spacing: 6, scale: [0.8, 1.2], sink: 0.2, collide: 0.35, tries: 120 });
    place(palms, palms.length + 40, JUNGLE, (x, z, s) => s.jf > 0.35 && s.pathD > 3.5 && s.slope < 0.35 && !inZone(x, z, 2), { spacing: 5.5, scale: [0.85, 1.15], sink: 0.2, collide: 0.35 });
    place(canopy, canopy.length + Math.round(60 * Math.max(0.6, F)), JUNGLE, (x, z, s) => s.jf > 0.6 && s.pathD > 5 && s.pathD < 16 && s.slope < 0.32 &&
      !inZone(x, z, 4) && Math.hypot(x - SPOTS.overlook.x, z - SPOTS.overlook.z) > 17, { spacing: 6, scale: [0.8, 1.1], sink: 0.4, collide: 0.9, tries: 60 });
    const umbrella = [];
    const groves = makeNoise2D(77);
    place(umbrella, 42, [-240, -240, 240, 120], (x, z, s) => s.jf < 0.05 && s.q < 0.9 && s.slope < 0.18 && s.h > 0.8 && s.pathD > 6 &&
      !inZone(x, z, 8) && groves(x / 90, z / 90) > -0.1, { spacing: 20, scale: [0.85, 1.25], sink: 0.3, collide: 0.5, tries: 60 });
    const treeFerns = [];
    place(treeFerns, Math.round(70 * F), JUNGLE, (x, z, s) => s.jf > 0.5 && s.pathD > 2.6 && s.pathD < 12 && s.slope < 0.4 && !inZone(x, z, 1), { spacing: 3.2, scale: [0.8, 1.3], sink: 0.1, collide: 0.25, tries: 80 });
    place(treeFerns, treeFerns.length + Math.round(140 * F), JUNGLE, (x, z, s) => s.jf > 0.5 && s.pathD > 3 && s.slope < 0.4 && !inZone(x, z, 1), { spacing: 3.4, scale: [0.8, 1.3], sink: 0.1, collide: 0.25 });
    place(treeFerns, treeFerns.length + Math.round(26 * F), ALL, (x, z, s) => s.jf < 0.3 && s.h > 0.4 && s.h < 3 && nearWater(x, z) && s.pathD > 3 && !inZone(x, z), { spacing: 3.5, scale: [0.8, 1.2], tries: 120 });
    const cycads = [];
    place(cycads, Math.round(70 * F), [-240, -240, 240, 200], (x, z, s) => s.slope < 0.3 && s.pathD > 3 && s.h > 0.6 && s.q < 1.0 && !inZone(x, z, 2) && (s.jf > 0.3 || r() < 0.5),
      { spacing: 3, scale: [0.8, 1.35], sink: 0.05, collide: 0.4 });
    const ferns = [];
    place(ferns, Math.round(1900 * F), JUNGLE, (x, z, s) => s.jf > 0.45 && s.pathD > 1.3 && s.slope < 0.5 && !inZone(x, z), { scale: [0.7, 1.45], tilt: 0.2, tries: 6 });
    place(ferns, ferns.length + Math.round(320 * F), ALL, (x, z, s) => s.jf < 0.45 && s.h > 0.3 && s.slope < 0.35 && s.pathD > 1.5 && !inZone(x, z) && (nearWater(x, z) || s.q > 0.86),
      { scale: [0.7, 1.3], tilt: 0.2, tries: 40 });
    const bushes = [];
    place(bushes, Math.round(260 * F), JUNGLE, (x, z, s) => s.jf > 0.5 && s.pathD > 2 && s.pathD < 14 && s.slope < 0.5 && !inZone(x, z), { scale: [0.9, 1.8], tilt: 0.15, tries: 40 });
    place(bushes, bushes.length + Math.round(520 * F), JUNGLE, (x, z, s) => s.jf > 0.5 && s.pathD > 2.2 && s.slope < 0.5 && !inZone(x, z), { scale: [0.8, 1.7], tilt: 0.15, tries: 8 });
    place(bushes, bushes.length + Math.round(260 * F), ALL, (x, z, s) => s.jf < 0.5 && s.h > 0.6 && s.slope < 0.4 && s.pathD > 2.5 && !inZone(x, z, 1) && (s.q > 0.8 || groves(x / 60, z / 60) > 0.35),
      { scale: [0.8, 1.6], tilt: 0.15, tries: 30 });
    const rocks = [];
    place(rocks, 60, JUNGLE, (x, z, s) => s.jf > 0.4 && s.pathD > 2 && !inZone(x, z), { scale: [0.4, 1.6], spacing: 2, tilt: 0.4 });
    place(rocks, rocks.length + 120, ALL, (x, z, s) => s.jf < 0.4 && s.h > 0.2 && s.pathD > 2.5 && !inZone(x, z, 1) && (s.slope > 0.12 || r() < 0.25) && s.q < 1.1,
      { scale: [0.5, 2.6], spacing: 2.5, tilt: 0.5, tries: 40 });
    for (const rk of rocks) if (rk.s > 1.1) this.colliders.push({ x: rk.x, z: rk.z, r: rk.s * 0.85 });
    const logs = [];
    place(logs, 22, JUNGLE, (x, z, s) => s.jf > 0.5 && s.pathD > 3.5 && s.slope < 0.2 && !inZone(x, z, 3), { spacing: 6, tries: 60 });
    place(logs, logs.length + 6, ALL, (x, z, s) => s.jf < 0.3 && s.h > 0.6 && s.slope < 0.15 && s.pathD > 4 && !inZone(x, z, 4) && s.q < 0.9, { spacing: 6, tries: 60 });
    const reeds = [];
    place(reeds, Math.round(420 * F), ALL, (x, z, s) => s.h > WATER_LEVEL - 0.35 && s.h < WATER_LEVEL + 0.5 && s.slope < 0.25 && s.pathD > 1.5 && !inZone(x, z),
      { scale: [0.75, 1.3], tilt: 0.15, tries: 60 });

    await new Promise((res) => setTimeout(res, 0));

    // Materials.
    const leafTint = (h, s, l) => new THREE.Color().setHSL(h, s, l);
    const mats = {
      fern: leafMaterial(t.fern, leafTint(0.27, 0.45, 0.5), 0.55, sun),
      palm: leafMaterial(t.palm, leafTint(0.22, 0.4, 0.52), 0.55, sun),
      broad: leafMaterial(t.broadleaf, leafTint(0.28, 0.35, 0.45), 0.5, sun),
      canopy: leafMaterial(t.canopy, leafTint(0.26, 0.4, 0.5), 0.6, sun),
      canopyDry: leafMaterial(t.canopy, leafTint(0.17, 0.45, 0.52), 0.6, sun),
      bark: barkMaterial(t, new THREE.Color(0.72, 0.64, 0.56), 0.6),
      palmBark: barkMaterial(t, new THREE.Color(0.85, 0.75, 0.62), 0.6),
      fernBark: barkMaterial(t, new THREE.Color(0.38, 0.3, 0.24), 0.6),
      rock: rockMaterial(t),
      reed: bladeMaterial([0.035, 0.05, 0.012], [0.19, 0.22, 0.07], 0.45, sun),
    };
    this.materials = mats;

    // Several shape variants per kind; instances pick one at random.
    const variants = (fn, k, seed) => Array.from({ length: k }, (_, i) => fn(seed + i * 17));
    const add = (name, geos, list, matOf, opt = {}) => {
      const buckets = geos.map(() => []);
      list.forEach((it, i) => buckets[i % geos.length].push(it));
      geos.forEach((g, vi) => {
        for (const part of ['trunk', 'leaves']) {
          if (!g[part]) continue;
          this.addInstanced(`${name}-${part}`, g[part], matOf(part), buckets[vi], opt);
        }
      });
    };
    add('canopy', variants(canopyTreeGeo, 2, 11), canopy, (p) => (p === 'trunk' ? mats.bark : mats.canopy), { cast: true, shadeVar: 0.18 });
    add('umbrella', variants(umbrellaTreeGeo, 2, 31), umbrella, (p) => (p === 'trunk' ? mats.bark : mats.canopyDry), { cast: true, shadeVar: 0.15 });
    add('palm', variants(palmGeo, 2, 51), palms, (p) => (p === 'trunk' ? mats.palmBark : mats.palm), { cast: true, shadeVar: 0.15 });
    add('treefern', variants(treeFernGeo, 1, 71), treeFerns, (p) => (p === 'trunk' ? mats.fernBark : mats.fern), { cast: true, shadeVar: 0.15, small: 140 });
    add('cycad', variants(cycadGeo, 1, 91), cycads, (p) => (p === 'trunk' ? mats.fernBark : mats.palm), { shadeVar: 0.12, small: 110 });
    add('fern', variants(fernGeo, 2, 111), ferns, () => mats.fern, { shadeVar: 0.22, small: 75 });
    add('bush', variants(bushGeo, 2, 131), bushes, () => mats.broad, { shadeVar: 0.2, small: 95 });
    add('rock', variants(rockGeo, 3, 151), rocks, () => mats.rock, { cast: true, shadeVar: 0.12, grey: true });
    add('reed', variants(reedGeo, 1, 171), reeds, () => mats.reed, { shadeVar: 0.15, small: 80 });
    const logGeos = variants(logGeo, 1, 191);
    add('log', logGeos, logs, () => mats.bark, { cast: true, shadeVar: 0.1 });
    logs.forEach((lg) => {
      for (const d of [-0.35, 0, 0.35]) {
        this.colliders.push({ x: lg.x + Math.cos(lg.rot) * d * 6, z: lg.z - Math.sin(lg.rot) * d * 6, r: 0.55 });
      }
    });

    // Grass.
    this.mask = grassMask(T);
    this.grass = makeGrass(T, this.mask, sun, this.grassMax, this.grassSize);
    this.group.add(this.grass.mesh);
    this.setDensity(this.foliage);
    this.counts = { canopy: canopy.length, umbrella: umbrella.length, palms: palms.length, treeFerns: treeFerns.length, cycads: cycads.length,
      ferns: ferns.length, bushes: bushes.length, rocks: rocks.length, logs: logs.length, reeds: reeds.length };
    this.scene.add(this.group);
    return this;
  }

  addInstanced(name, geo, mat, list, opt) {
    if (!list.length) return;
    // Split into spatial groups so frustum culling can skip what is off screen.
    const cell = opt.small ? 120 : 300;
    const groups = new Map();
    for (const it of list) {
      const k = Math.floor(it.x / cell) * 1000 + Math.floor(it.z / cell);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(it);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    const r = rng(name.length * 31 + list.length);
    for (const items of groups.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, i) => {
        e.set(it.tilt || 0, it.rot, it.tilt2 || 0);
        q.setFromEuler(e);
        mesh.setMatrixAt(i, m4.compose(p.set(it.x, it.y, it.z), q, s.setScalar(it.s)));
        const v = 1 + (r() - 0.5) * 2 * opt.shadeVar;
        if (opt.grey) c.setRGB(v, v * 0.98, v * 0.95);
        else c.setRGB(v * (1 + (r() - 0.5) * 0.12), v, v * (1 + (r() - 0.5) * 0.2));
        mesh.setColorAt(i, c);
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = !!opt.cast;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.name = name;
      this.group.add(mesh);
      if (opt.small) this.small.push({ mesh, range: opt.small });
    }
  }

  /** 0..1 foliage density from the quality settings. */
  setDensity(f) {
    this.foliage = f;
    if (this.grass) this.grass.mesh.geometry.instanceCount = Math.max(2000, Math.round(this.grass.maxCount * Math.min(1, 0.25 + 0.75 * f)));
  }

  update(camera, playerPos) {
    if (!this.grass) return;
    const cx = camera.position.x, cz = camera.position.z;
    camera.getWorldDirection(_dir);
    const fl = Math.hypot(_dir.x, _dir.z) || 1;
    this.grass.center.value.set(cx + (_dir.x / fl) * this.grassSize * 0.24, cz + (_dir.z / fl) * this.grassSize * 0.24);
    if (playerPos) this.grass.push.value.copy(playerPos);
    const k = 0.6 + 0.4 * this.foliage;
    for (const sg of this.small) {
      const b = sg.mesh.boundingSphere;
      const d = Math.hypot(b.center.x - cx, b.center.z - cz) - b.radius;
      sg.mesh.visible = d < sg.range * k;
    }
  }
}

const _dir = new THREE.Vector3();
