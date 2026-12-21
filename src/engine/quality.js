// Quality presets and the adaptive governor.
// The governor averages frame time over ~2 s windows and steps quality down in this order:
// render scale, ambient occlusion, shadow size, bloom, foliage density, draw distance.
// It steps back up when there is steady headroom.

export const PRESETS = {
  ultra: { scale: 1.0, dprCap: 2.0, ao: true, shadow: 4096, shadowRange: 190, bloom: true, aa: 'smaa', foliage: 1.0, draw: 720, detail: 2 },
  high: { scale: 1.0, dprCap: 2.0, ao: false, shadow: 2048, shadowRange: 150, bloom: true, aa: 'smaa', foliage: 0.85, draw: 560, detail: 2 },
  medium: { scale: 0.85, dprCap: 1.6, ao: false, shadow: 2048, shadowRange: 110, bloom: true, aa: 'fxaa', foliage: 0.62, draw: 420, detail: 1 },
  low: { scale: 0.72, dprCap: 1.3, ao: false, shadow: 1024, shadowRange: 80, bloom: false, aa: 'fxaa', foliage: 0.38, draw: 300, detail: 0 },
};

// The Auto ladder, best first. Each rung changes one knob in the documented order.
const LADDER = [
  { ...PRESETS.ultra },
  { ...PRESETS.ultra, scale: 0.85 },
  { ...PRESETS.ultra, scale: 0.85, ao: false },
  { ...PRESETS.high, scale: 0.85, aa: 'fxaa' },
  { ...PRESETS.high, scale: 0.75, aa: 'fxaa', shadow: 2048, shadowRange: 120 },
  { ...PRESETS.medium, scale: 0.75, shadow: 1024, shadowRange: 100 },
  { ...PRESETS.medium, scale: 0.7, shadow: 1024, shadowRange: 90, bloom: false },
  { ...PRESETS.low, foliage: 0.5, draw: 360 },
  { ...PRESETS.low },
  { ...PRESETS.low, scale: 0.6, foliage: 0.28, draw: 240, shadow: 1024, shadowRange: 60 },
];

/** An unknown mode (a typo in ?q=, an old save) falls back to Auto instead of a broken config. */
const validMode = (m) => (m === 'auto' || (typeof m === 'string' && Object.hasOwn(PRESETS, m)) ? m : 'auto');

export class Quality {
  constructor({ mode = 'auto', isMobile = false, webgpu = true } = {}) {
    this.listeners = new Set();
    this.mode = validMode(mode);
    // First guess for Auto: phones start in the middle of the ladder.
    this.rung = isMobile ? (webgpu ? 4 : 5) : (webgpu ? 2 : 4);
    this.window = []; // frame times (ms) in the current window
    this.windowStart = 0;
    this.history = []; // average fps of recent windows
    this.grace = 3000; // ignore the first seconds (shader compiles)
    this.lastChange = 0;
    this.failCeil = -1; // rung that was too heavy recently
    this.failUntil = 0;
    this.capped = false;
    this.fps = 0;
    this.config = this.computeConfig();
  }

  computeConfig() {
    if (this.mode !== 'auto') return { ...PRESETS[this.mode], name: this.mode };
    return { ...LADDER[this.rung], name: 'auto', rung: this.rung };
  }

  setMode(mode) {
    this.mode = validMode(mode);
    this.history.length = 0;
    this.grace = 3000;
    this.apply();
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  apply() {
    this.config = this.computeConfig();
    this.lastChange = performance.now();
    for (const fn of this.listeners) fn(this.config);
  }

  /** Call once per frame with the real frame time in ms. */
  sample(ms, now = performance.now()) {
    if (this.grace > 0) { this.grace -= ms; this.windowStart = now; this.window.length = 0; return; }
    if (document.visibilityState !== 'visible') return;
    this.window.push(Math.min(ms, 100));
    if (now - this.windowStart < 2000) return;
    const avg = this.window.reduce((a, b) => a + b, 0) / this.window.length;
    this.window.length = 0;
    this.windowStart = now;
    this.fps = 1000 / avg;
    if (this.mode !== 'auto') return;
    this.history.push(this.fps);
    if (this.history.length > 6) this.history.shift();
    const h = this.history, n = h.length;
    const since = now - this.lastChange;
    // Step down: two slow windows in a row.
    if (n >= 2 && h[n - 1] < 42 && h[n - 2] < 42 && since > 3500 && this.rung < LADDER.length - 1) {
      // Detect a frame-rate cap (e.g. low power mode at 30 fps): stepping down did not help.
      if (this.prevFps && Math.abs(this.fps - this.prevFps) / this.prevFps < 0.06 && this.downSteps >= 2) {
        this.capped = true;
        return;
      }
      this.prevFps = this.fps;
      this.downSteps = (this.downSteps || 0) + 1;
      this.failCeil = this.rung;
      this.failUntil = now + 60000;
      this.rung++;
      this.history.length = 0;
      this.apply();
      return;
    }
    // Step up: three fast windows and a cooldown, never into a rung that failed recently.
    if (n >= 3 && h[n - 1] > 57 && h[n - 2] > 57 && h[n - 3] > 57 && since > 12000 && this.rung > 0) {
      const target = this.rung - 1;
      if (target <= this.failCeil && now < this.failUntil) return;
      this.rung = target;
      this.downSteps = 0;
      this.capped = false;
      this.history.length = 0;
      this.apply();
    }
  }
}
