// Fossils to dig up: each one is built from simple shapes in bone-colored stone (no downloads),
// with a Field Guide picture and a true, kid-sized fact.
import * as THREE from 'three/webgpu';
import { positionWorld, mx_noise_float, vec3, mix, float, smoothstep, uniform } from 'three/tsl';
import { TAU } from '../engine/util.js';

let boneMat = null, darkMat = null, slabMat = null;
/** 0..1 warm glow on the bones while a fossil comes out of the ground (no extra light needed). */
export const fossilGlow = uniform(0);
function materials() {
  if (boneMat) return;
  const n = mx_noise_float(positionWorld.mul(3.2)).mul(0.5).add(0.5);
  const fine = mx_noise_float(positionWorld.mul(17)).mul(0.5).add(0.5);
  boneMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 });
  boneMat.colorNode = mix(vec3(0.5, 0.4, 0.27), vec3(0.78, 0.68, 0.5), n).mul(fine.mul(0.25).add(0.82));
  boneMat.emissiveNode = vec3(1, 0.77, 0.42).mul(fossilGlow);
  darkMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  darkMat.colorNode = vec3(0.12, 0.085, 0.06).mul(n.mul(0.4).add(0.8));
  slabMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  slabMat.colorNode = mix(vec3(0.33, 0.28, 0.22), vec3(0.5, 0.44, 0.35), smoothstep(0.3, 0.7, n)).mul(fine.mul(0.2).add(0.85));
  void float;
}

function add(g, geo, m, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  o.scale.set(sx, sy, sz);
  o.castShadow = true;
  o.receiveShadow = true;
  g.add(o);
  return o;
}

// Each build returns a group lying in the pit: x is the long axis (4.5 m), z the short (3 m).
function triSkull() {
  const g = new THREE.Group();
  // Frill: a wide fan of bone with a scalloped edge.
  const frill = new THREE.CylinderGeometry(1.15, 1.15, 0.16, 28, 1, false, 0, Math.PI);
  add(g, frill, boneMat, -0.55, 0.12, 0, 0, Math.PI, 0, 1, 1, 1.05); // half-disc behind the skull
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI / 2 + (i / 12) * Math.PI;
    add(g, new THREE.SphereGeometry(0.1, 8, 6), boneMat, -0.55 + Math.cos(a) * 1.17, 0.12, Math.sin(a) * 1.2, 0, 0, 0, 1, 0.7, 1);
  }
  // Skull: a long tapered head.
  add(g, new THREE.SphereGeometry(0.5, 16, 12), boneMat, 0.35, 0.18, 0, 0, 0, 0, 1.7, 0.6, 0.85);
  add(g, new THREE.SphereGeometry(0.17, 10, 8), darkMat, 0.32, 0.36, 0.32, 0, 0, 0, 1, 0.6, 0.9);
  add(g, new THREE.SphereGeometry(0.17, 10, 8), darkMat, 0.32, 0.36, -0.32, 0, 0, 0, 1, 0.6, 0.9);
  // Brow horns, nose horn and beak.
  const horn = new THREE.ConeGeometry(0.13, 1.05, 12);
  for (const s of [-1, 1]) add(g, horn, boneMat, 0.62, 0.34, s * 0.3, 0, 0, -1.25, 1, 1, 1).rotateX(s * -0.25);
  add(g, new THREE.ConeGeometry(0.1, 0.38, 10), boneMat, 1.12, 0.32, 0, 0, 0, -1.05);
  add(g, new THREE.ConeGeometry(0.16, 0.42, 10), boneMat, 1.36, 0.12, 0, 0, 0, -1.9, 1, 1, 0.8);
  g.position.y = -0.15;
  return g;
}

function ammonite() {
  const g = new THREE.Group();
  // A coiled shell: rings of vertices along a widening spiral, with ribs.
  const turns = 3.2, seg = 220, ring = 14;
  const pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, a = t * turns * TAU;
    const R = 0.07 * Math.exp(0.124 * a);
    const r = R * 0.42 * (1 + 0.06 * Math.sin(a * 7.5));
    const cx = Math.cos(a) * R, cz = Math.sin(a) * R;
    for (let j = 0; j < ring; j++) {
      const b = (j / ring) * TAU;
      const nx = Math.cos(a), nz = Math.sin(a);
      pos.push(cx + nx * Math.cos(b) * r, Math.sin(b) * r * 0.55, cz + nz * Math.cos(b) * r);
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < ring; j++) {
      const a = i * ring + j, b = i * ring + ((j + 1) % ring), c = a + ring, d = b + ring;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  add(g, geo, boneMat, 0, 0.12, 0);
  g.scale.setScalar(1.05);
  g.position.y = -0.1;
  return g;
}

function paraCrest() {
  const g = new THREE.Group();
  add(g, new THREE.SphereGeometry(0.42, 16, 12), boneMat, 0.7, 0.16, 0, 0, 0, 0, 1.6, 0.55, 0.75);
  add(g, new THREE.SphereGeometry(0.15, 10, 8), darkMat, 0.62, 0.3, 0.24, 0, 0, 0, 1, 0.6, 0.8);
  // Duck-like bill.
  add(g, new THREE.SphereGeometry(0.3, 14, 10), boneMat, 1.35, 0.1, 0, 0, 0, 0, 1.3, 0.35, 0.75);
  // The long hollow crest curving back.
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.55, 0.26, 0), new THREE.Vector3(0.0, 0.3, 0), new THREE.Vector3(-0.8, 0.26, 0.05), new THREE.Vector3(-1.55, 0.18, 0.12),
  ]);
  add(g, new THREE.TubeGeometry(curve, 40, 0.13, 12, false), boneMat, 0, 0, 0);
  add(g, new THREE.SphereGeometry(0.13, 10, 8), boneMat, -1.55, 0.18, 0.12);
  // A few neck bones trailing off.
  for (let i = 0; i < 5; i++) add(g, new THREE.CylinderGeometry(0.11, 0.12, 0.2, 10), boneMat, 0.2 - i * 0.05, 0.1, 0.5 + i * 0.24, Math.PI / 2, 0, 0.2);
  g.position.y = -0.12;
  return g;
}

