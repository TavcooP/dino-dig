// Feeding the babies: the division activity. Each basket, some babies crowd around the trough
// and the ranger shares the berries fairly. Then the berries are dealt out one at a time to each
// baby, the "deal them out" model of division, and any leftovers go to little Pebble.
import * as THREE from 'three/webgpu';
import { Herd } from '../creatures/herd.js';
import { SPECIES } from '../creatures/dino.js';
import { SPOTS } from '../world/layout.js';
import { clamp, lerp, smooth } from '../engine/util.js';
import { audio } from '../audio/audio.js';
import { saves } from '../engine/save.js';

export const BABIES = [
  { name: 'Pebble', species: 'triceratops', size: 0.72 }, // the runt: gets the leftovers
  { name: 'Sprout', species: 'parasaurolophus', size: 1.0 },
  { name: 'Nibbles', species: 'triceratops', size: 1.0 },
  { name: 'Boulder', species: 'triceratops', size: 1.15 },
  { name: 'Clover', species: 'parasaurolophus', size: 0.95 },
  { name: 'Dot', species: 'triceratops', size: 0.9 },
  { name: 'Fern', species: 'parasaurolophus', size: 1.05 },
  { name: 'Twig', species: 'parasaurolophus', size: 0.88 },
  { name: 'Mo', species: 'triceratops', size: 1.05 },
];
const ROUNDS = 3;
const MAX_BERRIES = 110;

export class Feeding {
  constructor(game) {
    this.game = game;
    const w = (this.world = game.world);
    this.A = w.props.anchors;
    this.herd = new Herd(w, {
      speciesList: BABIES.map((b) => b.species), sizes: BABIES.map((b) => b.size), names: BABIES.map((b) => b.name),
      variants: BABIES.map((_, i) => i), count: BABIES.length, baby: true, seed: 21, zones: false,
      home: { x: SPOTS.pen.x, z: SPOTS.pen.z, r: 7.5 }, fence: 10.5,
    });
    w.herds.pen = this.herd;
    this.herd.onCall = (dino) => audio.call('baby', dino.position, 0.35);
    this.pebble = this.herd.members[0];
    // Trough frame: T center, along its length, N pointing into the pen (away from the gate).
    const tr = this.A.trough;
    this.T = new THREE.Vector3(tr.x, tr.y, tr.z);
    this.along = tr.along.clone();
    this.N = new THREE.Vector3(-Math.cos(tr.facing), 0, -Math.sin(tr.facing));
    // Berries.
    const geo = new THREE.SphereGeometry(0.075, 10, 8);
    const mat = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#b0284f'), roughness: 0.35, metalness: 0 });
    mat.emissive = new THREE.Color('#3a0614');
    this.berries = new THREE.InstancedMesh(geo, mat, MAX_BERRIES);
    this.berries.count = 0;
    this.berries.castShadow = true;
    this.berries.frustumCulled = false;
    w.scene.add(this.berries);
    this.items = []; // { pos, from, to, t, dur, arc, scale, state }
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this.busy = false;
  }

  friend(name) {
    const st = saves.state;
    const b = BABIES.find((x) => x.name === name);
    st.friends[name] ??= { kind: SPECIES[b.species].name, level: 0, fed: 0 };
    return st.friends[name];
  }

  /** Where the k-th baby (of d) stands at the trough, facing its spot on the trough. */
  slot(k, d) {
    const spread = Math.min(1.2, 0.2 + (d - 1) * 0.15); // half-angle in radians
    const a = d === 1 ? 0 : -spread + (2 * spread * k) / (d - 1);
    const rho = 3.25 + Math.max(0, Math.abs(a) - 0.9); // outer babies stand clear of the trough ends
    const pos = this.T.clone().addScaledVector(this.N, Math.cos(a) * rho).addScaledVector(this.along, Math.sin(a) * rho);
    const s = clamp(Math.sin(a) * rho, -2.35, 2.35);
    const eat = this.T.clone().addScaledVector(this.along, s).addScaledVector(this.N, 0.12);
    return { pos, eat };
  }

