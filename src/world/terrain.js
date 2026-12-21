// Terrain: height function, chunked meshes with baked splat weights and ambient occlusion,
// and a node material that blends grass, dirt, rock, mud and jungle leaf litter.
import * as THREE from 'three/webgpu';
import {
  Fn, texture, attribute, positionWorld, normalWorld, vec2, vec3, vec4, float, mix, smoothstep,
  normalMap, abs, pow, max, uniform, saturate, dot,
} from 'three/tsl';
import { makeNoise2D, fbm, ridged, smoothstep as ss, clamp, lerp, distToPolyline } from '../engine/util.js';
import { SPOTS, PATHS, RIVERS, WATER_LEVEL } from './layout.js';

const n1 = makeNoise2D(11), n2 = makeNoise2D(23), n3 = makeNoise2D(37), n4 = makeNoise2D(41);

const VALLEY = { cx: 0, cz: -30, rx: 262, rz: 268 };
const PLATEAU_TOP = 16.5;

/** Normalized distance from the valley center: under ~0.9 is the valley floor, over 1 the mountains. */
export function valleyQ(x, z) {
  const qx = (x - VALLEY.cx) / VALLEY.rx, qz = (z - VALLEY.cz) / VALLEY.rz;
  return Math.sqrt(qx * qx + qz * qz);
}

export function edgeZ(x) {
  // Northern edge of the jungle plateau, with a bulge for the overlook outcrop.
  return 100 + 5 * n1(x * 0.014, 3.1) - 6 * Math.exp(-(((x - SPOTS.overlook.x) / 12) ** 2));
}
function slopeWidth(x) {
  // Gentle ramp between x = 20 and 58 (the trail down); steep cliffs elsewhere.
  const ramp = ss(12, 24, x) * (1 - ss(54, 66, x));
  return lerp(7, 46, ramp);
}

const pathList = Object.values(PATHS);

/** Analytic terrain height (meters). */
export function heightFn(x, z) {
  // Valley bowl and surrounding mountains.
  const qx = (x - VALLEY.cx) / VALLEY.rx, qz = (z - VALLEY.cz) / VALLEY.rz;
  const q = Math.sqrt(qx * qx + qz * qz);
  let h = 2.2 + 2.4 * fbm(n1, x / 120, z / 120, 3) + 0.9 * fbm(n2, x / 34, z / 34, 2);
  h += 9 * ss(0.72, 1.0, q);
  const m = ss(0.9, 1.35, q);
  if (m > 0) {
    // Broad, rounded jungle ridges first, then taller far peaks.
    const r = ridged(n3, x / 330, z / 330, 3);
    const f = fbm(n4, x / 150, z / 150, 3);
    h += m * (20 + 50 * r + 14 * f) + ss(1.3, 2.4, q) * (60 + 100 * r + 30 * f);
  }

  // Southern jungle plateau with cliffs, a walkable ramp, and the overlook outcrop.
  const ez = edgeZ(x), sw = slopeWidth(x);
  const pf = ss(ez - sw, ez, z);
  if (pf > 0) {
    const top = PLATEAU_TOP + 1.6 * fbm(n2, x / 46, z / 46, 3) + 6 * ss(200, 245, z) + 0.6 * fbm(n3, x / 12, z / 12, 2);
    h = lerp(h, Math.max(h, top), pf);
  }
  // Overlook: raised rocky lip.
  const od = Math.hypot(x - SPOTS.overlook.x, z - SPOTS.overlook.z);
  h += 1.4 * ss(9, 2, od);

  // Lake basin.
  const L = SPOTS.lake;
  const lx = x - L.x, lz = z - L.z, ld = Math.hypot(lx, lz);
  const ang = Math.atan2(lz, lx);
  const R = L.r + 10 * n3(Math.cos(ang) * 1.4 + 7, Math.sin(ang) * 1.4) + 6 * n1(Math.cos(ang) * 3, Math.sin(ang) * 3 + 5);
  const lt = ld / R;
  if (lt < 1.6) h = lerp(h, Math.min(h, -4.2 + 2.5 * lt * lt), ss(1.55, 0.7, lt));

  // Rivers.
  for (const river of RIVERS) {
    const r = distToPolyline(x, z, river);
    if (r.d < 34) {
      const w = 6.5 + 2.5 * n2(r.t * 9, 1.7);
      const bed = -2.4 + 0.4 * n1(x / 20, z / 20);
      h = lerp(h, Math.min(h, bed), ss(w + 18, w * 0.35, r.d));
    }
  }

  // Volcano (far north-west).
  const V = SPOTS.volcano;
  const vd = Math.hypot(x - V.x, z - V.z);
  if (vd < 300) {
    // Radial ribs and gullies run down the cone.
    const a = Math.atan2(z - V.z, x - V.x);
    const rib = ridged(n4, Math.cos(a) * 2.6 + vd / 160, Math.sin(a) * 2.6 + vd / 160, 3);
    const cone = 235 * Math.pow(1 - ss(0, 300, vd), 1.45) * (0.9 + 0.16 * rib) + 6 * fbm(n4, x / 40, z / 40, 2);
    const crater = 44 * ss(52, 18, vd);
    h = Math.max(h, cone - crater);
  }

  // Flattened areas.
  h = flatten(h, x, z, SPOTS.camp, 15, 7);
  h = flatten(h, x, z, SPOTS.pen, 17, 7);
  h = flatten(h, x, z, SPOTS.dig, 13, 6);
  const dd = Math.hypot(x - SPOTS.dig.x, z - SPOTS.dig.z);
  h -= 1.1 * ss(6.5, 4.2, dd);

  // Paths are slightly sunken.
  for (const p of pathList) {
    const r = distToPolyline(x, z, p);
    if (r.d < 3) h -= 0.18 * ss(3, 0.5, r.d);
  }
  return h;
}