function footprints() {
  const g = new THREE.Group();
  const slab = new THREE.BoxGeometry(4.1, 0.22, 2.7, 1, 1, 1);
  add(g, slab, slabMat, 0, 0.0, 0);
  const print = (x, z, rot) => {
    const p = new THREE.Group();
    p.position.set(x, 0.112, z);
    p.rotation.y = rot;
    const toe = new THREE.SphereGeometry(0.1, 10, 8);
    for (const [a, l] of [[-0.42, 0.42], [0, 0.5], [0.42, 0.42]]) {
      const m = new THREE.Mesh(toe, darkMat);
      m.position.set(Math.sin(a) * l * 0.6 + 0, 0, Math.cos(a) * l * 0.6 + 0.12);
      m.scale.set(0.9, 0.12, l * 4.2);
      m.rotation.y = a;
      p.add(m);
    }
    const heel = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), darkMat);
    heel.scale.set(1.1, 0.1, 0.9);
    p.add(heel);
    g.add(p);
  };
  print(-1.35, -0.45, Math.PI / 2);
  print(0.05, 0.42, Math.PI / 2);
  print(1.45, -0.42, Math.PI / 2);
  g.position.y = -0.03;
  return g;
}

const svg = (body) => `<svg viewBox="0 0 120 70" aria-hidden="true"><g fill="none" stroke="#f2d9a6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;

export const FOSSILS = [
  {
    id: 'tri_skull', name: 'Triceratops skull', build: triSkull,
    fact: 'A Triceratops skull could be over 2 meters long. Its big frill was solid bone!',
    svg: svg('<path d="M18 50 A26 26 0 0 1 44 16 L44 54 Z"/><path d="M44 22 Q78 20 98 38 Q80 52 44 50"/><path d="M60 26 L84 8"/><path d="M66 30 L92 14"/><path d="M94 34 L104 28"/><circle cx="62" cy="34" r="3"/>'),
  },
  {
    id: 'ammonite', name: 'Giant ammonite', build: ammonite,
    fact: 'Ammonites were sea animals with spiral shells. They lived at the same time as the dinosaurs. Their living cousins are squid and octopuses.',
    svg: svg('<path d="M60 35 m-3 0 a3 3 0 1 1 6 0 a8 8 0 1 1 -16 0 a14 14 0 1 1 28 0 a21 21 0 1 1 -42 0 a28 28 0 0 1 56 0"/>'),
  },
  {
    id: 'para_crest', name: 'Parasaurolophus crest', build: paraCrest,
    fact: 'Its long, hollow crest connected to its nose. Scientists think blowing air through it made deep, trumpet-like calls.',
    svg: svg('<path d="M70 40 Q86 38 104 46 Q88 54 70 50 Z"/><path d="M70 40 Q50 32 30 26 Q16 22 12 28"/><path d="M62 50 Q50 46 46 40"/><circle cx="66" cy="44" r="2.5"/>'),
  },
  {
    id: 'footprint', name: 'Dinosaur trackway', build: footprints,
    fact: 'Three-toed footprints were made by dinosaurs walking on their back legs. Tracks help scientists work out how fast dinosaurs walked.',
    svg: svg('<path d="M28 40 l-8 -14 M28 40 l0 -18 M28 40 l8 -14"/><circle cx="28" cy="44" r="4"/><path d="M60 30 l-8 -14 M60 30 l0 -18 M60 30 l8 -14"/><circle cx="60" cy="34" r="4"/><path d="M92 44 l-8 -14 M92 44 l0 -18 M92 44 l8 -14"/><circle cx="92" cy="48" r="4"/>'),
  },
];

/** Builds the fossil model for an id. */
export function buildFossil(id) {
  materials();
  const f = FOSSILS.find((x) => x.id === id) || FOSSILS[0];
  const g = f.build();
  g.name = `fossil-${f.id}`;
  return g;
}
