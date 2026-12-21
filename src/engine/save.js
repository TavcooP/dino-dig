// Versioned local save. Everything stays on this device (no accounts, no backend).
// Autosaves after every challenge and when the page is hidden. Old saves are migrated forward.

export const SAVE_VERSION = 1;
const KEY = 'dinodig.fossilisle';

export function defaultState() {
  const now = Date.now();
  return {
    v: SAVE_VERSION,
    created: now,
    updated: now,
    settings: {
      quality: 'auto', // auto | ultra | high | medium | low
      music: 0.7,
      sfx: 0.9,
      readAloud: true, // read questions and hints aloud automatically
      font: 'lexend', // lexend | atkinson | dyslexic
      highContrast: false,
      reduceMotion: false,
      cameraSpeed: 1,
      invertY: false,
    },
    player: { x: null, z: null, yaw: 0 },
    progress: {
      revealSeen: false,
      campReached: false,
      feedSessions: 0,
      digs: 0,
      fossils: [], // ids of fossils found
      objective: 'reveal',
      pipIntro: false,
    },
    inventory: { amber: 0, berriesShared: 0 },
    friends: {}, // babyId -> friendship 0..100
    math: { skills: {}, recent: [], totalAnswered: 0, totalCorrect: 0 },
    stats: { playMs: {}, sessions: 0 },
  };
}

// Each entry upgrades a save from version k to k + 1.
const MIGRATIONS = {
  // 1: (s) => { ...; s.v = 2; return s; },
};

function migrate(s) {
  if (!s || typeof s !== 'object') return defaultState();
  let v = Number(s.v) || 0;
  if (v < 1) return defaultState(); // pre-release data: start fresh
  while (v < SAVE_VERSION && MIGRATIONS[v]) { s = MIGRATIONS[v](s); v = s.v; }
  // Fill in any fields added since (keeps unknown fields).
  return deepFill(s, defaultState());
}

function deepFill(target, defaults) {
  for (const k of Object.keys(defaults)) {
    if (target[k] === undefined) target[k] = defaults[k];
    else if (defaults[k] && typeof defaults[k] === 'object' && !Array.isArray(defaults[k]) && target[k] && typeof target[k] === 'object') deepFill(target[k], defaults[k]);
  }
  return target;
}

function storageAvailable() {
  try {
    const t = '__dd_test__';
    localStorage.setItem(t, '1');
    localStorage.removeItem(t);
    return true;
  } catch (e) { return false; }
}

class SaveSystem {
  constructor() {
    this.persistent = storageAvailable();
    this.state = null;
    this.listeners = new Set();
    this._timer = 0;
  }

  load(hotData = null) {
    let raw = null;
    if (this.persistent) { try { raw = localStorage.getItem(KEY); } catch (e) { raw = null; } }
    // claude.ai artifact pages can hand back a snapshot after a republish reload.
    const hot = hotData?.save ?? window.claude?.hot?.data?.save;
    let parsed = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch (e) { parsed = null; }
    if (!parsed && hot) parsed = hot;
    this.state = parsed ? migrate(parsed) : defaultState();
    this.state.stats.sessions++;
    try { window.claude?.hot?.snapshot?.(() => ({ save: this.state })); } catch (e) { /* not on claude.ai */ }
    return this.state;
  }

  /** Save now. */
  save() {
    clearTimeout(this._timer);
    if (!this.state) return false;
    this.state.updated = Date.now();
    let ok = false;
    if (this.persistent) {
      try { localStorage.setItem(KEY, JSON.stringify(this.state)); ok = true; } catch (e) { ok = false; }
    }
    for (const fn of this.listeners) fn(ok);
    return ok;
  }

  /** Save soon (coalesces bursts of changes). */
  saveSoon(ms = 1200) {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.save(), ms);
  }

  onSave(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  reset() {
    const settings = this.state?.settings;
    this.state = defaultState();
    if (settings) this.state.settings = settings;
    this.save();
  }

  /** A text code the family can copy somewhere safe and paste back later. */
  exportCode() {
    const json = JSON.stringify(this.state);
    const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `DINO1-${b64}-${checksum(json)}`;
  }

  importCode(code) {
    const m = /^DINO1-([A-Za-z0-9_-]+)-([0-9a-f]{6})$/.exec(String(code).trim().replace(/\s+/g, ''));
    if (!m) throw new Error('That save code doesn’t look right. Check that you copied all of it.');
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64 + '==='.slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    if (checksum(json) !== m[2]) throw new Error('That save code is incomplete or changed.');
    this.state = migrate(JSON.parse(json));
    this.save();
    return this.state;
  }
}

function checksum(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return ((h >>> 0) & 0xffffff).toString(16).padStart(6, '0');
}

export const saves = new SaveSystem();

// Autosave when the page is hidden or closed.
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saves.save(); });
addEventListener('pagehide', () => saves.save());
