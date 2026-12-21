// The interface around the 3D world: loading, title, HUD (amber, objective, marker, action
// button), Dr. Pip's dialog, toasts, and the menu (Field Guide, settings, save code).
import { speech } from '../audio/speech.js';
import { audio } from '../audio/audio.js';
import { saves } from '../engine/save.js';
import { sleep } from '../engine/util.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Dr. Pip's portrait: a friendly green parrot in a field hat and round glasses. */
export const PIP_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true">
<ellipse cx="48" cy="86" rx="30" ry="22" fill="#2f8f4e"/>
<ellipse cx="36" cy="84" rx="14" ry="18" fill="#257a40" transform="rotate(18 36 84)"/>
<path d="M30 96c4-10 10-14 18-14" stroke="#1d6634" stroke-width="3" fill="none"/>
<circle cx="50" cy="52" r="25" fill="#43b866"/>
<ellipse cx="60" cy="56" rx="13" ry="12" fill="#f7f1df"/>
<ellipse cx="40" cy="62" rx="7" ry="5" fill="#f2c94c" opacity=".9"/>
<circle cx="61" cy="53" r="5" fill="#1b1410"/><circle cx="62.8" cy="51.2" r="1.6" fill="#fff"/>
<circle cx="61" cy="53" r="9" fill="none" stroke="#6b4a2a" stroke-width="2.2"/>
<path d="M52 52h-4" stroke="#6b4a2a" stroke-width="2"/>
<path d="M68 52c10-2 17 5 15 15-1 4-4 6-7 5 1-5-2-9-8-9z" fill="#f29a38" stroke="#b5641a" stroke-width="1.4"/>
<path d="M69 63c3 0 6 2 7 6" stroke="#b5641a" stroke-width="1.4" fill="none"/>
<path d="M18 33c2-16 18-24 34-22 14 2 24 10 26 22z" fill="#cfae72"/>
<path d="M19 33h59" stroke="#6b4a2a" stroke-width="4"/>
<ellipse cx="48" cy="34" rx="36" ry="5.5" fill="#b8945a"/>
<path d="M44 14c2 4 2 10 0 18" stroke="#e6cd98" stroke-width="2.5" fill="none" opacity=".7"/>
</svg>`;

export class UI {
  constructor() {
    this.el = {
      hud: $('hud'), amber: $('amberCount'), objText: $('objText'), objDist: $('objDist'), objective: $('objective'),
      marker: $('marker'), markerLbl: $('markerLbl'), stick: $('stick'), knob: $('knob'),
      action: $('actionBtn'), actionLbl: $('actionLbl'), jump: $('jumpBtn'), menuBtn: $('menuBtn'), tip: $('tip'),
      dialog: $('dialog'), sayText: $('sayText'), sayNext: $('sayNext'), pipFace: $('pipFace'),
      menu: $('menu'), title: $('title'), play: $('playBtn'), titleNote: $('titleNote'),
      loading: $('loading'), loadBar: $('loadBar'), loadLabel: $('loadLabel'), toast: $('toast'), card: $('card'),
    };
    this.el.pipFace.innerHTML = PIP_SVG;
    this.dialogOpen = false;
    this.menuOpen = false;
    this.onAction = null;
    this.onJump = null;
    this.onMenuChange = null;
    this.onSettings = null; // (settings) => void
    this.onRestart = null;
    this.onImported = null;
    this.getGuide = null; // () => { fossils, species, friends, skills }
    this._tipTimer = 0;
    this._actionKey = '';
    this.el.action.addEventListener('click', (e) => { e.stopPropagation(); audio.click(); this.onAction?.(); });
    // Jump reacts on press (not release) so it feels instant.
    this.el.jump.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.onJump?.(); });
    this.el.menuBtn.addEventListener('click', (e) => { e.stopPropagation(); audio.click(); this.openMenu(); });
    if (!matchMedia('(pointer: coarse)').matches) document.body.classList.add('no-touch');
  }

  // ---------------------------------------------------------------- loading and title
  loadingProgress(label, f) {
    this.el.loadLabel.textContent = label;
    this.el.loadBar.style.width = `${Math.round(f * 100)}%`;
  }

  hideLoading() { this.el.loading.classList.add('hidden'); }

  /** Shows the title; onTap runs inside the tap (to unlock audio and speech). */
  title({ hasSave, onTap }) {
    const t = this.el.title;
    t.classList.remove('hidden');
    this.el.play.textContent = hasSave ? 'Continue' : 'Tap to play';
    return new Promise((resolve) => {
      const go = (e) => {
        e?.preventDefault?.();
        this.el.play.removeEventListener('click', go);
        window.removeEventListener('keydown', key);
        onTap?.();
        t.classList.add('hidden');
        resolve();
      };
      const key = (e) => { if (e.code === 'Enter' || e.code === 'Space') go(e); };
      this.el.play.addEventListener('click', go);
      window.addEventListener('keydown', key);
    });
  }

  error(msg) {
    const d = document.createElement('div');
    d.id = 'err';
    d.innerHTML = msg;
    document.body.appendChild(d);
  }

  // ---------------------------------------------------------------- HUD
  showHUD(on) { this.el.hud.classList.toggle('hidden', !on); }

  setAmber(n, bump = false) {
    this.el.amber.textContent = n;
    if (bump) {
      const c = this.el.amber.parentElement;
      c.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 450 });
    }
  }

  setObjective(text, dist = '') {
    if (this._obj !== text) {
      this._obj = text;
      this.el.objText.textContent = text;
      this.el.objective.animate?.([{ opacity: 0.2 }, { opacity: 1 }], { duration: 500 });
    }
    const d = dist ? `${dist}` : '';
    if (this._dist !== d) { this._dist = d; this.el.objDist.textContent = d; }
  }

  /** label null hides the button. */
  setAction(label, pulse = false) {
    const key = `${label}|${pulse}`;
    if (key === this._actionKey) return;
    this._actionKey = key;
    const b = this.el.action;
    if (!label) { b.classList.add('idle'); return; }
    this.el.actionLbl.textContent = label;
    b.classList.remove('idle');
    b.classList.toggle('pulse', pulse);
  }

  /** Puts the objective marker at a screen point (or hides it). */
  marker(x, y, label, visible, edge = false) {
    const m = this.el.marker;
    if (!visible) { if (m.style.opacity !== '0') m.style.opacity = '0'; return; }
    m.style.opacity = '1';
    m.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    m.classList.toggle('edge', edge);
    if (this._mlbl !== label) { this._mlbl = label; this.el.markerLbl.textContent = label; }
  }

  tip(text, ms = 4000) {
    const t = this.el.tip;
    t.textContent = text;
    t.style.opacity = '1';
    clearTimeout(this._tipTimer);
    this._tipTimer = setTimeout(() => { t.style.opacity = '0'; }, ms);
  }

  toast(text, ms = 2600) {
    const d = document.createElement('div');
    d.className = 't';
    d.textContent = text;
    this.el.toast.appendChild(d);
    setTimeout(() => { d.style.transition = 'opacity .4s'; d.style.opacity = '0'; }, ms);
    setTimeout(() => d.remove(), ms + 500);
  }

  // ---------------------------------------------------------------- dialog
  /**
   * Dr. Pip says some lines, one at a time. Resolves when the last one is dismissed.
   * Each line is read aloud when read-aloud is on.
   */
  async say(lines, { readAloud = true } = {}) {
    lines = [].concat(lines);
    const d = this.el.dialog;
    this.dialogOpen = true;
    d.classList.remove('hidden');
    for (let i = 0; i < lines.length; i++) {
      this.el.sayText.textContent = lines[i];
      this.el.sayNext.textContent = i < lines.length - 1 ? '➜' : 'OK';
      this.el.sayNext.setAttribute('aria-label', i < lines.length - 1 ? 'Next' : 'OK');
      if (readAloud && speech.enabled) speech.say(lines[i]);
      await this.waitNext();
    }
    speech.stop();
    d.classList.add('hidden');
    this.dialogOpen = false;
    await sleep(60);
  }

  waitNext() {
    return new Promise((resolve) => {
      const b = this.el.sayNext;
      const start = performance.now();
      const done = (e) => {
        if (performance.now() - start < 250) return; // ignore a tap that started the dialog
        e?.preventDefault?.();
        b.removeEventListener('click', done);
        this.el.dialog.removeEventListener('click', done);
        window.removeEventListener('keydown', key);
        audio.click();
        resolve();
      };
      const key = (e) => {
        // Not while the menu covers the dialog, not from a held key, and never steal typing.
        if (e.repeat || this.menuOpen || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
        if (['Enter', 'Space', 'KeyE', 'NumpadEnter'].includes(e.code)) { e.preventDefault(); done(e); }
      };
      b.addEventListener('click', done);
      this.el.dialog.addEventListener('click', done);
      window.addEventListener('keydown', key);
    });
  }

  // ---------------------------------------------------------------- menu
  openMenu(tab = 'guide') {
    if (this.menuOpen) return;
    this.menuOpen = true;
    this.onMenuChange?.(true);
    this.renderMenu(tab);
    this.el.menu.classList.remove('hidden');
  }

  closeMenu() {
    if (!this.menuOpen) return;
    this.menuOpen = false;
    this.el.menu.classList.add('hidden');
    this.el.menu.innerHTML = '';
    this.onMenuChange?.(false);
  }

  renderMenu(tab) {
    const m = this.el.menu;
    const s = saves.state.settings;
    // A settings tap re-renders the same tab: keep the scroll so phones don't jump to the top.
    const keep = tab === this.menuTab ? m.querySelector('.sheet')?.scrollTop || 0 : 0;
    this.menuTab = tab;
    const tabs = [['guide', 'Field Guide'], ['settings', 'Settings'], ['save', 'Save']];
    let body = '';
    if (tab === 'guide') body = this.guideHTML();
    if (tab === 'settings') body = this.settingsHTML(s);
    if (tab === 'save') body = this.saveHTML();
    m.innerHTML = `<div class="sheet">
      <h2>${tab === 'guide' ? '📖' : tab === 'settings' ? '⚙️' : '💾'} ${tabs.find((t) => t[0] === tab)[1]}</h2>
      <div class="tabs">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div>
      ${body}
      <button class="big primary" data-act="resume">Back to the island</button>
    </div>`;
    if (keep) m.querySelector('.sheet').scrollTop = keep;
    m.onclick = (e) => {
      const b = e.target.closest('button');
      if (e.target === m) { this.closeMenu(); return; }
      if (!b) return;
      audio.click();
      if (b.dataset.tab) { this.renderMenu(b.dataset.tab); return; }
      const act = b.dataset.act;
      if (act === 'resume') this.closeMenu();
      if (b.dataset.set) this.applySetting(b.dataset.set, b.dataset.val, tab);
      if (act === 'copy') this.copyCode();
      if (act === 'load') this.loadCode();
      if (act === 'restart') this.confirmRestart(b);
      if (act === 'say') speech.say('Hi! I am Dr. Pip. I will read things out loud for you.');
    };
    m.querySelectorAll('input[type=range]').forEach((r) => {
      r.oninput = () => this.applySetting(r.dataset.set, Number(r.value) / 100, tab, false);
    });
  }

  guideHTML() {
    const g = this.getGuide?.() || { fossils: [], species: [], friends: [], skills: [] };
    const fossils = g.fossils.map((f) => `<div class="fossil ${f.found ? '' : 'missing'}">${f.svg}<div>${f.found ? esc(f.name) : '???'}</div></div>`).join('');
    const species = g.species.map((sp) => `<div class="fossil ${sp.seen ? '' : 'missing'}"><div style="font-size:34px">${sp.icon}</div><div><b>${sp.seen ? esc(sp.name) : '???'}</b></div>${sp.seen ? `<div class="note" style="font-size:13px">${esc(sp.fact)}</div>` : ''}</div>`).join('');
    const friends = g.friends.length
      ? g.friends.map((f) => `<div class="skill"><span>${esc(f.name)} <span class="note">(${esc(f.kind)})</span></span><span class="stars">${'❤'.repeat(Math.min(5, Math.ceil(f.level / 2)))}${'♡'.repeat(5 - Math.min(5, Math.ceil(f.level / 2)))}</span></div>`).join('')
      : '<div class="note">Feed the babies at the Baby Pen to make friends.</div>';
    const skills = g.skills.filter((k) => k.tries > 0);
    const skillRows = skills.length
      ? skills.map((k) => `<div class="skill"><span>${esc(k.name)}</span><span class="stars" aria-label="${k.stars} of 3 stars">${'★'.repeat(k.stars)}${'☆'.repeat(3 - k.stars)}${k.mastered ? ' ✓' : ''}</span></div>`).join('')
      : '<div class="note">Your math skills will show up here as you play.</div>';
    return `<h3>Fossils</h3><div class="fossils">${fossils}</div>
      <h3>Dinosaurs</h3><div class="fossils">${species}</div>
      <h3>Dino friends</h3>${friends}
      <h3>Ranger skills</h3>${skillRows}`;
  }

  settingsHTML(s) {
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, n]) => `<button data-set="${key}" data-val="${v}" class="${String(s[key]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    const range = (key) => `<input type="range" min="0" max="100" value="${Math.round(s[key] * 100)}" data-set="${key}" aria-label="${key}">`;
    return `<div class="row"><span>Read aloud</span>${seg('readAloud', [[true, 'On'], [false, 'Off']])}</div>
      ${speech.available ? '<div class="row"><span>Test the voice</span><div class="seg"><button data-act="say">🔊 Play</button></div></div>' : '<div class="note">This device has no built-in voice.</div>'}
      <div class="row"><span>Music</span>${range('music')}</div>
      <div class="row"><span>Sounds</span>${range('sfx')}</div>
      <div class="row"><span>Letters</span>${seg('font', [['lexend', 'Lexend'], ['atkinson', 'Atkinson'], ['dyslexic', 'Dyslexic']])}</div>
      <div class="row"><span>High contrast</span>${seg('highContrast', [[true, 'On'], [false, 'Off']])}</div>
      <div class="row"><span>Less motion</span>${seg('reduceMotion', [[true, 'On'], [false, 'Off']])}</div>
      <div class="row"><span>Camera speed</span>${seg('cameraSpeed', [[0.6, 'Slow'], [1, 'Normal'], [1.5, 'Fast']])}</div>
      <div class="row"><span>Flip camera up/down</span>${seg('invertY', [[true, 'On'], [false, 'Off']])}</div>
      <div class="row"><span>Graphics</span>${seg('quality', [['auto', 'Auto'], ['high', 'High'], ['medium', 'Med'], ['low', 'Low']])}</div>
      <div class="note" id="perfNote">${esc(this.perfText?.() || '')}</div>`;
  }

  saveHTML() {
    return `<p class="note">Your progress saves on this device by itself. To move it to another device, copy this save code and load it there.</p>
      <textarea id="codeOut" readonly aria-label="Save code">${esc(saves.exportCode())}</textarea>
      <button class="big" data-act="copy">Copy save code</button>
      <h3>Load a save code</h3>
      <textarea id="codeIn" placeholder="Paste a save code here" aria-label="Paste a save code"></textarea>
      <button class="big" data-act="load">Load this code</button>
      <div class="note" id="codeMsg" aria-live="polite"></div>
      <h3>Start over</h3>
      <p class="note">This clears your adventure on this device. Your settings stay.</p>
      <button class="big" data-act="restart">Start a new adventure</button>`;
  }

  applySetting(key, raw, tab, rerender = true) {
    const s = saves.state.settings;
    let v = raw;
    if (raw === 'true') v = true;
    else if (raw === 'false') v = false;
    else if (typeof raw === 'string' && raw !== '' && !Number.isNaN(Number(raw))) v = Number(raw);
    s[key] = v;
    saves.saveSoon(400);
    this.onSettings?.(s, key);
    if (rerender) this.renderMenu(tab);
  }

  async copyCode() {
    const ta = document.getElementById('codeOut');
    const msg = document.getElementById('codeMsg') || ta;
    try {
      await navigator.clipboard.writeText(ta.value);
      this.toast('Save code copied ✓');
    } catch {
      ta.focus();
      ta.select();
      this.toast('Select the code and copy it');
    }
    void msg;
  }

  loadCode() {
    const v = document.getElementById('codeIn').value;
    const msg = document.getElementById('codeMsg');
    try {
      saves.importCode(v);
      msg.textContent = '✓ Loaded! Restarting your adventure from that save.';
      this.onImported?.();
    } catch (e) {
      msg.textContent = `✗ ${e.message}`;
    }
  }

  confirmRestart(btn) {
    if (btn.dataset.sure) { this.onRestart?.(); return; }
    btn.dataset.sure = '1';
    btn.textContent = 'Tap again to start over';
    btn.style.background = '#a6442f';
    setTimeout(() => {
      if (!btn.isConnected) return;
      delete btn.dataset.sure;
      btn.textContent = 'Start a new adventure';
      btn.style.background = '';
    }, 4000);
  }
}

export const ui = new UI();
