// Input: touch (floating joystick on the left, drag on the right to look), mouse, keyboard and
// gamepad, merged into one simple state the game reads each frame.
import { clamp } from '../engine/util.js';

export class Input {
  constructor(surface, ui) {
    this.surface = surface; // element that receives drags (the game canvas wrapper)
    this.ui = ui; // { stick, knob } joystick elements
    this.move = { x: 0, y: 0 };
    this.look = { dx: 0, dy: 0, zoom: 0 };
    this.jump = false;
    this.action = false;
    this.menu = false;
    this.enabled = true;
    this.keys = new Set();
    this.pointers = new Map();
    this.stickId = null;
    this.stick = { x: 0, y: 0 };
    this.usedTouch = false;
    this.lastDevice = 'touch';
    this.onAnyInput = null;
    this.bind();
  }

  bind() {
    const el = this.surface;
    el.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.moveP(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e));
    el.addEventListener('wheel', (e) => { this.look.zoom += e.deltaY; e.preventDefault(); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      this.keys.add(e.code);
      this.lastDevice = 'keyboard';
      if (e.code === 'Space') { this.jump = true; e.preventDefault(); }
      if (e.code === 'KeyE' || e.code === 'Enter') this.action = true;
      if (e.code === 'Escape') this.menu = true;
      this.onAnyInput?.();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.pointers.clear(); this.releaseStick(); });
  }

  down(e) {
    if (!this.enabled) return;
    this.onAnyInput?.();
    const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    this.lastDevice = touch ? 'touch' : 'mouse';
    if (touch) this.usedTouch = true;
    try { this.surface.setPointerCapture?.(e.pointerId); } catch { /* the pointer may already be gone */ }
    const leftHalf = e.clientX < window.innerWidth * 0.45;
    if (touch && leftHalf && this.stickId === null) {
      this.stickId = e.pointerId;
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      this.showStick(e.clientX, e.clientY);
    } else {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    }
  }

  moveP(e) {
    if (e.pointerId === this.stickId) {
      const dx = e.clientX - this.stickOrigin.x, dy = e.clientY - this.stickOrigin.y;
      const R = 58;
      const d = Math.hypot(dx, dy);
      const k = d > R ? R / d : 1;
      this.stick.x = (dx * k) / R;
      this.stick.y = -(dy * k) / R;
      this.ui.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      // Drag the base along if the finger goes far, so the stick never runs out.
      if (d > R * 1.6) {
        this.stickOrigin.x = e.clientX - (dx / d) * R * 1.6;
        this.stickOrigin.y = e.clientY - (dy / d) * R * 1.6;
        this.ui.stick.style.left = this.stickOrigin.x + 'px';
        this.ui.stick.style.top = this.stickOrigin.y + 'px';
      }
      return;
    }
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.look.dx += e.clientX - p.x;
    this.look.dy += e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
  }

  up(e) {
    if (e.pointerId === this.stickId) { this.releaseStick(); return; }
    this.pointers.delete(e.pointerId);
  }

  showStick(x, y) {
    const s = this.ui.stick;
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    s.classList.add('on');
    this.ui.knob.style.transform = 'translate(0px, 0px)';
  }

  releaseStick() {
    this.stickId = null;
    this.stick.x = this.stick.y = 0;
    this.ui.stick?.classList.remove('on');
  }

  /** Called once per frame before the game reads the state. */
  poll() {
    let x = 0, y = 0;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (x || y) {
      const l = Math.hypot(x, y);
      const slow = k.has('ShiftLeft') || k.has('ShiftRight') ? 0.45 : 1;
      x = (x / l) * slow; y = (y / l) * slow;
    }
    if (this.stickId !== null) { x = this.stick.x; y = this.stick.y; }
    // Gamepad.
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
      const ax = dz(gp.axes[0] || 0), ay = dz(gp.axes[1] || 0);
      if (ax || ay) { x = ax; y = -ay; this.lastDevice = 'gamepad'; }
      const lx = dz(gp.axes[2] || 0), ly = dz(gp.axes[3] || 0);
      this.look.dx += lx * 14;
      this.look.dy += ly * 10;
      const b = (i) => gp.buttons[i]?.pressed;
      const prev = this._pad || {};
      if (b(0) && !prev[0]) this.jump = true;
      if ((b(2) || b(1)) && !(prev[2] || prev[1])) this.action = true;
      if (b(9) && !prev[9]) this.menu = true;
      this._pad = { 0: b(0), 1: b(1), 2: b(2), 9: b(9) };
      break;
    }
    if (!this.enabled) { x = 0; y = 0; }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    this.move.x = clamp(x, -1, 1);
    this.move.y = clamp(y, -1, 1);
  }

  /** Clears one-frame values after the game has used them. */
  endFrame() {
    this.look.dx = 0; this.look.dy = 0; this.look.zoom = 0;
    this.jump = false; this.action = false; this.menu = false;
  }
}
