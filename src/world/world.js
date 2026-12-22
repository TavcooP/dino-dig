// The world: sky, terrain, water, plants, props and herds, plus the collision and walkability
// queries the ranger and the dinosaurs use.
import * as THREE from 'three/webgpu';
import { Sky } from './sky.js';
import { Terrain, jungleFactor, distToPaths, valleyQ } from './terrain.js';
import { makeWater } from './water.js';
import { Flora } from './flora.js';
import { Props } from './props.js';
import { Ambient } from './ambient.js';
import { assets } from '../engine/assets.js';
import { SPOTS, HERDS, WATER_LEVEL } from './layout.js';
import { loadSpecies } from '../creatures/dino.js';
import { Herd } from '../creatures/herd.js';

const TEX = 'assets/textures/';

export class World {
  constructor(renderer, scene, quality) {
    this.renderer = renderer;
    this.scene = scene;
    this.quality = quality;
    this.colliders = [];
    this.hash = new Map();
    this.cell = 8;
    this.herds = {};
    this.time = 0;
    this._near = [];
  }

  async load(progress = () => {}) {
    const step = async (label, f) => { progress(label, f); await new Promise((r) => setTimeout(r, 0)); };
    await step('Waking up the island', 0.04);
    const T = {};
    const tex = (name, srgb = true) => assets.texture(TEX + name, { srgb });
    [T.grass, T.dirt, T.rock, T.litter, T.groundN, T.rockN, T.fern, T.palm, T.broadleaf, T.canopy, T.bark, T.barkN, T.waterN] = await Promise.all([
      tex('grass.jpg'), tex('dirt.jpg'), tex('rock.jpg'), tex('litter.jpg'), tex('ground_n.jpg', false), tex('rock_n.jpg', false),
      tex('fern.png'), tex('palm.png'), tex('broadleaf.png'), tex('canopy.png'), tex('bark.jpg'), tex('bark_n.jpg', false), tex('water_n.jpg', false),
    ]);
    this.textures = T;
    await step('Raising the mountains', 0.12);
    this.terrain = new Terrain();
    this.sky = new Sky(this.scene, this.renderer);
    await step('Shaping the valley', 0.3);
    this.scene.add(await this.terrain.buildMeshes(T));
    this.water = makeWater(this.terrain, T.waterN, this.sky.envTarget.texture);
    this.scene.add(this.water);
    await step('Growing the jungle', 0.45);
    const cfg = this.quality.config;
    this.flora = new Flora(this.scene, this.terrain, T, this.sky, { foliage: cfg.foliage, grassMax: cfg.foliage < 0.6 ? 18000 : 30000 });
    await this.flora.build();
    this.ambient = new Ambient(this.scene, this.terrain, this.quality);
    await step('Setting up camp', 0.68);
    this.props = new Props(this.scene, this.terrain, T).build();
    for (const c of [...this.flora.colliders, ...this.props.colliders]) this.addCollider(c);
    // Places dinosaurs keep out of (camp, pen, dig site); the ranger can walk in.
    this.dinoZones = [
      { x: SPOTS.camp.x, z: SPOTS.camp.z, r: 17 }, { x: SPOTS.pen.x, z: SPOTS.pen.z, r: 16 },
      { x: SPOTS.dig.x, z: SPOTS.dig.z, r: 10 }, { x: SPOTS.overlook.x, z: SPOTS.overlook.z + 10, r: 20 },
    ];
    await step('Calling the herds', 0.8);
    await loadSpecies();
    const herd = (key, count, seed, extra = {}) => {
      const h = new Herd(this, { species: key, home: HERDS[key], count, seed, ...extra });
      this.herds[key] = h;
      return h;
    };
    herd('apatosaurus', 4, 3, { sizes: [1.05, 0.95, 0.88, 0.55] });
    herd('triceratops', 5, 7, { sizes: [1.05, 1.0, 0.92, 0.85, 0.5] });
    herd('parasaurolophus', 6, 11, { sizes: [1.0, 0.95, 0.9, 1.05, 0.88, 0.55] });
    await step('Almost there', 0.95);
    return this;
  }

  addCollider(c) {
    this.colliders.push(c);
    const k = this.key(Math.floor(c.x / this.cell), Math.floor(c.z / this.cell));
    if (!this.hash.has(k)) this.hash.set(k, []);
    this.hash.get(k).push(c);
  }

  key(ix, iz) { return ix * 73856093 ^ iz * 19349663; }

  /** Colliders within r of a point (a shared array: copy it if you keep it). */
  collidersNear(x, z, r, forDinos = true) {
    const out = this._near;
    out.length = 0;
    const R = r + 3; // largest collider radius
    for (let iz = Math.floor((z - R) / this.cell); iz <= Math.floor((z + R) / this.cell); iz++) {
      for (let ix = Math.floor((x - R) / this.cell); ix <= Math.floor((x + R) / this.cell); ix++) {
        const list = this.hash.get(this.key(ix, iz));
        if (list) for (const c of list) if (Math.abs(c.x - x) < r + c.r && Math.abs(c.z - z) < r + c.r) out.push(c);
      }
    }
    if (forDinos) for (const zn of this.dinoZones) if (Math.hypot(zn.x - x, zn.z - z) < zn.r + r) out.push(zn);
    return out;
  }

  /** Pushes a circle at pos out of colliders and dinosaurs (modifies pos). */
  resolve(pos, radius) {
    for (const c of this.collidersNear(pos.x, pos.z, radius, false)) {
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), min = c.r + radius;
      if (d < min && d > 1e-4) { pos.x = c.x + (dx / d) * min; pos.z = c.z + (dz / d) * min; }
    }
    // Dinosaurs: a capsule along the body (so the ranger can walk near a long neck or tail).
    for (const h of Object.values(this.herds)) {
      for (const m of h.members) {
        if (Math.abs(pos.x - m.x) > m.radius + radius + 2 || Math.abs(pos.z - m.z) > m.radius + radius + 2) continue;
        const def = m.dino.def, size = m.dino.size;
        const half = def.len * size * 0.3, body = def.len * size * (def.bodyR ?? 0.1);
        const hx = Math.sin(m.heading), hz = Math.cos(m.heading);
        const t = Math.max(-half, Math.min(half, (pos.x - m.x) * hx + (pos.z - m.z) * hz));
        const cx = m.x + hx * t, cz = m.z + hz * t;
        const dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz), min = body + radius;
        if (d < min && d > 1e-4) { pos.x = cx + (dx / d) * min; pos.z = cz + (dz / d) * min; }
      }
    }
  }

  /** Can the ranger stand here? (stay near jungle trails, out of deep water, on the island) */
  walkable(x, z) {
    const h = this.terrain.heightAt(x, z);
    if (h < WATER_LEVEL - 0.45) return false;
    if (valleyQ(x, z) > 1.04) return false;
    if (jungleFactor(x, z) > 0.5 && distToPaths(x, z) > 20) return false;
    return true;
  }

  heightAt(x, z) { return this.terrain.heightAt(x, z); }

  /** 0..1: how deep in the jungle the point is (for exposure and ambience). */
  jungle(x, z) { return jungleFactor(x, z); }

  update(dt, camera, player) {
    this.time += dt;
    const focus = player ? player.position : camera.position;
    this.sky.update(focus, camera.position);
    this.flora.update(camera, focus);
    this.props.update(this.time);
    this.ambient.update(dt, focus, jungleFactor(focus.x, focus.z));
    const p = player ? player.position : null;
    for (const h of Object.values(this.herds)) h.update(dt, p, camera);
  }
}
