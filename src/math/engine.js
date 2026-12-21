// Adaptive practice engine v1.
// - Tracks each skill's last 10 answers (hinted or second-try answers count half), the day, the
//   time taken and hints used.
// - Mastered = at least 80% of the last 10, with 3+ correct on 2 different days.
// - Picks problems 60% focus / 25% spaced review (1, 3, 7, 14 days) / 15% stretch, interleaving
//   skills, aiming for 75-85% success, and easing off after two misses in a row.
import { SKILLS, SKILL_BY_ID, makeProblem, checkAnswer } from './skills.js';
import { rng, dayNumber } from '../engine/util.js';

const REVIEW_GAPS = [1, 3, 7, 14];
const MAX_LEVEL = 3;

export class MathEngine {
  constructor(state, { seed = Date.now(), today = () => dayNumber() } = {}) {
    this.m = state;
    this.m.skills ??= {};
    this.m.recent ??= [];
    this.m.totalAnswered ??= 0;
    this.m.totalCorrect ??= 0;
    this.r = rng(seed >>> 0);
    this.today = today;
    this.session = [];
    this.missStreak = 0;
  }

  skill(id) {
    if (!this.m.skills[id]) this.m.skills[id] = { hist: [], level: 1, last: null, reviews: 0, mastered: false, ups: 0 };
    return this.m.skills[id];
  }

  score(id) {
    const h = this.skill(id).hist;
    if (!h.length) return 0;
    return h.reduce((a, e) => a + e.s, 0) / Math.max(h.length, 8);
  }

  isMastered(id) {
    const h = this.skill(id).hist;
    const correct = h.filter((e) => e.s > 0);
    const days = new Set(correct.map((e) => e.d));
    return this.score(id) >= 0.8 && correct.length >= 3 && days.size >= 2;
  }

  recentRate(n = 8) {
    const s = this.session.slice(-n);
    if (s.length < 4) return 0.8;
    return s.reduce((a, b) => a + (b > 0 ? 1 : 0), 0) / s.length;
  }

  /**
   * Chooses the next skill and level.
   * @param opts { family, ids, exclude }
   */
  choose(opts = {}) {
    let pool = SKILLS.filter((s) => (!opts.family || [].concat(opts.family).includes(s.family)) && (!opts.ids || opts.ids.includes(s.id)) && !(opts.exclude || []).includes(s.id));
    if (!pool.length) pool = SKILLS;
    const today = this.today();
    const recent = this.m.recent.slice(-2);
    const fresh = (list) => { const f = list.filter((s) => !recent.includes(s.id)); return f.length ? f : list; };
    const learning = pool.filter((s) => !this.skill(s.id).mastered);
    const mastered = pool.filter((s) => this.skill(s.id).mastered);
    const due = mastered.filter((s) => { const k = this.skill(s.id); return k.last === null || today - k.last >= REVIEW_GAPS[Math.min(k.reviews, REVIEW_GAPS.length - 1)]; });

    // Aim for 75-85% success: stretch more when it is too easy, less when it is hard.
    const rate = this.recentRate();
    const stretchP = rate > 0.85 ? 0.25 : rate < 0.75 ? 0.05 : 0.15;
    let kind;
    const roll = this.r();
    if (this.missStreak >= 2) kind = 'easy';
    else if (roll < stretchP) kind = 'stretch';
    else if (roll < stretchP + 0.25 && (due.length || mastered.length)) kind = 'review';
    else kind = 'focus';

    let s, level;
    if (kind === 'review') {
      s = this.weighted(fresh(due.length ? due : mastered), (x) => 1 + (today - (this.skill(x.id).last ?? today)));
      level = this.skill(s.id).level;
    } else if (kind === 'easy') {
      const byScore = [...pool].sort((a, b) => this.score(b.id) - this.score(a.id));
      s = fresh(byScore.slice(0, Math.max(2, Math.ceil(byScore.length / 3))))[0];
      level = Math.max(1, this.skill(s.id).level - 1);
    } else {
      const list = fresh(learning.length ? learning : pool);
      // Prefer skills already under way (continuity), then lower scores.
      s = this.weighted(list, (x) => {
        const k = this.skill(x.id);
        return (k.hist.length ? 2.2 : 1) * (1.2 - this.score(x.id));
      });
      level = this.skill(s.id).level;
      if (kind === 'stretch') level = Math.min(MAX_LEVEL, level + 1);
    }
    return { id: s.id, level, kind };
  }

  weighted(list, w) {
    const ws = list.map((x) => Math.max(0.01, w(x)));
    let t = this.r() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) { t -= ws[i]; if (t <= 0) return list[i]; }
    return list[list.length - 1];
  }

  /** A new problem. ctx goes to the generator (e.g. { theme: 'feeding', maxGroups: 8 }). */
  next(opts = {}, ctx) {
    const c = this.choose(opts);
    const p = makeProblem(c.id, c.level, this.r, ctx);
    p.kind = c.kind;
    return p;
  }

  check(p, given) { return checkAnswer(p, given); }

  /** Records the outcome: { correct, hints, tries, ms }. */
  record(p, { correct, hints = 0, tries = 1, ms = 0 }) {
    const k = this.skill(p.skill);
    const today = this.today();
    const s = correct ? (hints > 0 || tries > 1 ? 0.5 : 1) : 0;
    k.hist.push({ s, d: today, t: Math.round(ms), h: hints });
    if (k.hist.length > 10) k.hist.shift();
    k.last = today;
    this.m.totalAnswered++;
    if (correct) this.m.totalCorrect++;
    this.m.recent.push(p.skill);
    if (this.m.recent.length > 12) this.m.recent.shift();
    this.session.push(s);
    if (s === 1) {
      k.ups++;
      if (k.ups >= 3 && k.level < MAX_LEVEL && p.level >= k.level) { k.level++; k.ups = 0; }
    } else k.ups = 0;
    if (s === 0) {
      this.missStreak++;
      if (this.missStreak >= 2 && k.level > 1) k.level--;
    } else this.missStreak = 0;
    const was = k.mastered;
    k.mastered = this.isMastered(p.skill);
    if (was && k.mastered && p.kind === 'review' && correct) k.reviews++;
    if (was && !k.mastered) k.reviews = 0;
    return s;
  }

  /** Summary for the Field Guide / parent view. */
  report() {
    return SKILLS.map((s) => {
      const k = this.skill(s.id);
      return { id: s.id, name: s.name, level: k.level, score: this.score(s.id), mastered: k.mastered, tries: k.hist.length };
    });
  }
}

export { SKILLS, SKILL_BY_ID };