  pebbleSpot() {
    const pos = this.T.clone().addScaledVector(this.along, 3.6).addScaledVector(this.N, -0.4);
    const eat = this.T.clone().addScaledVector(this.along, 2.9).addScaledVector(this.N, -0.45);
    eat.y = this.world.heightAt(eat.x, eat.z) + 0.08;
    return { pos, eat };
  }

  /** Picks the babies that have eaten least (so everyone gets turns), ordered left to right. */
  pickBabies(d) {
    const pool = this.herd.members.slice(1).map((m) => ({ m, fed: this.friend(m.name).fed + Math.random() * 0.5 }));
    pool.sort((a, b) => a.fed - b.fed);
    const chosen = pool.slice(0, d).map((p) => p.m);
    // Sort by where they are now around the trough so they do not cross paths.
    const side = (m) => (m.x - this.T.x) * this.along.x + (m.z - this.T.z) * this.along.z;
    chosen.sort((a, b) => side(a) - side(b));
    return chosen;
  }

  // ---------------------------------------------------------------- berries
  heap(n) {
    this.items.length = 0;
    const b = this.A.basket;
    for (let i = 0; i < Math.min(n, MAX_BERRIES); i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.3;
      const pos = new THREE.Vector3(b.x + Math.cos(a) * r, b.y - 0.08 + Math.random() * 0.16 + (0.3 - r) * 0.3, b.z + Math.sin(a) * r);
      this.items.push({ pos, from: null, to: null, t: 0, dur: 0, arc: 0, scale: 1, shrink: 0 });
    }
    this.berries.count = this.items.length;
    this.writeAll();
  }

  /** Throws one berry from the basket to a point. */
  toss(item, to, dur = 0.45) {
    item.from = item.pos.clone();
    item.to = to.clone();
    item.t = 0;
    item.dur = dur;
    item.arc = 0.5 + item.from.distanceTo(to) * 0.18;
  }