const flatCache = new Map();
function flatten(h, x, z, spot, r, fade) {
  const d = Math.hypot(x - spot.x, z - spot.z);
  if (d > r + fade) return h;
  let target = flatCache.get(spot);
  if (target === undefined) {
    target = 0;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      target += heightNoFlat(spot.x + Math.cos(a) * 6, spot.z + Math.sin(a) * 6);
    }
    target = target / 9 + 0.1;
    flatCache.set(spot, target);
  }
  return lerp(h, target, ss(r + fade, r, d));
}
function heightNoFlat(x, z) {
  const qx = (x - VALLEY.cx) / VALLEY.rx, qz = (z - VALLEY.cz) / VALLEY.rz;
  const q = Math.sqrt(qx * qx + qz * qz);
  let h = 2.2 + 2.4 * fbm(n1, x / 120, z / 120, 3) + 0.9 * fbm(n2, x / 34, z / 34, 2);
  h += 9 * ss(0.72, 1.0, q);
  const ez = edgeZ(x), sw = slopeWidth(x);
  const pf = ss(ez - sw, ez, z);
  if (pf > 0) h = lerp(h, Math.max(h, PLATEAU_TOP + 1.6 * fbm(n2, x / 46, z / 46, 3)), pf);
  return h;
}

/** 0..1: how much of the jungle (plateau) this point is in. */
export function jungleFactor(x, z) {
  const ez = edgeZ(x);
  return ss(ez - 4, ez + 10, z) * (1 - ss(232, 262, z));
}

export function distToPaths(x, z) {
  let best = 1e9;
  for (const p of pathList) best = Math.min(best, distToPolyline(x, z, p).d);
  return best;
}

// ------------------------------------------------------------------------------------------
// Height grid used by both the mesh and gameplay (so feet match the rendered ground).

export const GRID = { half: 300, step: 3 };
GRID.n = Math.round((GRID.half * 2) / GRID.step) + 1;

