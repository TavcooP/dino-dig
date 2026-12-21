// Third-person camera: orbits the ranger from drag or stick input, drifts back behind them while
// walking, never dips under the ground, and can be taken over for cinematic shots.
import * as THREE from 'three/webgpu';
import { clamp, damp, wrapAngle, lerp, smooth } from '../engine/util.js';

export class FollowCamera {
  constructor(camera, world, { portrait = false } = {}) {
    this.camera = camera;
    this.world = world;
    this.yaw = Math.PI;
    this.pitch = 0.22;
    this.dist = portrait ? 5.6 : 4.8;
    this.baseDist = this.dist;
    this.target = new THREE.Vector3();
    this.idle = 10;
    this.sensitivity = 1;
    this.invertY = false;
    this.shot = null; // cinematic override
    this.shake = 0;
    this._pos = new THREE.Vector3();
    this._look = new THREE.Vector3();
  }

  /** The direction the camera faces on the ground (for camera-relative movement). */
  get heading() { return this.yaw; }

  setPortrait(portrait) { this.baseDist = portrait ? 5.6 : 4.8; }

  /**
   * Plays a shot: { duration, from:{pos,look}, to:{pos,look}, ease } or a function (t) => {pos, look}.
   * Resolves when done; the camera then blends back to following.
   */
  play(shot) {
    return new Promise((resolve) => {
      this.shot = { ...shot, t: 0, resolve };
    });
  }

  snapBehind(player) {
    this.yaw = player.heading;
    this.target.set(player.position.x, player.position.y + 1.45, player.position.z);
  }

  update(dt, player, look) {
    const cam = this.camera;
    if (this.shot) {
      const s = this.shot;
      s.t += dt;
      const k = clamp(s.t / s.duration);
      const e = s.ease === 'linear' ? k : smooth(k);
      let pos, lk;
      if (typeof s.path === 'function') ({ pos, look: lk } = s.path(e, s.t));
      else { pos = this._pos.lerpVectors(s.from.pos, s.to.pos, e); lk = this._look.lerpVectors(s.from.look, s.to.look, e); }
      cam.position.copy(pos);
      cam.lookAt(lk);
      if (k >= 1) {
        // Hand back to the follow camera from where the shot ended.
        const d = cam.position.clone().sub(this.target);
        this.yaw = Math.atan2(-d.x, -d.z);
        this.shot = null;
        s.resolve();
      }
      return;
    }
    // Orbit input.
    if (look.dx || look.dy) {
      this.yaw -= look.dx * 0.0055 * this.sensitivity;
      this.pitch = clamp(this.pitch + look.dy * 0.0045 * this.sensitivity * (this.invertY ? -1 : 1), -0.35, 1.15);
      this.idle = 0;
    } else this.idle += dt;
    if (look.zoom) this.baseDist = clamp(this.baseDist * (1 + look.zoom * 0.0012), 3.2, 9);
    // Lazy follow: when the ranger walks and the player is not steering the camera, swing behind.
    if (this.idle > 1.6 && player.speed > 0.8) {
      const k = damp(0.9 * clamp(player.speed / 5), dt);
      this.yaw += wrapAngle(player.heading - this.yaw) * k;
      this.pitch += (0.2 - this.pitch) * k * 0.5;
    }
    const p = player.position;
    const tgt = this._look.set(p.x, p.y + 1.45, p.z);
    this.target.lerp(tgt, damp(10, dt));
    // Look a little further out when running.
    this.dist = lerp(this.dist, this.baseDist * (1 + clamp(player.speed / 5.6) * 0.18), damp(2, dt));
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    let x = this.target.x - Math.sin(this.yaw) * cp * this.dist;
    let z = this.target.z - Math.cos(this.yaw) * cp * this.dist;
    let y = this.target.y + sp * this.dist;
    // Keep above the ground (check a few points between the target and the camera).
    let minY = -1e9;
    for (let i = 1; i <= 4; i++) {
      const t = i / 4;
      const gx = lerp(this.target.x, x, t), gz = lerp(this.target.z, z, t);
      minY = Math.max(minY, this.world.heightAt(gx, gz) + 0.45 - (1 - t) * 0.3);
    }
    if (y < minY) y = minY;
    cam.position.set(x, y, z);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.5);
      cam.position.x += (Math.random() - 0.5) * this.shake * 0.12;
      cam.position.y += (Math.random() - 0.5) * this.shake * 0.12;
    }
    cam.lookAt(this.target);
  }
}