  writeAll() {
    const M = this._m, S = this._s;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      S.setScalar(Math.max(0.001, it.scale));
      M.compose(it.pos, this._q, S);
      this.berries.setMatrixAt(i, M);
    }
    this.berries.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    if (!this.items.length) return;
    for (const it of this.items) {
      if (it.from) {
        it.t += dt;
        const k = clamp(it.t / it.dur);
        it.pos.lerpVectors(it.from, it.to, k);
        it.pos.y += Math.sin(Math.PI * k) * it.arc;
        if (k >= 1) { it.from = null; it.pos.copy(it.to); }
      }
      if (it.shrink > 0) it.scale = Math.max(0, it.scale - dt / it.shrink);
    }
    this.writeAll();
  }

  /** A little cluster around a point on the trough for the j-th berry of a pile. */
  pileSpot(center, j) {
    const a = j * 2.4, r = 0.045 + Math.sqrt(j) * 0.05;
    const p = center.clone().addScaledVector(this.along, Math.cos(a) * Math.min(r, 0.42)).addScaledVector(this.N, Math.sin(a) * Math.min(r * 0.6, 0.3));
    p.y = center.y + 0.02 + Math.floor(j / 9) * 0.06;
    return p;
  }

  // ---------------------------------------------------------------- the activity
  async run() {
    if (this.busy) return;
    this.busy = true;
    const g = this.game, ui = g.ui, st = saves.state;
    const fs = this.A.feedSpot;
    const face = Math.atan2(this.T.x - fs.x, this.T.z - fs.z);
    const back = new THREE.Vector3(fs.x, 0, fs.z).addScaledVector(this.N, -3.6);
    back.y = this.world.heightAt(back.x, back.z) + 3.3;
    const look = this.T.clone().addScaledVector(this.N, 1.6);
    look.y += 0.2;
    await g.beginActivity({ spot: fs, heading: face, cam: { pos: back, look } });
    const first = st.progress.feedSessions === 0;
    if (first) {
      await g.say(['Here they are! Nine hungry babies.', 'Fair sharing means every baby gets the same amount. Any extras go to little Pebble.']);
    }
    for (let round = 0; round < ROUNDS; round++) {
      const p = g.engine.next({ ids: ['div_facts', 'div_remainder'] }, { theme: 'feeding', maxGroups: BABIES.length - 1 });
      const d = p.groups, n = p.total, q = Math.floor(n / d), rem = n - q * d;
      const kids = this.pickBabies(d);
      const slots = kids.map((m, k) => this.slot(k, d));
      kids.forEach((m, k) => this.herd.hold(m, { x: slots[k].pos.x, z: slots[k].pos.z, face: { x: slots[k].eat.x, z: slots[k].eat.z } }));
      const peb = this.pebbleSpot();
      this.herd.hold(this.pebble, { x: peb.pos.x, z: peb.pos.z, face: { x: peb.eat.x, z: peb.eat.z } });
      this.heap(n);
      audio.call('baby', this.T, 0.35);
      const res = await g.card.ask(p, { tag: 'Share fairly', count: `Basket ${round + 1} of ${ROUNDS}`, extra: this.meterHTML() });
      g.recordAnswer(p, res);
      g.card.hide();
      // Deal the berries one at a time to each baby, round after round.
      for (let k = 0; k < kids.length; k++) slots[k].eat.y = this.T.y;
      let idx = 0;
      ui.tip(res.correct ? 'Dealing them out…' : `Watch: ${n} shared by ${d}…`, 2500);
      for (let r = 0; r < q && idx < this.items.length; r++) {
        for (let k = 0; k < d && idx < this.items.length; k++) {
          this.toss(this.items[idx++], this.pileSpot(slots[k].eat, r));
          if (k % 2 === 0) audio.pop();
          await g.wait(55);
        }
        ui.tip(`Each baby has ${r + 1}`, 1500);
        await g.wait(r < 3 ? 380 : 220);
      }
      if (rem > 0) {
        await g.wait(250);
        for (let j = 0; j < rem && idx < this.items.length; j++) {
          this.toss(this.items[idx++], this.pileSpot(peb.eat, j), 0.55);
          audio.pop();
          await g.wait(160);
        }
        ui.tip(`${rem} left over for Pebble`, 2200);
      } else ui.tip('No leftovers this time!', 2000);
      await g.wait(700);
      // Munch time.
      for (const m of [...kids, this.pebble]) if (m.hold) m.hold.eat = true;
      for (const it of this.items) it.shrink = 2.2 + Math.random() * 0.8;
      audio.call('baby', this.T, 0.3);
      await g.wait(2600);
      for (const m of kids) {
        const f = this.friend(m.name);
        f.fed++;
        f.level = Math.min(10, f.level + 1);
        m.dino.hop();
        g.floatText(m.dino.position, '❤', 1.4 * m.dino.size + 0.8);
      }
      const pf = this.friend('Pebble');
      if (rem > 0) { pf.fed++; pf.level = Math.min(10, pf.level + 1); this.pebble.dino.hop(); g.floatText(this.pebble.dino.position, '❤', 1.2); }
      audio.call('baby', this.T, 0.32);
      this.items.length = 0;
      this.berries.count = 0;
      const line = res.correct
        ? `${q} berries for each baby${rem ? `, and ${rem} for Pebble` : ''}. Fair and square!`
        : `See? ${n} ÷ ${d} = ${q}${rem ? ` with ${rem} left for Pebble` : ''}. Everyone got the same!`;
      ui.toast(line, 3200);
      saves.save();
      await g.wait(1300);
      for (const m of [...kids, this.pebble]) this.herd.hold(m, null);
      if (round < ROUNDS - 1) await g.wait(600);
    }
    st.progress.feedSessions++;
    const amber = first ? 3 : 1;
    g.addAmber(amber);
    saves.save();
    await g.endActivity();
    this.busy = false;
    return { first, amber };
  }

  /** Puts everything back if the activity was cut short by an error. */
  abort() {
    for (const m of this.herd.members) if (m.hold) this.herd.hold(m, null);
    this.items.length = 0;
    this.berries.count = 0;
    this.busy = false;
  }

  meterHTML() {
    const avg = BABIES.reduce((s, b) => s + (saves.state.friends[b.name]?.level || 0), 0) / BABIES.length;
    return `<div style="font-size:14px;font-weight:600;color:#5b4f3f">Baby friendship ❤</div><div class="meter"><div style="width:${Math.round(clamp(avg / 10) * 100)}%"></div></div>`;
  }
}
