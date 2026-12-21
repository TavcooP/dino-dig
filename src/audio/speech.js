// Read-aloud with the device's built-in voices (nothing leaves the device). iOS only lets speech
// start from a tap, so unlock() runs on the first "Tap to play".
import { fracWords } from '../math/skills.js';

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
const PREFERRED = ['Samantha', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Ava', 'Allison', 'Karen', 'Moira', 'Daniel'];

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
  available: !!synth,

  unlock() {
    if (!synth) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      synth.speak(u);
      this.unlocked = true;
      this.pick();
      synth.onvoiceschanged = () => this.pick();
    } catch { /* speech is optional */ }
  },

  pick() {
    const voices = synth?.getVoices() || [];
    const en = voices.filter((v) => /^en(-|_)/i.test(v.lang));
    this.voice = PREFERRED.map((n) => en.find((v) => v.name.includes(n))).find(Boolean) || en.find((v) => /en-US/i.test(v.lang)) || en[0] || null;
  },

  say(text, { onend, interrupt = true } = {}) {
    if (!synth || !this.enabled || !text) { onend?.(); return; }
    try {
      if (interrupt) synth.cancel();
      const u = new SpeechSynthesisUtterance(speakable(text));
      if (this.voice) u.voice = this.voice;
      u.rate = this.rate;
      u.pitch = 1.05;
      u.onend = () => onend?.();
      u.onerror = () => onend?.();
      synth.speak(u);
    } catch { onend?.(); }
  },

  stop() { try { synth?.cancel(); } catch { /* ignore */ } },
};
