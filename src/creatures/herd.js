// Herd behavior: dinosaurs wander around a home area, graze, keep a comfortable distance from
// each other, steer around water and big trees, and get curious about the ranger (they never
// chase or threaten). The same controller drives the babies in the pen, with a fence radius.
import * as THREE from 'three/webgpu';
import { Dino } from './dino.js';
import { rng, clamp, damp, wrapAngle, TAU } from '../engine/util.js';
import { WATER_LEVEL } from '../world/layout.js';

const _look = new THREE.Vector3();

export class Herd {
  /**
   * @param world  { terrain, colliders, scene }
   * @param opts   { species, home:{x,z,r}, count, baby, fence (hard radius), seed, names }
   */
  constructor(world, opts) {
    this.world = world;
    this.opts = opts;
    this.home = opts.home;
    this.members = [];
    this.calls = [];
    this.onCall = null; // (dino) => void, a chance to play a voice
    const r = (this.r = rng(opts.seed ?? 1));
    for (let i = 0; i < opts.count; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * this.home.r * 0.7;
      const size = opts.sizes ? opts.sizes[i] : 0.85 + r() * 0.3;
      const species = opts.speciesList ? opts.speciesList[i] : opts.species;
      const dino = new Dino(species, { baby: opts.baby, size, variant: opts.variants ? opts.variants[i] : i });
      const m = {
        dino, i, name: opts.names?.[i] ?? null,
        x: this.home.x + Math.cos(a) * d, z: this.home.z + Math.sin(a) * d,
        heading: r() * TAU, speed: 0, target: 0,
        goal: null, state: 'idle', timer: r() * 6,
        radius: dino.def.len * dino.size * 0.45,
        hold: null, // { x, z, face } when told to stand somewhere (feeding)
      };
      dino.root.position.set(m.x, 0, m.z);
      world.scene.add(dino.root);
      this.members.push(m);
    }
    this.callTimer = 5 + r() * 10;
  }

  /** Tells some members to walk to fixed spots (and face a point); null releases them. */
  hold(member, spot) { member.hold = spot; member.timer = 0; }

