// Math engine tests (no browser): every skill at every level makes valid problems, correct answers
// check as correct, wrong answers get an explanation, and the adaptive engine behaves.
// Usage: node tools/test-math.mjs
import { SKILLS, makeProblem, checkAnswer } from '../src/math/skills.js';
import { MathEngine } from '../src/math/engine.js';
import { rng } from '../src/engine/util.js';

let fails = 0;
const fail = (msg) => { fails++; if (fails < 40) console.error('FAIL', msg); };
const r = rng(12345);

for (const s of SKILLS) {
  for (let L = 1; L <= 3; L++) {
    for (let i = 0; i < 400; i++) {
      for (const ctx of [undefined, { theme: 'feeding', maxGroups: 8 }]) {
        let p;
        try { p = makeProblem(s.id, L, r, ctx); } catch (e) { fail(`${s.id} L${L} threw ${e.message}`); continue; }
        const where = `${s.id} L${L} "${p.text}"`;
        if (!p.text || /undefined|NaN/.test(p.text)) fail(`${where}: bad text`);
        if (p.speak && /undefined|NaN/.test(p.speak)) fail(`${where}: bad speak`);
        if (!Array.isArray(p.hints) || p.hints.length !== 3) fail(`${where}: needs 3 hints`);
        const hintText = p.hints.map((h) => (typeof h === 'string' ? h : h.text)).join(' ');
        if (/undefined|NaN/.test(hintText)) fail(`${where}: bad hint ${hintText}`);
        if (typeof p.hints[1] !== 'object' || !p.hints[1].visual) fail(`${where}: hint 2 needs a picture`);
        if (p.choices) {
          if (!(p.correct >= 0 && p.correct < p.choices.length)) fail(`${where}: bad correct index`);
          if (!checkAnswer(p, { choice: p.correct })) fail(`${where}: correct choice rejected`);
          if (checkAnswer(p, { choice: (p.correct + 1) % p.choices.length })) fail(`${where}: wrong choice accepted`);
        } else {
          const good = {}, bad = {};
          for (const f of p.fields) {
            if (typeof f.value !== 'number' || !Number.isFinite(f.value) || f.value < 0) fail(`${where}: bad value ${f.value}`);
            if (!f.decimal && !Number.isInteger(f.value)) fail(`${where}: non-integer without decimal flag`);
            good[f.key] = f.value; bad[f.key] = f.value + 1;
          }
          if (!checkAnswer(p, good)) fail(`${where}: correct answer rejected`);
          if (checkAnswer(p, bad)) fail(`${where}: wrong answer accepted`);
          const ex = p.explain(bad);
          if (!ex || /undefined|NaN/.test(ex)) fail(`${where}: bad explanation "${ex}"`);
        }
        if (/undefined|NaN/.test(p.answerText)) fail(`${where}: bad answerText`);
        if (ctx?.theme === 'feeding' && p.groups > 8) fail(`${where}: too many babies (${p.groups})`);
      }
    }
  }
}
// Remainders always smaller than the divisor, and the numbers add up.
for (let i = 0; i < 2000; i++) {
  const p = makeProblem('div_remainder', 1 + (i % 3), r, { theme: 'feeding', maxGroups: 8 });
  const q = p.fields[0].value, rem = p.fields[1].value;
  if (rem >= p.groups || rem < 1 || q * p.groups + rem !== p.total) fail(`div_remainder math: ${p.text}`);
}

// Adaptive engine: a learner who is right 80% of the time.
let day = 100;
const state = {};
const eng = new MathEngine(state, { seed: 7, today: () => day });
const kinds = { focus: 0, review: 0, stretch: 0, easy: 0 };
const lr = rng(99);
for (let i = 0; i < 1200; i++) {
  if (i % 40 === 0) day++;
  const p = eng.next({ exclude: [] });
  kinds[p.kind]++;
  const correct = lr() < 0.8;
  eng.record(p, { correct, hints: correct && lr() < 0.2 ? 1 : 0, tries: 1, ms: 9000 });
}
const mastered = eng.report().filter((x) => x.mastered).length;
console.log('kinds', kinds, 'mastered skills', mastered, 'of', SKILLS.length);
if (mastered < 5) fail('a steady learner should master several skills');
if (kinds.review < 50) fail('expected spaced review once skills are mastered');
// Two misses in a row ease off.
const e2 = new MathEngine({}, { seed: 3, today: () => 1 });
const p1 = e2.next(); e2.record(p1, { correct: false });
const p2 = e2.next(); e2.record(p2, { correct: false });
if (e2.next().kind !== 'easy') fail('after two misses the next problem should be an easier one');
// Interleaving: never the same skill three times in a row when there is a choice.
const e3 = new MathEngine({}, { seed: 5, today: () => 1 });
let last = [], triples = 0;
for (let i = 0; i < 300; i++) {
  const p = e3.next();
  e3.record(p, { correct: true });
  last.push(p.skill);
  if (last.length >= 3 && last.slice(-3).every((x) => x === p.skill)) triples++;
}
if (triples > 0) fail(`same skill three times in a row ${triples} times`);
// Feeding uses division skills only.
const e4 = new MathEngine({}, { seed: 9, today: () => 1 });
for (let i = 0; i < 100; i++) {
  const p = e4.next({ family: 'division' }, { theme: 'feeding', maxGroups: 8 });
  if (!['div_facts', 'div_remainder', 'div_long'].includes(p.skill)) fail(`feeding chose ${p.skill}`);
  e4.record(p, { correct: true });
}

console.log(fails ? `${fails} failures` : `all math tests passed (${SKILLS.length} skills)`);
process.exit(fails ? 1 : 0);
