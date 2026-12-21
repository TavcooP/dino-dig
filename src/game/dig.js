// The dig site: six squares of dirt over a buried fossil. Every challenge clears one square, right
// or wrong (mistakes never cost progress). When all six are gone the fossil is revealed and goes
// into the Field Guide.
import * as THREE from 'three/webgpu';
import { positionWorld, mx_noise_float, vec3, mix } from 'three/tsl';
import { FOSSILS, buildFossil, fossilGlow } from './fossils.js';
import { saves } from '../engine/save.js';
import { audio } from '../audio/audio.js';
import { clamp, smooth, TAU } from '../engine/util.js';

const FIRST_DIG = ['mult_facts', 'place_value', 'compare_big', 'rounding', 'add_big', 'mult_10s', 'equiv_frac', 'area_perimeter', 'patterns'];

export class Dig {
  constructor(game) {
    this.game = game;
    this.world = game.world;
    this.A = this.world.props.anchors;
    this.group = new THREE.Group();
    this.group.name = 'dig';
    this.world.scene.add(this.group);
    const n = mx_noise_float(positionWorld.mul(2.3)).mul(0.5).add(0.5);
    const fine = mx_noise_float(positionWorld.mul(11)).mul(0.5).add(0.5);
    this.dirt = new THREE.MeshStandardNodeMaterial({ roughness: 0.97, metalness: 0 });
    this.dirt.colorNode = mix(vec3(0.13, 0.085, 0.05), vec3(0.27, 0.18, 0.1), n).mul(fine.mul(0.3).add(0.8));
    this.tileGeo = this.makeTileGeo();
    this.clodGeo = new THREE.SphereGeometry(0.07, 6, 5);
    this.tiles = [];
    this.anims = [];
    this.fossil = null;
    this.spent = false;
    this.busy = false;
    this.prepare();
  }