  update(dt, player, camera) {
    const T = this.world.terrain;
    const r = this.r;
    for (const m of this.members) {
      const dino = m.dino;
      // Distance-based work saving: far herds update their animation less often.
      const camD = camera ? Math.hypot(camera.position.x - m.x, camera.position.z - m.z) : 0;
      m.skip = (m.skip ?? 0) + dt;
      const step = camD > 220 ? 0.1 : camD > 120 ? 0.05 : 0;
      const pd = player ? Math.hypot(player.x - m.x, player.z - m.z) : 1e9;

      // Decide what to do next.
      m.timer -= dt;
      if (m.hold) {
        const dx = m.hold.x - m.x, dz = m.hold.z - m.z;
        const d = Math.hypot(dx, dz);
        if (d > (m.state === 'hold' ? 0.6 : 0.25)) { m.goal = { x: m.hold.x, z: m.hold.z }; m.state = 'walk'; m.target = Math.min(dino.def.walk * 0.9 * Math.sqrt(dino.size) * (this.opts.baby ? 1.8 : 1), d * 1.2); }
        else { m.goal = null; m.state = 'hold'; m.target = 0; if (m.hold.face) m.heading += wrapAngle(Math.atan2(m.hold.face.x - m.x, m.hold.face.z - m.z) - m.heading) * damp(4, dt); }
      } else if (m.timer <= 0) {
        if (m.state === 'walk' || r() < 0.4) {
          m.state = r() < 0.55 ? 'graze' : 'idle';
          m.goal = null; m.target = 0; m.timer = 4 + r() * 8;
        } else {
          // New goal inside home, pulled toward the herd's center to keep it together.
          let cx = 0, cz = 0;
          for (const o of this.members) { cx += o.x; cz += o.z; }
          cx /= this.members.length; cz /= this.members.length;
          for (let k = 0; k < 8; k++) {
            const a = r() * TAU, d = Math.sqrt(r()) * this.home.r;
            const gx = (this.home.x + Math.cos(a) * d) * 0.7 + cx * 0.3, gz = (this.home.z + Math.sin(a) * d) * 0.7 + cz * 0.3;
            if (T.heightAt(gx, gz) > WATER_LEVEL + 0.4) { m.goal = { x: gx, z: gz }; break; }
          }
          m.state = 'walk';
          m.target = dino.def.walk * Math.sqrt(dino.size) * (0.75 + r() * 0.35) * (this.opts.baby ? 1.6 : 1);
          m.timer = 10 + r() * 14;
        }
      }

      // Steering.
      let want = m.heading;
      if (m.goal) {
        const dx = m.goal.x - m.x, dz = m.goal.z - m.z;
        if (!m.hold && Math.hypot(dx, dz) < 2) { m.goal = null; m.timer = 0; m.target = 0; }
        else want = Math.atan2(dx, dz);
      }
      let sx = 0, sz = 0;
      for (const o of this.members) {
        if (o === m || (m.hold && o.hold)) continue;
        const dx = m.x - o.x, dz = m.z - o.z, d = Math.hypot(dx, dz), min = (m.radius + o.radius) * 0.9;
        if (d < min && d > 0.001) { sx += (dx / d) * (min - d); sz += (dz / d) * (min - d); }
      }
      for (const c of this.world.collidersNear(m.x, m.z, m.radius + 3, this.opts.zones !== false)) {
        const dx = m.x - c.x, dz = m.z - c.z, d = Math.hypot(dx, dz), min = c.r + m.radius * 0.6;
        if (d < min && d > 0.001) { sx += (dx / d) * (min - d) * 1.5; sz += (dz / d) * (min - d) * 1.5; }
      }
      // Avoid water ahead.
      const ahead = m.radius + 3;
      const hx = m.x + Math.sin(m.heading) * ahead, hz = m.z + Math.cos(m.heading) * ahead;
      if (T.heightAt(hx, hz) < WATER_LEVEL + 0.25) want = m.heading + 1.2;
      // Fence (pen) or soft home boundary.
      const hx2 = m.x - this.home.x, hz2 = m.z - this.home.z, hd = Math.hypot(hx2, hz2);
      const lim = this.opts.fence ?? this.home.r * 1.35;
      if (hd > lim * 0.85) want = Math.atan2(-hx2, -hz2);
      // Curious about the ranger: slow down and look; step back if very close.
      if (pd < 16 && !m.hold) {
        dino.lookAt(_look.set(player.x, player.y + 1.5, player.z), clamp((16 - pd) / 8));
        if (pd < m.radius + 2.2) { sx += (m.x - player.x) / pd * 1.2; sz += (m.z - player.z) / pd * 1.2; }
        else if (m.state === 'walk') m.target = Math.min(m.target, dino.def.walk * 0.6 * Math.sqrt(dino.size));
      } else if (!m.lookOverride) dino.lookAt(null);

      const turnRate = dino.def.turn * (this.opts.baby ? 2.5 : 1);
      m.heading += clamp(wrapAngle(want - m.heading), -turnRate * dt, turnRate * dt);
      m.speed += (m.target - m.speed) * damp(1.6, dt);
      m.x += Math.sin(m.heading) * m.speed * dt + sx * dt * 1.5;
      m.z += Math.cos(m.heading) * m.speed * dt + sz * dt * 1.5;
      if (this.opts.fence) {
        const fx = m.x - this.home.x, fz = m.z - this.home.z, fd = Math.hypot(fx, fz);
        if (fd > this.opts.fence) { m.x = this.home.x + (fx / fd) * this.opts.fence; m.z = this.home.z + (fz / fd) * this.opts.fence; }
      }
      const eating = m.state === 'graze' || (m.state === 'hold' && m.hold?.eat);
      dino.graze += ((eating ? 1 : 0) - dino.graze) * damp(m.hold ? 3 : 1.5, dt);
      dino.speed = m.speed;
      dino.root.position.x = m.x;
      dino.root.position.z = m.z;
      if (m.skip >= step) {
        dino.ground(T, m.skip, m.heading);
        dino.update(m.skip);
        m.skip = 0;
      }
    }
    // Now and then someone calls out.
    this.callTimer -= dt;
    if (this.callTimer <= 0) {
      this.callTimer = 8 + r() * 16;
      const m = this.members[Math.floor(r() * this.members.length)];
      this.onCall?.(m.dino);
    }
  }

  nearest(x, z) {
    let best = null, bd = 1e9;
    for (const m of this.members) { const d = Math.hypot(m.x - x, m.z - z); if (d < bd) { bd = d; best = m; } }
    return { member: best, dist: bd };
  }
}