export class Terrain {
  constructor() {
    const { n, half, step } = GRID;
    this.heights = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      const z = -half + j * step;
      for (let i = 0; i < n; i++) this.heights[j * n + i] = heightFn(-half + i * step, z);
    }
  }

  /** Height at any point: interpolated from the grid inside it, analytic outside. */
  heightAt(x, z) {
    const { n, half, step } = GRID;
    const fx = (x + half) / step, fz = (z + half) / step;
    if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return heightFn(x, z);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const H = this.heights;
    const h00 = H[j * n + i], h10 = H[j * n + i + 1], h01 = H[(j + 1) * n + i], h11 = H[(j + 1) * n + i + 1];
    // Match the triangle split used by the mesh (diagonal from 00 to 11).
    if (u > v) return h00 + (h10 - h00) * u + (h11 - h10) * v;
    return h00 + (h01 - h00) * v + (h11 - h01) * u;
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 1.5;
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }

  /** Steepness 0 (flat) .. 1 (vertical). */
  slopeAt(x, z) { return 1 - this.normalAt(x, z, _n).y; }

  /** Ground makeup at a point (for placing plants and props). Returns a shared object. */
  surfaceAt(x, z) {
    const h = this.heightAt(x, z);
    const ny = this.normalAt(x, z, _n).y;
    surfaceWeights(x, z, h, ny, 0, _sp, _ex, 0);
    const o = _surf;
    o.h = h; o.slope = 1 - ny; o.dirt = _sp[0]; o.rock = _sp[1]; o.mud = _sp[2]; o.litter = _sp[3];
    o.tint = _ex[0]; o.ao = _ex[1];
    return o;
  }

  /** Heights as a half-float texture (filterable on every GPU), shared by water and grass. */
  heightTextureHalf() {
    if (this._hTex) return this._hTex;
    const { n } = GRID;
    const hf = new Uint16Array(n * n);
    for (let i = 0; i < hf.length; i++) hf[i] = THREE.DataUtils.toHalfFloat(this.heights[i]);
    const tex = (this._hTex = new THREE.DataTexture(hf, n, n, THREE.RedFormat, THREE.HalfFloatType));
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  async buildMeshes(textures, quality) {
    const material = this.material = makeMaterial(textures);
    const group = new THREE.Group();
    group.name = 'terrain';
    const { n, half, step } = GRID;
    // Inner area: 5 x 5 chunks for frustum culling.
    const chunks = 5, cells = (n - 1) / chunks;
    for (let cj = 0; cj < chunks; cj++) {
      for (let ci = 0; ci < chunks; ci++) {
        const geo = this.chunkGeometry(ci * cells, cj * cells, cells, step, -half, true);
        const mesh = new THREE.Mesh(geo, material);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        group.add(mesh);
      }
      await new Promise((r) => setTimeout(r, 0));
    }
    // Outer mountains: coarse ring around the inner area.
    group.add(this.outerMesh(material));
    return group;
  }

  chunkGeometry(i0, j0, cells, step, origin, skirt) {
    const { n } = GRID;
    const H = this.heights;
    const verts = (cells + 1) * (cells + 1);
    const skirtVerts = skirt ? (cells + 1) * 4 : 0;
    const pos = new Float32Array((verts + skirtVerts) * 3);
    const nor = new Float32Array((verts + skirtVerts) * 3);
    const splat = new Float32Array((verts + skirtVerts) * 4);
    const extra = new Float32Array((verts + skirtVerts) * 2);
    const idx = [];
    let k = 0;
    const vertex = (i, j, drop = 0) => {
      const x = origin + i * step, z = origin + j * step;
      const ii = Math.min(n - 1, Math.max(0, i)), jj = Math.min(n - 1, Math.max(0, j));
      const h = H[jj * n + ii];
      pos[k * 3] = x; pos[k * 3 + 1] = h - drop; pos[k * 3 + 2] = z;
      const hl = H[jj * n + Math.max(0, ii - 1)], hr = H[jj * n + Math.min(n - 1, ii + 1)];
      const hd = H[Math.max(0, jj - 1) * n + ii], hu = H[Math.min(n - 1, jj + 1) * n + ii];
      _n.set(hl - hr, 2 * step, hd - hu).normalize();
      nor[k * 3] = _n.x; nor[k * 3 + 1] = _n.y; nor[k * 3 + 2] = _n.z;
      // Local concavity for baked ambient occlusion.
      let avg = 0;
      for (const [di, dj] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, 2], [-2, 2], [2, -2]]) {
        avg += H[Math.min(n - 1, Math.max(0, jj + dj)) * n + Math.min(n - 1, Math.max(0, ii + di))];
      }
      avg /= 8;
      surfaceWeights(x, z, h, _n.y, avg - h, splat, extra, k);
      return k++;
    };
    for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) vertex(i0 + i, j0 + j);
    const w = cells + 1;
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
        idx.push(a, c, d, a, d, b);
      }
    }
    if (skirt) {
      // Skirts hide cracks where chunks meet the coarse outer ring.
      const edges = [
        [...Array(w).keys()].map((i) => [i, 0]),
        [...Array(w).keys()].map((i) => [cells - i, cells]),
        [...Array(w).keys()].map((j) => [0, cells - j]),
        [...Array(w).keys()].map((j) => [cells, j]),
      ];
      for (const e of edges) {
        const top = e.map(([i, j]) => j * w + i);
        const bottom = e.map(([i, j]) => vertex(i0 + i, j0 + j, 40));
        for (let m = 0; m < top.length - 1; m++) idx.push(top[m], bottom[m], bottom[m + 1], top[m], bottom[m + 1], top[m + 1]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', worldUV(pos));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
    g.setAttribute('extra', new THREE.BufferAttribute(extra, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }

  outerMesh(material) {
    const half = 1600, step = 20, inner = GRID.half;
    const n = Math.round((half * 2) / step) + 1;
    const hs = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hs[j * n + i] = heightFn(-half + i * step, -half + j * step);
    const pos = [], nor = [], spl = [], ext = [], idx = [];
    const map = new Int32Array(n * n).fill(-1);
    const sp = new Float32Array(4), ex = new Float32Array(2);
    const get = (i, j) => {
      const key = j * n + i;
      if (map[key] >= 0) return map[key];
      const x = -half + i * step, z = -half + j * step, h = hs[key];
      const hl = hs[j * n + Math.max(0, i - 1)], hr = hs[j * n + Math.min(n - 1, i + 1)];
      const hd = hs[Math.max(0, j - 1) * n + i], hu = hs[Math.min(n - 1, j + 1) * n + i];
      _n.set(hl - hr, 2 * step, hd - hu).normalize();
      surfaceWeights(x, z, h, _n.y, 0, sp, ex, 0);
      pos.push(x, h, z); nor.push(_n.x, _n.y, _n.z); spl.push(sp[0], sp[1], sp[2], sp[3]); ext.push(ex[0], ex[1]);
      return (map[key] = pos.length / 3 - 1);
    };
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const x0 = -half + i * step, z0 = -half + j * step;
        // Skip cells fully inside the detailed inner area.
        if (x0 >= -inner && x0 + step <= inner && z0 >= -inner && z0 + step <= inner) continue;
        const a = get(i, j), b = get(i + 1, j), c = get(i, j + 1), d = get(i + 1, j + 1);
        idx.push(a, c, d, a, d, b);
      }
    }
    // Skirts along the inner hole so no gap opens against the detailed chunks.
    const i0 = Math.round((half - inner) / step), i1 = Math.round((half + inner) / step);
    const drop = (vi) => {
      pos.push(pos[vi * 3], pos[vi * 3 + 1] - 40, pos[vi * 3 + 2]);
      nor.push(nor[vi * 3], nor[vi * 3 + 1], nor[vi * 3 + 2]);
      spl.push(spl[vi * 4], spl[vi * 4 + 1], spl[vi * 4 + 2], spl[vi * 4 + 3]);
      ext.push(ext[vi * 2], ext[vi * 2 + 1]);
      return pos.length / 3 - 1;
    };
    for (let k = i0; k < i1; k++) {
      for (const [ia, ja, ib, jb] of [[k, i0, k + 1, i0], [k + 1, i1, k, i1], [i0, k + 1, i0, k], [i1, k, i1, k + 1]]) {
        const a = get(ia, ja), b = get(ib, jb), da = drop(a), db = drop(b);
        idx.push(a, da, db, a, db, b, a, db, da, a, b, db);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', worldUV(pos));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('splat', new THREE.Float32BufferAttribute(spl, 4));
    g.setAttribute('extra', new THREE.Float32BufferAttribute(ext, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.name = 'terrain-outer';
    return mesh;
  }

  /** Terrain heights as a float texture (for water depth and shoreline foam). */
  heightTexture() {
    const { n } = GRID;
    const tex = new THREE.DataTexture(this.heights, n, n, THREE.RedFormat, THREE.FloatType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }
}

const _n = new THREE.Vector3();
const _sp = new Float32Array(4), _ex = new Float32Array(2), _surf = {};

/** uv = world xz: normal maps use it to orient their tangent frame. */
function worldUV(pos) {
  const n = pos.length / 3, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = pos[i * 3] * 0.25; uv[i * 2 + 1] = pos[i * 3 + 2] * 0.25; }
  return new THREE.BufferAttribute(uv, 2);
}

/**
 * Per-vertex surface weights: splat = (dirt, rock, mud, litter); grass is the remainder.
 * extra = (macro tint 0..1, ambient occlusion 0..1).
 */
function surfaceWeights(x, z, h, ny, concavity, splat, extra, k) {
  const slope = 1 - ny;
  const jf = jungleFactor(x, z);
  const pathD = distToPaths(x, z);
  let dirt = ss(2.6, 0.9, pathD) * 0.95;
  for (const [s, r] of [[SPOTS.camp, 13], [SPOTS.pen, 14], [SPOTS.dig, 12]]) {
    dirt = Math.max(dirt, ss(r, r * 0.55, Math.hypot(x - s.x, z - s.z)) * 0.9);
  }
  const vd = Math.hypot(x - SPOTS.volcano.x, z - SPOTS.volcano.z);
  let rock = ss(0.3, 0.52, slope);
  // Volcano: bare dark rock up high, forest on the lower flanks.
  rock = Math.max(rock, ss(150, 110, vd) * 0.9);
  rock = Math.max(rock, ss(120, 190, h) * 0.8 * ss(0.1, 0.3, slope + 0.1));
  const mud = ss(1.6, 0.2, h - WATER_LEVEL) * (1 - rock);
  const litter = jf * (1 - dirt) * (1 - rock);
  splat[k * 4] = clamp(dirt * (1 - rock));
  splat[k * 4 + 1] = clamp(rock);
  splat[k * 4 + 2] = clamp(mud);
  splat[k * 4 + 3] = clamp(litter);
  // Hills beyond the valley read as dense forest: lush tint and darker.
  const forest = ss(14, 40, h) * (1 - rock);
  extra[k * 2] = clamp(0.5 + 0.5 * fbm(n3, x / 70, z / 70, 3) * 1.6) * (1 - 0.8 * forest);
  // AO: darker in dips, and much darker under the jungle canopy (blocks sky light).
  const dip = clamp(concavity * 0.35, -0.2, 0.5);
  extra[k * 2 + 1] = clamp((1 - dip) * (1 - 0.46 * jf * (1 - ss(1.4, 0.4, pathD) * 0.35)) * (1 - 0.45 * forest), 0.2, 1);
}

function makeMaterial(t) {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = 'terrain';
  const splat = attribute('splat', 'vec4');
  const extra = attribute('extra', 'vec2');
  const wp = positionWorld;
  const uvA = wp.xz.mul(1 / 6.5);
  const uvB = wp.xz.mul(1 / 4.2);
  const grassA = texture(t.grass, uvA).rgb.mul(0.65).add(texture(t.grass, wp.xz.mul(1 / 23)).rgb.mul(0.35));
  const dirtA = texture(t.dirt, uvB).rgb;
  const litterA = texture(t.litter, uvB).rgb;
  // Rock: bi-planar projection so cliffs are not stretched.
  const nw = normalWorld;
  const wx = abs(nw.x), wz = abs(nw.z);
  const rockA = mix(texture(t.rock, wp.zy.mul(1 / 11)).rgb, texture(t.rock, wp.xy.mul(1 / 11)).rgb, wz.div(wx.add(wz).add(0.0001)));
  const rockTop = texture(t.rock, wp.xz.mul(1 / 14)).rgb;
  const rockC = mix(rockA, rockTop, smoothstep(0.75, 0.95, nw.y));

  const tint = extra.x;
  const ao = extra.y;
  // Grass varies between lush green and sun-dried gold across the valley.
  const grassC = mix(grassA.mul(vec3(1.05, 1.0, 0.85)), grassA.mul(vec3(1.25, 1.05, 0.62)), smoothstep(0.45, 0.9, tint));
  let col = grassC;
  col = mix(col, dirtA, splat.x);
  col = mix(col, litterA.mul(1.08), splat.w);
  col = mix(col, dirtA.mul(vec3(0.55, 0.5, 0.45)), splat.z); // wet mud near water
  col = mix(col, rockC.mul(vec3(1.0, 0.96, 0.92)), splat.y);
  mat.colorNode = col;
  mat.roughnessNode = mix(mix(float(0.97), float(0.62), splat.z), float(0.88), splat.y);
  mat.metalnessNode = float(0);
  mat.aoNode = ao;
  const nGround = texture(t.groundN, uvA.mul(1.6));
  const nRock = texture(t.rockN, wp.xz.mul(1 / 9));
  mat.normalNode = normalMap(mix(nGround, nRock, splat.y), vec2(0.9, 0.9));
  return mat;
}