  makeTileGeo() {
    const g = new THREE.BoxGeometry(1.46, 0.6, 1.46, 5, 1, 5);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0) {
        const x = p.getX(i), z = p.getZ(i);
        const edge = Math.min(0.73 - Math.abs(x), 0.73 - Math.abs(z));
        p.setY(i, 0.3 + Math.min(edge, 0.25) * 0.35 + Math.sin(x * 9.1 + z * 4.3) * 0.02);
      }
    }
    g.computeVertexNormals();
    return g;
  }

  nextFossilId() {
    const found = saves.state.progress.fossils;
    const left = FOSSILS.filter((f) => !found.includes(f.id));
    return (left[0] || FOSSILS[saves.state.progress.digs % FOSSILS.length]).id;
  }

  /** Fresh dirt over the next fossil. With animate (the player is watching), the old fossil sinks
   *  and the dirt rises back instead of popping in. */
  prepare(animate = false) {
    for (const t of this.tiles) this.group.remove(t);
    this.tiles = [];
    if (this.fossil) {
      if (animate) this.anims.push({ kind: 'sink', m: this.fossil, t: 0, y0: this.fossil.position.y, dispose: true });
      else this.dispose(this.fossil);
    }
    const c = this.A.dig;
    this.fossilId = this.nextFossilId();
    this.fossil = buildFossil(this.fossilId);
    this.fossil.position.add(new THREE.Vector3(c.x, c.y, c.z));
    this.fossil.visible = !animate;
    this.group.add(this.fossil);
    this.A.digTiles.forEach((p, i) => {
      const m = new THREE.Mesh(this.tileGeo, this.dirt);
      m.position.set(p.x, p.y + 0.1, p.z);
      m.rotation.y = (i % 2 ? 1 : -1) * 0.03;
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
      this.tiles.push(m);
      if (animate) {
        this.anims.push({ kind: 'raise', m, t: 0, y0: m.position.y, show: i === 0 ? this.fossil : null });
        m.position.y -= 0.72;
      }
    });
    fossilGlow.value = 0;
    this.spent = false;
  }

  dispose(o) {
    this.group.remove(o);
    o.traverse((x) => x.geometry?.dispose()); // materials are shared
  }

  clearTile(i) {
    const m = this.tiles[i];
    if (!m || m.userData.cleared) return;
    m.userData.cleared = true;
    audio.dig();
    this.anims.push({ kind: 'sink', m, t: 0, y0: m.position.y });
    for (let k = 0; k < 9; k++) {
      const clod = new THREE.Mesh(this.clodGeo, this.dirt);
      clod.position.copy(m.position).add(new THREE.Vector3((Math.random() - 0.5) * 1.1, 0.35, (Math.random() - 0.5) * 1.1));
      const a = Math.random() * TAU;
      this.group.add(clod);
      this.anims.push({ kind: 'clod', m: clod, t: 0, v: new THREE.Vector3(Math.cos(a) * 1.6, 2.4 + Math.random() * 1.6, Math.sin(a) * 1.6) });
    }
  }

  update(dt, player) {
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      if (a.kind === 'sink') {
        const k = smooth(clamp(a.t / 0.9));
        a.m.position.y = a.y0 - k * 0.72;
        a.m.scale.set(1 - k * 0.15, 1, 1 - k * 0.15);
        if (k >= 1) { a.m.visible = false; if (a.dispose) this.dispose(a.m); this.anims.splice(i, 1); }
      } else if (a.kind === 'raise') {
        const k = smooth(clamp(a.t / 0.9));
        a.m.position.y = a.y0 - (1 - k) * 0.72;
        if (k >= 1) { if (a.show) a.show.visible = true; this.anims.splice(i, 1); }
      } else if (a.kind === 'clod') {
        a.v.y -= 9.8 * dt;
        a.m.position.addScaledVector(a.v, dt);
        a.m.scale.setScalar(Math.max(0.01, 1 - a.t / 1.1));
        if (a.t > 1.1) { this.group.remove(a.m); this.anims.splice(i, 1); }
      } else if (a.kind === 'rise') {
        const k = smooth(clamp(a.t / 2));
        a.m.position.y = a.y0 + k * 0.16;
        fossilGlow.value = Math.sin(clamp(a.t / 4) * Math.PI) * 0.8 + k * 0.12;
        if (a.t > 4) this.anims.splice(i, 1);
      }
    }
    // Once the ranger has wandered off, a new fossil is waiting under fresh dirt.
    if (this.spent && !this.busy && player && Math.hypot(player.x - this.A.dig.x, player.z - this.A.dig.z) > 40) this.prepare();
  }

  tilesHTML(cur) {
    return `<div class="tiles" aria-label="Dig squares">${this.tiles.map((t, i) => `<div class="tile ${t.userData.cleared ? 'done' : ''}">${t.userData.cleared ? '✓' : i === cur ? '⛏' : ''}</div>`).join('')}</div>`;
  }

  async run() {
    if (this.busy) return;
    if (this.spent) this.prepare(true);
    this.busy = true;
    const g = this.game, st = saves.state;
    const c = this.A.dig, spot = this.A.digSpot;
    const heading = Math.atan2(c.x - spot.x, c.z - spot.z);
    const camPos = new THREE.Vector3(c.x + 6.4, c.y + 4.4, c.z + 2.2);
    const look = new THREE.Vector3(c.x - 0.3, c.y + 0.1, c.z);
    await g.beginActivity({ spot, heading, cam: { pos: camPos, look } });
    const firstDig = st.progress.digs === 0;
    if (firstDig) await g.say(['Something big is buried under this dirt!', 'Each challenge you try clears one square. Let’s dig!']);
    for (let i = 0; i < this.tiles.length; i++) {
      if (this.tiles[i].userData.cleared) continue; // picking up a dig that was cut short
      const p = firstDig ? g.engine.next({ ids: FIRST_DIG }) : g.engine.next({});
      const res = await g.card.ask(p, { count: `Square ${i + 1} of ${this.tiles.length}`, extra: this.tilesHTML(i) });
      g.recordAnswer(p, res);
      this.clearTile(i);
      await g.wait(350);
    }
    g.card.hide();
    await g.wait(500);
    // The reveal.
    const f = FOSSILS.find((x) => x.id === this.fossilId);
    const isNew = !st.progress.fossils.includes(f.id);
    this.anims.push({ kind: 'rise', m: this.fossil, t: 0, y0: this.fossil.position.y });
    audio.reward();
    const a0 = Math.atan2(camPos.z - c.z, camPos.x - c.x);
    const center = new THREE.Vector3(c.x, c.y + 0.2, c.z);
    const pos = new THREE.Vector3();
    g.startBlend(0.5); // ease from the held view into the orbit
    await g.cam.play({
      duration: 5,
      path: (e) => {
        const a = a0 + e * 1.1, R = 6 - e * 1.6;
        pos.set(c.x + Math.cos(a) * R, c.y + 4.2 - e * 1.4, c.z + Math.sin(a) * R);
        return { pos, look: center };
      },
    });
    g.camHoldAt(g.camera.position.clone(), center.clone());
    if (isNew) st.progress.fossils.push(f.id);
    st.progress.digs++;
    const amber = isNew ? 5 : 2;
    g.addAmber(amber);
    g.ui.toast(isNew ? `📖 New in your Field Guide: ${f.name}` : `Another ${f.name}!`, 3400);
    saves.save();
    await g.say([isNew ? `A ${f.name}! What a find, Ranger!` : `Another ${f.name}. Great digging!`, f.fact]);
    this.spent = true;
    await g.endActivity();
    this.busy = false;
    return { isNew, fossil: f, amber };
  }
}
