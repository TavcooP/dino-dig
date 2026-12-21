// The math card: a problem on notebook paper with a big number pad, three hint tiers (a nudge,
// a picture, a worked example), kind feedback and read-aloud. Right and wrong always come with
// a ✓ or ✗ icon and words, never color alone. Mistakes never cost anything.
import { renderVisual } from './visuals.js';
import { speech } from '../audio/speech.js';
import { audio } from '../audio/audio.js';
import { checkAnswer } from '../math/skills.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PRAISE = ['Yes!', 'You got it!', 'Nice work, Ranger!', 'Exactly right!', 'Super sharing!', 'Great thinking!'];
const CMP_WORDS = { '<': 'less than', '=': 'equal to', '>': 'greater than' };

export class ProblemCard {
  constructor(el) {
    this.el = el;
    this.isOpen = false;
    this.readAloud = true;
    this._key = null;
  }

  hide() {
    this.isOpen = false;
    this.el.classList.add('hidden');
    this.el.innerHTML = '';
    speech.stop();
    if (this._key) { window.removeEventListener('keydown', this._key); this._key = null; }
  }

  /**
   * Asks one problem and resolves with { correct, hints, tries, ms, given }.
   * opts: { tag, count, extra (HTML shown above the question) }
   */
  ask(p, opts = {}) {
    const el = this.el;
    this.current = p; // the problem on screen (read by tests)
    const first = !this.isOpen;
    this.isOpen = true;
    el.classList.remove('hidden');
    if (first) el.style.animation = ''; else el.style.animation = 'none';
    const isChoice = !!p.choices;
    const maxTries = isChoice && p.choices.length <= 2 ? 1 : 2;
    const fields = p.fields || [];
    const values = Object.fromEntries(fields.map((f) => [f.key, '']));
    let active = 0, hints = 0, tries = 0, done = false;
    const t0 = performance.now();
    const shortQ = !isChoice && p.text.length < 22;
    const wrongChoices = new Set();

    el.innerHTML = `<div class="head"><span class="tag">${esc(opts.tag || p.skillName || 'Challenge')}</span>
        <span class="count">${esc(opts.count || '')}</span>
        <button class="speak" data-k="speak" aria-label="Read it to me">🔊</button></div>
      <div class="scroll">
        ${opts.extra || ''}
        <div class="q ${shortQ ? 'big' : ''}">${esc(p.text)}</div>
        <div class="hints"></div>
        ${isChoice ? `<div class="choices">${p.choices.map((c, i) => `<button class="choice ${c.length > 2 ? 'wide' : ''}" data-choice="${i}" aria-label="${esc(CMP_WORDS[c] || c)}">${esc(c)}${CMP_WORDS[c] ? `<div style="font-size:13px;font-weight:600">${CMP_WORDS[c]}</div>` : ''}</button>`).join('')}</div>`
          : `<div class="fields">${fields.map((f, i) => `<div class="field"><label>${esc(f.label || (fields.length > 1 ? f.key : 'Answer'))}</label>
              <div class="box">${f.prefix ? esc(f.prefix) : ''}<button class="slot empty" data-slot="${i}" aria-label="${esc(f.label || 'Answer')}"></button>${f.suffix ? `<span>${esc(f.suffix)}</span>` : ''}</div></div>`).join('')}</div>`}
        <div class="fb" aria-live="polite"></div>
      </div>
      <div class="bottom"></div>`;
    const $ = (s) => el.querySelector(s);
    const bottom = $('.bottom');
    const hintBox = $('.hints');
    const fb = $('.fb');
    const scroll = $('.scroll');

    const padHTML = () => {
      const dec = fields[active]?.decimal;
      return `<div class="pad">
        ${[7, 8, 9].map((n) => `<button data-n="${n}">${n}</button>`).join('')}<button data-k="del" aria-label="Delete">⌫</button>
        ${[4, 5, 6].map((n) => `<button data-n="${n}">${n}</button>`).join('')}<button data-k="nextf" class="${fields.length > 1 ? '' : 'dim'}" aria-label="Next box">⇥</button>
        ${[1, 2, 3].map((n) => `<button data-n="${n}">${n}</button>`).join('')}<button class="check" data-k="check">Check ✓</button>
        <button class="hint" data-k="hint" aria-label="Hint">💡 Hint</button><button data-n="0">0</button><button data-k="dot" class="${dec ? '' : 'dim'}" aria-label="Decimal point">.</button>
      </div>`;
    };
    const actionsHTML = (label, primary = true, withHint = false) => `<div class="actions">${withHint ? '<button data-k="hint">💡 Hint</button>' : ''}<button class="${primary ? 'primary' : ''}" data-k="next">${label}</button></div>`;

    const renderBottom = () => {
      if (done) return;
      bottom.innerHTML = isChoice ? `<div class="actions"><button data-k="hint">💡 Hint</button></div>` : padHTML();
    };
    const renderSlots = () => {
      el.querySelectorAll('.slot').forEach((s, i) => {
        const v = values[fields[i].key];
        s.textContent = v;
        s.classList.toggle('empty', v === '');
        s.classList.toggle('active', i === active && !done);
      });
      const dot = el.querySelector('[data-k=dot]');
      if (dot) dot.classList.toggle('dim', !fields[active]?.decimal);
    };
    const say = (t) => { if (this.readAloud && t) speech.say(t); };
    const feedback = (kind, icon, html, speak) => {
      fb.innerHTML = `<div class="feedback ${kind}"><div class="ic" aria-hidden="true">${icon}</div><div>${html}</div></div>`;
      say(speak);
      requestAnimationFrame(() => { scroll.scrollTop = scroll.scrollHeight; });
    };

    renderBottom();
    renderSlots();
    say(p.speak || p.text);

    return new Promise((resolve) => {
      const finish = (correct) => {
        if (this._key) { window.removeEventListener('keydown', this._key); this._key = null; }
        el.onclick = null;
        resolve({ correct, hints, tries, ms: performance.now() - t0, given: lastGiven });
      };
      let lastGiven = null;
      let resolveNext = null;

      const showHint = () => {
        if (done || hints >= 3) return;
        const h = p.hints[hints];
        hints++;
        audio.hint();
        if (typeof h === 'string') {
          hintBox.insertAdjacentHTML('beforeend', `<div class="feedback info"><div class="ic" aria-hidden="true">${hints}</div><div>${esc(h)}</div></div>`);
          say(h);
        } else {
          hintBox.insertAdjacentHTML('beforeend', `<div class="visual-wrap"><div class="htext">💡 ${esc(h.text)}</div>${renderVisual(h.visual)}</div>`);
          say(h.text);
        }
        if (hints >= 3) el.querySelectorAll('[data-k=hint]').forEach((b) => b.classList.add('dim'));
        requestAnimationFrame(() => { scroll.scrollTop = hintBox.offsetTop - 8; });
      };

      const success = () => {
        done = true;
        audio.correct();
        const praise = PRAISE[Math.floor(Math.random() * PRAISE.length)];
        feedback('good', '✓', `<b>${praise}</b> ${esc(p.answerText)}`, `${praise} ${p.answerText}`);
        renderSlots();
        bottom.innerHTML = actionsHTML('Next ➜');
        resolveNext = () => finish(true);
      };

      const reveal = (lead) => {
        done = true;
        const worked = typeof p.hints[2] === 'string' ? p.hints[2] : '';
        feedback('info', '★', `${lead ? `${esc(lead)}<br>` : ''}${esc(worked)}<br><b>Answer: ${esc(p.answerText)}</b>`, `${lead || ''} ${worked} The answer is ${p.answerText}.`);
        renderSlots();
        bottom.innerHTML = actionsHTML('Got it ➜');
        resolveNext = () => finish(false);
      };

      const wrong = (given) => {
        tries++;
        audio.wrong();
        let why = '';
        try { why = p.explain ? p.explain(given) : ''; } catch { why = ''; }
        if (tries >= maxTries) {
          fb.innerHTML = '';
          reveal(`Not quite, and that's OK! ${why}`);
          return;
        }
        feedback('oops', '✗', `<b>Not quite.</b> ${esc(why)} <br>Try again, or tap 💡 for a hint.`, `Not quite. ${why} Try again.`);
      };

      const check = () => {
        if (done) return;
        if (isChoice) return;
        const empty = fields.findIndex((f) => values[f.key] === '' || values[f.key] === '.');
        if (empty >= 0) {
          active = empty;
          renderSlots();
          const s = el.querySelectorAll('.slot')[empty];
          s.animate?.([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 300 });
          return;
        }
        const given = {};
        for (const f of fields) given[f.key] = f.decimal ? parseFloat(values[f.key]) : parseInt(values[f.key], 10);
        lastGiven = given;
        if (checkAnswer(p, given)) success();
        else wrong(given);
      };

      const choose = (i) => {
        if (done || wrongChoices.has(i)) return;
        const given = { choice: i };
        lastGiven = given;
        const btn = el.querySelector(`[data-choice="${i}"]`);
        if (checkAnswer(p, given)) {
          btn.insertAdjacentHTML('afterbegin', '<span aria-hidden="true">✓ </span>');
          btn.style.borderColor = '#2e7d4f';
          success();
        } else {
          wrongChoices.add(i);
          btn.insertAdjacentHTML('afterbegin', '<span aria-hidden="true">✗ </span>');
          btn.style.opacity = '0.55';
          btn.setAttribute('aria-label', `${btn.getAttribute('aria-label')}, not right`);
          wrong(given);
          if (done) {
            const right = el.querySelector(`[data-choice="${p.correct}"]`);
            right?.insertAdjacentHTML('afterbegin', '<span aria-hidden="true">✓ </span>');
            if (right) right.style.borderColor = '#2e7d4f';
          }
        }
      };

      const type = (ch) => {
        if (done || isChoice) return;
        const f = fields[active];
        let v = values[f.key];
        if (ch === 'del') v = v.slice(0, -1);
        else if (ch === '.') { if (!f.decimal || v.includes('.')) return; v = (v || '0') + '.'; }
        else if (v.replace('.', '').length < 7) v = v === '0' ? ch : v + ch;
        values[f.key] = v;
        audio.pop();
        renderSlots();
      };

      el.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.n !== undefined) { type(b.dataset.n); return; }
        if (b.dataset.slot !== undefined) { active = Number(b.dataset.slot); audio.click(); renderSlots(); return; }
        if (b.dataset.choice !== undefined) { choose(Number(b.dataset.choice)); return; }
        const k = b.dataset.k;
        if (k === 'del') type('del');
        if (k === 'dot') type('.');
        if (k === 'nextf' && fields.length > 1) { active = (active + 1) % fields.length; audio.click(); renderSlots(); }
        if (k === 'check') check();
        if (k === 'hint') showHint();
        if (k === 'speak') { audio.click(); say(p.speak || p.text); }
        if (k === 'next' && resolveNext) { audio.click(); const r = resolveNext; resolveNext = null; r(); }
      };

      this._key = (e) => {
        if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
        const menu = document.getElementById('menu');
        if (menu && !menu.classList.contains('hidden')) return; // the menu covers the card
        const k = e.key;
        // A held key may repeat digits and Backspace while typing, but must not re-submit or re-choose.
        if (e.repeat && (isChoice || !(/^[0-9]$/.test(k) || k === 'Backspace'))) return;
        if (resolveNext && (k === 'Enter' || k === ' ')) { e.preventDefault(); const r = resolveNext; resolveNext = null; r(); return; }
        if (/^[0-9]$/.test(k)) { if (isChoice) { const i = Number(k) - 1; if (i >= 0 && i < p.choices.length) choose(i); } else type(k); e.preventDefault(); return; }
        if (k === 'Backspace') { type('del'); e.preventDefault(); return; }
        if (k === '.' || k === ',') { type('.'); return; }
        if (k === 'Enter') { e.preventDefault(); check(); return; }
        if (k === 'Tab' && fields.length > 1) { e.preventDefault(); active = (active + 1) % fields.length; renderSlots(); return; }
        if (k === 'h' || k === 'H') showHint();
        if (isChoice) {
          const map = { '<': 0, '=': 1, '>': 2, y: 0, n: 1, Y: 0, N: 1 };
          if (k in map && map[k] < p.choices.length) choose(map[k]);
        }
      };
      window.addEventListener('keydown', this._key);
    });
  }
}
