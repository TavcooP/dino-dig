// All sound is synthesized live with Web Audio: an original adventure theme (brass motif over
// warm pads and timpani), island ambience (wind, insects, birds, water), dinosaur calls placed in
// 3D, footsteps and interface sounds. No audio files to download or license.

const MOTIF = [[0, 2], [7, 1], [9, 1], [7, 1.5], [4, 0.5], [2, 1], [4, 1], [0, 3]]; // scale steps from D, beats
const PROG = [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 18]]; // Dmaj7, Bm7, Gmaj7, A(add9) in semitones from D

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const D3 = 50;

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.musicVol = 0.7;
    this.sfxVol = 0.9;
    this.mode = 'title';
    this.region = { jungle: 1, water: 0 };
    this.regionApplied = false;
    this.lastStep = 0;
  }

  /** Must run inside a tap/click (browsers only start audio from a user gesture). */
  unlock() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    // The listener's up vector never changes: set it once here, not every frame.
    const L = ctx.listener;
    if (L.upX) { L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);
    this.musicBus = this.bus(this.musicVol * 0.55);
    this.sfxBus = this.bus(this.sfxVol);
    this.ambBus = this.bus(this.sfxVol * 0.7);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.8);
    const rv = ctx.createGain();
    rv.gain.value = 0.55;
    this.reverb.connect(rv).connect(this.master);
    this.noise = this.noiseBuffer();
    this.startAmbience();
    this.startMusic();
    this.ready = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) ctx.suspend?.(); else ctx.resume?.();
    });
  }

  bus(v) { const g = this.ctx.createGain(); g.gain.value = v; g.connect(this.master); return g; }

  setVolumes(music, sfx) {
    this.musicVol = music; this.sfxVol = sfx;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(music * 0.55, t, 0.1);
    this.sfxBus.gain.setTargetAtTime(sfx, t, 0.1);
    this.ambBus.gain.setTargetAtTime(sfx * 0.7, t, 0.1);
  }

  impulse(sec) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
    }
    return buf;
  }

  noiseBuffer() {
    const ctx = this.ctx, len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  noiseSrc(loop = true) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = loop;
    s.loopStart = Math.random();
    return s;
  }

  env(g, t, a, peak, hold, rel) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.setValueAtTime(Math.max(0.0002, peak), t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
  }

  // ---------------------------------------------------------------------------- music
  startMusic() {
    this.beat = 0;
    this.bar = 0;
    this.nextTime = this.ctx.currentTime + 0.3;
    this.tempo = 76;
    this.motifAt = 2;
    this.timer = setInterval(() => this.schedule(), 90);
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === 'reveal' && this.ctx) this.reveal();
  }

  schedule() {
    const ctx = this.ctx;
    if (ctx.state !== 'running') return;
    const spb = 60 / this.tempo;
    while (this.nextTime < ctx.currentTime + 0.3) {
      const t = this.nextTime, beat = this.beat % 4;
      const chord = PROG[this.bar % 4];
      const quiet = this.mode === 'title' ? 0.8 : this.mode === 'activity' ? 0.55 : 0.7;
      if (beat === 0) {
        for (const s of chord) this.pad(mtof(D3 + 12 + s), t, spb * 4, 0.035 * quiet);
        this.pad(mtof(D3 - 12 + chord[0]), t, spb * 4, 0.05 * quiet);
      }
      if (this.mode === 'activity') {
        // Light, curious plucks while solving problems.
        for (let k = 0; k < 2; k++) {
          const s = chord[(beat * 2 + k) % chord.length];
          this.pluck(mtof(D3 + 24 + s), t + k * spb * 0.5, 0.05);
        }
      } else if (beat % 2 === 0) {
        this.pluck(mtof(D3 + 24 + chord[(beat / 2 + this.bar) % chord.length]), t, 0.035 * quiet);
      }
      if (this.mode !== 'activity' && beat === 0 && this.bar % 8 === this.motifAt) this.motif(t, spb, 0.06 * quiet, 12);
      this.beat++;
      if (this.beat % 4 === 0) this.bar++;
      this.nextTime += spb;
    }
  }

  motif(t, spb, vol, octave = 12) {
    let at = t;
    for (const [step, beats] of MOTIF) {
      this.brass(mtof(D3 + octave + step + 12), at, beats * spb * 0.95, vol);
      at += beats * spb;
    }
  }

  /** The big moment: timpani roll, full brass motif and a swelling chord. */
  reveal() {
    const t = this.ctx.currentTime + 0.05, spb = 60 / 70;
    for (let i = 0; i < 14; i++) this.timpani(t + i * 0.09, 0.05 + (i / 14) * 0.25, 55);
    this.timpani(t + 1.35, 0.45, 55);
    for (const s of [0, 7, 12, 16, 19]) this.pad(mtof(D3 + s), t + 0.2, 9, 0.06);
    this.motif(t + 1.4, spb, 0.16, 0);
    this.motif(t + 1.4, spb, 0.07, 12);
    this.timpani(t + 1.4 + spb * 12, 0.5, 49);
    this.bar = 1; // keep the background music in step afterwards
  }

  pad(f, t, dur, vol) {
    const ctx = this.ctx, g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.3;
    for (const det of [-7, 0, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + dur + 2.6);
    }
    lp.connect(g);
    g.connect(this.musicBus); g.connect(this.reverb);
    this.env(g, t, Math.min(1.6, dur * 0.4), vol, dur * 0.5, 2.4);
  }

  pluck(f, t, vol) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), o2 = ctx.createOscillator(), g2 = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    o2.type = 'sine'; o2.frequency.value = f * 3.5; g2.gain.value = f * 0.6;
    o2.connect(g2).connect(o.frequency);
    o.connect(g); g.connect(this.musicBus); g.connect(this.reverb);
    this.env(g, t, 0.005, vol, 0.02, 0.9);
    o.start(t); o2.start(t); o.stop(t + 1.1); o2.stop(t + 1.1);
  }

  brass(f, t, dur, vol) {
    const ctx = this.ctx, g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(350, t);
    lp.frequency.linearRampToValueAtTime(1900 + vol * 4000, t + 0.12);
    lp.frequency.linearRampToValueAtTime(1300, t + dur);
    const vib = ctx.createOscillator(), vg = ctx.createGain();
    vib.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(9, t + Math.min(0.5, dur));
    vib.connect(vg);
    for (const det of [-5, 4]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      vg.connect(o.detune);
      o.connect(lp); o.start(t); o.stop(t + dur + 0.5);
    }
    vib.start(t); vib.stop(t + dur + 0.5);
    lp.connect(g); g.connect(this.musicBus); g.connect(this.reverb);
    this.env(g, t, 0.06, vol, Math.max(0.05, dur - 0.1), 0.35);
  }

  timpani(t, vol, midi) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(mtof(midi) * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(mtof(midi), t + 0.08);
    o.connect(g); g.connect(this.musicBus); g.connect(this.reverb);
    this.env(g, t, 0.005, vol, 0.05, 1.4);
    o.start(t); o.stop(t + 1.6);
    const n = this.noiseSrc(false), ng = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 400;
    n.connect(lp).connect(ng).connect(this.musicBus);
    this.env(ng, t, 0.003, vol * 0.5, 0.01, 0.25);
    n.start(t); n.stop(t + 0.4);
  }

  // ---------------------------------------------------------------------------- ambience
  startAmbience() {
    const ctx = this.ctx;
    // Wind across the valley.
    const wind = this.noiseSrc(), wf = ctx.createBiquadFilter(), wg = ctx.createGain();
    wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.6;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = 0.05;
    lfo.connect(lg).connect(wg.gain);
    wind.connect(wf).connect(wg).connect(this.ambBus);
    wg.gain.value = 0.07;
    wind.start(); lfo.start();
    this.windGain = wg;
    // Insects in the jungle: a buzzing band with a fast flutter.
    const ins = this.noiseSrc(), inf = ctx.createBiquadFilter(), ing = ctx.createGain(), am = ctx.createGain();
    inf.type = 'bandpass'; inf.frequency.value = 4800; inf.Q.value = 7;
    const fl = ctx.createOscillator(), fg = ctx.createGain();
    fl.frequency.value = 31; fg.gain.value = 0.5;
    am.gain.value = 0.5;
    fl.connect(fg).connect(am.gain);
    ins.connect(inf).connect(am).connect(ing).connect(this.ambBus);
    ing.gain.value = 0.0;
    ins.start(); fl.start();
    this.insectGain = ing;
    // Water lapping near the lake.
    const wa = this.noiseSrc(), waf = ctx.createBiquadFilter(), wag = ctx.createGain();
    waf.type = 'lowpass'; waf.frequency.value = 520;
    const wl = ctx.createOscillator(), wlg = ctx.createGain();
    wl.frequency.value = 0.3; wlg.gain.value = 0.05;
    wl.connect(wlg).connect(wag.gain);
    wa.connect(waf).connect(wag).connect(this.ambBus);
    wag.gain.value = 0;
    wa.start(); wl.start();
    this.waterGain = wag;
    this.birdTimer = setInterval(() => this.bird(), 1700);
  }

  /** jungle and water are 0..1 mixes from where the ranger stands. */
  setRegion(jungle, water) {
    if (!this.ctx) return;
    // Skip tiny changes: each call schedules automation events, and iOS handles many poorly.
    const r = this.region;
    if (this.regionApplied && Math.abs(jungle - r.jungle) < 0.02 && Math.abs(water - r.water) < 0.02) return;
    r.jungle = jungle; r.water = water;
    this.regionApplied = true;
    const t = this.ctx.currentTime;
    this.insectGain.gain.setTargetAtTime(0.05 + jungle * 0.12, t, 0.8);
    this.windGain.gain.setTargetAtTime(0.03 + (1 - jungle) * 0.09, t, 0.8);
    this.waterGain.gain.setTargetAtTime(water * 0.2, t, 0.8);
  }

  bird() {
    if (!this.ctx || this.ctx.state !== 'running' || Math.random() > 0.35 + this.region.jungle * 0.4) return;
    const ctx = this.ctx, t = ctx.currentTime + Math.random() * 0.5;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 2 - 1;
    pan.connect(this.ambBus);
    const kind = Math.floor(Math.random() * 3);
    const base = 1800 + Math.random() * 1800;
    const notes = kind === 0 ? 3 + Math.floor(Math.random() * 4) : kind === 1 ? 2 : 1;
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const at = t + i * (kind === 0 ? 0.11 : 0.28);
      o.type = 'sine';
      o.frequency.setValueAtTime(base * (kind === 1 ? 1.2 : 1), at);
      o.frequency.exponentialRampToValueAtTime(base * (kind === 2 ? 0.55 : 1.35), at + (kind === 2 ? 0.5 : 0.08));
      o.connect(g).connect(pan);
      this.env(g, at, 0.01, 0.035, kind === 2 ? 0.3 : 0.03, 0.06);
      o.start(at); o.stop(at + 0.7);
    }
  }

  // ---------------------------------------------------------------------------- 3D sounds
  setListener(cam) {
    if (!this.ctx) return;
    const L = this.ctx.listener, p = cam.position, t = this.ctx.currentTime;
    const f = this._f || (this._f = { x: 0, y: 0, z: -1 });
    const m = cam.matrixWorld.elements;
    f.x = -m[8]; f.y = -m[9]; f.z = -m[10];
    if (L.positionX) {
      // Smooth over 0.1 s, so updates a few times a second still sound continuous (up is set in unlock).
      L.positionX.setTargetAtTime(p.x, t, 0.1); L.positionY.setTargetAtTime(p.y, t, 0.1); L.positionZ.setTargetAtTime(p.z, t, 0.1);
      L.forwardX.setTargetAtTime(f.x, t, 0.1); L.forwardY.setTargetAtTime(f.y, t, 0.1); L.forwardZ.setTargetAtTime(f.z, t, 0.1);
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }
  }

  panner(pos) {
    const p = this.ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = 12; p.rolloffFactor = 0.9; p.maxDistance = 800;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    p.connect(this.sfxBus);
    const send = this.ctx.createGain();
    send.gain.value = 0.25;
    p.connect(send).connect(this.reverb);
    return p;
  }

  /** Dinosaur voices: 'deep' (sauropod moan), 'horn' (crested hoot), 'low' (bellow), 'baby' (chirps). */
  call(kind, pos, size = 1) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t = ctx.currentTime + 0.02, out = this.panner(pos);
    const pitch = 1 / Math.sqrt(Math.max(0.3, size));
    if (kind === 'baby') {
      for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
        const o = ctx.createOscillator(), g = ctx.createGain(), at = t + i * 0.16;
        o.type = 'triangle';
        o.frequency.setValueAtTime(520 * pitch * 0.6, at);
        o.frequency.exponentialRampToValueAtTime(820 * pitch * 0.6, at + 0.09);
        o.frequency.exponentialRampToValueAtTime(600 * pitch * 0.6, at + 0.14);
        o.connect(g).connect(out);
        this.env(g, at, 0.01, 0.5, 0.06, 0.06);
        o.start(at); o.stop(at + 0.25);
      }
      return;
    }
    const spec = {
      deep: { f0: 52, f1: 41, dur: 3.2, form: [200, 270], q: 4, vol: 0.9, wob: 3 },
      horn: { f0: 98, f1: 122, dur: 1.9, form: [420, 880], q: 7, vol: 0.55, wob: 5.5 },
      low: { f0: 74, f1: 58, dur: 1.0, form: [260, 360], q: 3, vol: 0.7, wob: 14 },
    }[kind] || { f0: 80, f1: 70, dur: 1, form: [300, 400], q: 4, vol: 0.6, wob: 6 };
    const f0 = spec.f0 * pitch, f1 = spec.f1 * pitch;
    const g = ctx.createGain(), bp = ctx.createBiquadFilter(), bp2 = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = spec.q;
    bp.frequency.setValueAtTime(spec.form[0], t);
    bp.frequency.linearRampToValueAtTime(spec.form[1], t + spec.dur * 0.4);
    bp.frequency.linearRampToValueAtTime(spec.form[0] * 0.9, t + spec.dur);
    bp2.type = 'bandpass'; bp2.Q.value = spec.q * 0.7; bp2.frequency.value = spec.form[1] * 2.1;
    lp.type = 'lowpass'; lp.frequency.value = 1400;
    const wob = ctx.createOscillator(), wg = ctx.createGain();
    wob.frequency.value = spec.wob; wg.gain.value = kind === 'low' ? 0.35 : 0.08;
    const am = ctx.createGain();
    am.gain.value = 1;
    wob.connect(wg).connect(am.gain);
    for (const [type, mul, det] of [['sawtooth', 1, 0], ['sawtooth', 1, 9], ['square', 0.5, -4]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0 * mul, t);
      o.frequency.linearRampToValueAtTime(f1 * mul * (kind === 'horn' ? 1 : 1.05), t + spec.dur * 0.35);
      o.frequency.linearRampToValueAtTime(f1 * mul * 0.92, t + spec.dur);
      o.detune.value = det;
      o.connect(bp); o.connect(bp2);
      o.start(t); o.stop(t + spec.dur + 0.4);
    }
    const sub = ctx.createOscillator(), sg = ctx.createGain();
    sub.type = 'sine'; sub.frequency.setValueAtTime(f0 * 0.5, t); sub.frequency.linearRampToValueAtTime(f1 * 0.5, t + spec.dur);
    sg.gain.value = kind === 'deep' ? 0.9 : 0.3;
    sub.connect(sg).connect(am);
    bp.connect(am); bp2.connect(am);
    am.connect(lp).connect(g).connect(out);
    this.env(g, t, kind === 'deep' ? 0.5 : 0.12, spec.vol, spec.dur * 0.55, spec.dur * 0.4);
    sub.start(t); sub.stop(t + spec.dur + 0.4);
    wob.start(t); wob.stop(t + spec.dur + 0.4);
  }

  // ---------------------------------------------------------------------------- interface and actions
  blip(freqs, { type = 'sine', vol = 0.18, gap = 0.08, dur = 0.12, verb = 0.3 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = f;
      o.connect(g); g.connect(this.sfxBus);
      if (verb) { const s = ctx.createGain(); s.gain.value = verb; g.connect(s).connect(this.reverb); }
      this.env(g, t + i * gap, 0.006, vol, dur * 0.3, dur);
      o.start(t + i * gap); o.stop(t + i * gap + dur + 0.2);
    });
  }

  click() { this.blip([880], { vol: 0.08, dur: 0.05, verb: 0 }); }
  correct() { this.blip([mtof(74), mtof(78), mtof(81), mtof(86)], { type: 'triangle', vol: 0.16, gap: 0.07, dur: 0.25 }); }
  wrong() { this.blip([mtof(62), mtof(59)], { type: 'sine', vol: 0.12, gap: 0.14, dur: 0.22, verb: 0.15 }); }
  reward() { this.blip([74, 78, 81, 86, 90, 93, 98].map(mtof), { type: 'triangle', vol: 0.13, gap: 0.06, dur: 0.4 }); }
  pop() { this.blip([mtof(84 + Math.floor(Math.random() * 5))], { type: 'sine', vol: 0.1, dur: 0.06, verb: 0.1 }); }
  hint() { this.blip([mtof(81), mtof(88)], { type: 'sine', vol: 0.09, gap: 0.09, dur: 0.18 }); }

  burst(filterType, freq, q, vol, dur, at = 0) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + at, n = this.noiseSrc(false), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    n.connect(f).connect(g).connect(this.sfxBus);
    this.env(g, t, 0.004, vol, dur * 0.2, dur);
    n.start(t); n.stop(t + dur + 0.1);
  }

  step(surface, jungle = 0) {
    const now = performance.now();
    if (now - this.lastStep < 120) return;
    this.lastStep = now;
    if (surface === 'water') { this.burst('bandpass', 1400 + Math.random() * 600, 0.8, 0.09, 0.22); return; }
    this.burst('lowpass', 700 + Math.random() * 300, 0.7, 0.08, 0.07);
    if (jungle > 0.4) this.burst('highpass', 3500, 0.7, 0.025 * jungle, 0.06, 0.01);
  }

  jump() { this.burst('bandpass', 900, 0.6, 0.05, 0.12); }
  land() { this.burst('lowpass', 400, 0.8, 0.15, 0.14); }
  dig() { for (let i = 0; i < 4; i++) this.burst('bandpass', 1800 + Math.random() * 1500, 1.5, 0.07, 0.09, i * 0.11); }
  whoosh() { this.burst('bandpass', 700, 0.5, 0.08, 0.5); }
}

export const audio = new AudioEngine();
