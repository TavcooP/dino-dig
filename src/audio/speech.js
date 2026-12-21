// Read-aloud with the device's built-in voices. Only on-device voices are picked: some desktop
// browsers also list cloud voices (localService false) that would send the text to a server.
// iOS only lets speech start from a tap, so unlock() runs on the first "Tap to play".
import { fracWords } from '../math/skills.js';

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
const PREFERRED = ['Samantha', 'Ava', 'Allison', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Zira', 'Karen', 'Moira', 'Daniel'];

/** Turns symbols into words a voice reads well. */
export function speakable(t) {
  return String(t)
    .replace(/\?\/(\d+)/g, (_, d) => `how many ${fracWords(2, +d).replace(/^2 /, '')}`)
    .replace(/(\d+)\/(\d+)/g, (_, n, d) => fracWords(+n, +d))
    .replace(/×/g, ' times ').replace(/÷/g, ' divided by ').replace(/−/g, ' minus ').replace(/\+/g, ' plus ')
    .replace(/ = \?/g, ' equals what number').replace(/=/g, ' equals ')
    .replace(/ R (\d+)/g, ' remainder $1').replace(/°/g, ' degrees').replace(/\bsq m\b/g, 'square meters')
    .replace(/(\d) m\b/g, '$1 meters').replace(/\s+\?\s+/g, ' compared to ')
    .replace(/[★✓✗➜⬅]/g, '').replace(/\s+/g, ' ').trim();
}

export const speech = {
  enabled: true,
  unlocked: false,
  voice: null,
  rate: 0.96,
  timer: 0, // a line waiting to start (see say)
  pendingEnd: null,
  available: !!synth,

  unlock() {
    if (!synth) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      synth.speak(u);
      this.unlocked = true;
    } catch { /* speech is optional */ }
    // Pick now, and again whenever the voice list changes (Chrome loads it a moment later).
    try {
      this.pick();
      synth.onvoiceschanged = () => this.pick();
    } catch { /* ignore */ }
  },

  pick() {
    const voices = synth?.getVoices() || [];
    const en = voices.filter((v) => /^en(-|_)/i.test(v.lang) && v.localService !== false);
    this.voice = PREFERRED.map((n) => en.find((v) => v.name.includes(n))).find(Boolean) || en.find((v) => /en-US/i.test(v.lang)) || en[0] || null;
    // No on-device English voice: read-aloud stays off rather than use a cloud voice.
    this.available = !!this.voice || !voices.length;
  },

  say(text, { onend, interrupt = true } = {}) {
    // Voices can arrive after unlock() without a voiceschanged event (Safari): look again.
    if (synth && !this.voice) this.pick();
    if (!synth || !this.enabled || !this.available || !text) { onend?.(); return; }
    try {
      if (interrupt) this.dropPending();
      // cancel() then speak() in the same tick drops the new line on Safari (and sometimes
      // Chrome) when something was already speaking, so wait a moment in that case.
      const busy = interrupt && (synth.speaking || synth.pending);
      if (interrupt) synth.cancel();
      const u = new SpeechSynthesisUtterance(speakable(text));
      if (this.voice) u.voice = this.voice;
      u.rate = this.rate;
      u.pitch = 1.05;
      u.onend = () => onend?.();
      u.onerror = () => onend?.();
      if (!busy) { synth.speak(u); return; }
      this.pendingEnd = onend;
      this.timer = setTimeout(() => {
        this.timer = 0;
        this.pendingEnd = null;
        try { synth.speak(u); } catch { onend?.(); }
      }, 60);
    } catch { onend?.(); }
  },

  /** Drops a line still waiting to start, telling its caller it ended (as cancel() would). */
  dropPending() {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = 0;
    const end = this.pendingEnd;
    this.pendingEnd = null;
    end?.();
  },

  stop() {
    this.dropPending();
    try { synth?.cancel(); } catch { /* ignore */ }
  },
};
