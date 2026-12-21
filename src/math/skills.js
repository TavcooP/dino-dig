// Fourth grade math skills (Common Core grade 4), each with three difficulty levels.
// A generator returns a problem: text to show and read aloud, answer fields or choices, three
// hint tiers (nudge, picture, worked example) and a kind explanation for wrong answers.
//
// Problem shape:
//   { skill, level, text, speak?, fields?: [{ key, value, label?, prefix?, suffix?, decimal? }],
//     choices?: [label], correct?: index, hints: [nudge, { text, visual }, worked], explain(given),
//     visual? (shown with the question), answerText }

const fmt = (n) => Number(n).toLocaleString('en-US');
const plural = (n, word, many = word + 's') => `${fmt(n)} ${n === 1 ? word : many}`;
const ORD = ['', 'ones', 'tens', 'hundreds', 'thousands', 'ten thousands', 'hundred thousands'];
const FR = { 2: 'half', 3: 'third', 4: 'fourth', 5: 'fifth', 6: 'sixth', 8: 'eighth', 10: 'tenth', 12: 'twelfth', 100: 'hundredth' };
export const fracWords = (n, d) => `${n} ${FR[d] ? FR[d] + (n === 1 ? '' : 's') : 'over ' + d}`;

const int = (value, label, extra = {}) => ({ key: 'a', value, label, ...extra });
const cmpChoices = ['<', '=', '>'];
const SINGULAR = { meters: 'meter', kilometers: 'kilometer', kilograms: 'kilogram', hours: 'hour', minutes: 'minute', feet: 'foot', yards: 'yard', pounds: 'pound', days: 'day' };
const cmpIndex = (a, b) => (a < b ? 0 : a === b ? 1 : 2);
const cmpWord = ['is less than', 'is equal to', 'is greater than'];

function gcd(a, b) { return b ? gcd(b, a % b) : a; }

// Themed nouns so word problems feel like the island.
const THINGS = ['ferns', 'berries', 'fossils', 'shells', 'seeds', 'leaves', 'pinecones', 'eggs'];
const DINOS = ['Triceratops', 'Parasaurolophus', 'Apatosaurus'];

export const SKILLS = [
  // ---------------------------------------------------------------- Operations and algebraic thinking
  {
    id: 'mult_facts', name: 'Times tables', family: 'multiplication',
    gen(r, L) {
      const [lo, hi] = [[2, 5], [2, 9], [6, 12]][L - 1];
      const a = r.int(lo, hi), b = r.int(2, L === 1 ? 6 : 10);
      const p = a * b;
      return {
        text: `${a} × ${b} = ?`, speak: `${a} times ${b}. What number?`,
        fields: [int(p)],
        visual: null,
        hints: [
          `${a} × ${b} means ${a} groups of ${b}. Skip count by ${b}!`,
          { text: `Count all the dots: ${a} rows of ${b}.`, visual: { kind: 'array', rows: a, cols: b } },
          a > 2 ? `Split it: ${a - 1} × ${b} = ${(a - 1) * b}, then add one more ${b}: ${(a - 1) * b} + ${b} = ${p}.` : `Double ${b}: ${b} + ${b} = ${p}.`,
        ],
        explain: (g) => (g.a === a + b ? `That's ${a} + ${b}. Times means groups: ${a} groups of ${b}.` : `Close! Count ${a} groups of ${b}.`),
        answerText: `${a} × ${b} = ${p}`,
      };
    },
  },
  {
    id: 'div_facts', name: 'Fair shares', family: 'division',
    gen(r, L, ctx) {
      const d = r.int(2, L === 1 ? 5 : ctx?.maxGroups ?? 9), q = r.int(2, [5, 9, 12][L - 1]);
      const n = d * q;
      const feed = ctx?.theme === 'feeding';
      return {
        text: feed ? `Share ${plural(n, 'berry', 'berries')} fairly with ${d} hungry babies. How many does each baby get?` : `${n} ÷ ${d} = ?`,
        speak: feed ? null : `${n} divided by ${d}. What number?`,
        fields: [int(q, feed ? 'Each baby gets' : undefined)],
        groups: d, total: n,
        hints: [
          `Think: ${d} times what number makes ${n}?`,
          { text: `Deal them out one at a time. Each group gets the same.`, visual: { kind: 'groups', groups: d, each: q, extra: 0 } },
          `${d} × ${q} = ${n}, so ${n} ÷ ${d} = ${q}.`,
        ],
        explain: (g) => (g.a * d > n ? `${g.a} each would need ${g.a * d}. That's too many!` : `${g.a} each only uses ${g.a * d}. There are more to share!`),
        answerText: `${n} ÷ ${d} = ${q}`,
      };
    },
  },
  {
    id: 'div_remainder', name: 'Sharing with leftovers', family: 'division',
    gen(r, L, ctx) {
      const maxD = Math.min(ctx?.maxGroups ?? 9, [5, 8, 9][L - 1]);
      const d = r.int(L === 3 ? 6 : 2, maxD), q = r.int(2, [6, 9, 12][L - 1]), rem = r.int(1, d - 1);
      const n = d * q + rem;
      const feed = ctx?.theme === 'feeding';
      return {
        text: feed
          ? `Share ${plural(n, 'berry', 'berries')} fairly with ${d} hungry babies. Leftovers go to little Pebble.`
          : `${n} ÷ ${d} = ? with ? left over`,
        speak: feed ? `Share ${n} berries fairly with ${d} hungry babies. How many does each baby get? How many are left over for Pebble?` : `${n} divided by ${d}. How many in each group, and how many left over?`,
        fields: [{ key: 'q', value: q, label: feed ? 'Each baby gets' : 'Each group' }, { key: 'r', value: rem, label: feed ? 'Left for Pebble' : 'Left over' }],
        groups: d, total: n,
        hints: [
          `Find the biggest number that ${d} times something stays at or under ${n}.`,
          { text: `Deal them out. Each group gets the same, and the extras sit to the side.`, visual: { kind: 'groups', groups: d, each: q, extra: rem } },
          `${d} × ${q} = ${d * q}. ${n} − ${d * q} = ${rem}. So each gets ${q}, with ${rem} left over.`,
        ],
        explain: (g) => {
          if (g.r >= d) return `${g.r} left over is enough to give everyone one more! Leftovers must be fewer than ${d}.`;
          if (g.q * d + g.r !== n) return `Check it: ${g.q} × ${d} + ${g.r} makes ${g.q * d + g.r}, not ${n}.`;
          return 'Almost! Try again.';
        },
        answerText: `${n} ÷ ${d} = ${q} R ${rem}`,
      };
    },
  },
  {
    id: 'mult_compare', name: 'Times as many', family: 'multiplication',
    gen(r, L) {
      const base = r.int(2, [5, 9, 12][L - 1]), k = r.int(2, [4, 7, 9][L - 1]);
      const dino = r.pick(DINOS);
      const ask = L === 3 && r() < 0.5;
      if (ask) {
        return {
          text: `A grown-up ${dino} eats ${base * k} ferns. That's ${k} times as many as a baby eats. How many does the baby eat?`,
          fields: [int(base, 'Baby eats')],
          hints: [`${k} times as many means the big number is ${k} groups of the baby's number.`, { text: `${base * k} split into ${k} equal parts.`, visual: { kind: 'groups', groups: k, each: base, extra: 0 } }, `${base * k} ÷ ${k} = ${base}.`],
          explain: () => `Think: ${k} × ? = ${base * k}.`, answerText: `${base * k} ÷ ${k} = ${base}`,
        };
      }
      return {
        text: `A baby ${dino} eats ${base} ferns. A grown-up eats ${k} times as many. How many ferns does the grown-up eat?`,
        fields: [int(base * k, 'Grown-up eats')],
        hints: [`${k} times as many means ${k} groups of ${base}.`, { text: `${k} rows of ${base}.`, visual: { kind: 'array', rows: k, cols: base } }, `${k} × ${base} = ${base * k}.`],
        explain: (g) => (g.a === base + k ? `That's ${base} + ${k}. "Times as many" means multiply.` : `Multiply: ${k} × ${base}.`),
        answerText: `${k} × ${base} = ${base * k}`,
      };
    },
  },
  {
    id: 'factors', name: 'Factor pairs', family: 'multiplication',
    gen(r, L) {
      const a = r.int(2, [5, 9, 12][L - 1]), b = r.int(2, [6, 9, 12][L - 1]);
      const n = a * b;
      return {
        text: `${a} × ? = ${n}`, speak: `${a} times what number equals ${n}?`,
        fields: [int(b)],
        hints: [`A factor pair is two numbers that multiply to make ${n}. Count by ${a}s up to ${n}.`, { text: `${n} in rows of ${a}. How many in each row?`, visual: { kind: 'array', rows: a, cols: b } }, `${a} × ${b} = ${n}, so the missing factor is ${b}.`],
        explain: (g) => `${a} × ${g.a} = ${a * g.a}. We need ${n}.`, answerText: `${a} × ${b} = ${n}`,
      };
    },
  },
  {
    id: 'multiples', name: 'Multiples', family: 'multiplication',
    gen(r, L) {
      const k = r.int(3, [6, 9, 12][L - 1]);
      const yes = r() < 0.5;
      const n = yes ? k * r.int(3, 10) : k * r.int(3, 9) + r.int(1, k - 1);
      return {
        text: `Is ${n} a multiple of ${k}?`, choices: ['Yes', 'No'], correct: yes ? 0 : 1,
        hints: [`A multiple of ${k} is what you land on when you count by ${k}s.`, { text: `Count by ${k}s.`, visual: { kind: 'skip', step: k, to: Math.ceil((n + 1) / k) * k, mark: n } }, yes ? `${k} × ${n / k} = ${n}, so yes!` : `${k} × ${Math.floor(n / k)} = ${Math.floor(n / k) * k} and ${k} × ${Math.floor(n / k) + 1} = ${(Math.floor(n / k) + 1) * k}. ${n} is in between, so no.`],
        explain: () => `Count by ${k}s and see if you land on ${n}.`, answerText: yes ? `Yes: ${k} × ${n / k} = ${n}` : `No: it's between ${Math.floor(n / k) * k} and ${(Math.floor(n / k) + 1) * k}`,
      };
    },
  },
  {
    id: 'prime', name: 'Prime or composite', family: 'multiplication',
    gen(r, L) {
      const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
      const max = [20, 50, 100][L - 1];
      const isPrime = r() < 0.5;
      let n;
      if (isPrime) n = r.pick(primes.filter((p) => p <= max));
      else { do { n = r.int(4, max); } while (primes.includes(n)); }
      let f = 2; while (!isPrime && n % f) f++;
      return {
        text: `Is ${n} prime or composite?`, choices: ['Prime', 'Composite'], correct: isPrime ? 0 : 1,
        hints: ['A prime number has exactly two factors: 1 and itself. A composite number has more.', { text: `Try to split ${n} into equal rows.`, visual: isPrime ? { kind: 'array', rows: 1, cols: Math.min(n, 24) } : { kind: 'array', rows: f, cols: n / f } }, isPrime ? `${n} can only be 1 × ${n}. It's prime!` : `${f} × ${n / f} = ${n}, so ${n} is composite.`],
        explain: () => (isPrime ? `Can you find two numbers (not 1) that multiply to ${n}? If not, it's prime.` : `Try dividing ${n} by ${f}.`),
        answerText: isPrime ? `${n} is prime` : `${n} = ${f} × ${n / f}, composite`,
      };
    },
  },
  {
    id: 'patterns', name: 'Number patterns', family: 'patterns',
    gen(r, L) {
      const start = r.int(1, [10, 20, 50][L - 1]), step = r.int(2, [5, 9, 25][L - 1]);
      const mult = L === 3 && r() < 0.4;
      const seq = [start];
      for (let i = 1; i < 5; i++) seq.push(mult ? seq[i - 1] * 2 : seq[i - 1] + step);
      const ans = seq.pop();
      return {
        text: `${mult ? 'Double' : `Add ${step}`} each time: ${seq.join(', ')}, ?`, speak: `The rule is ${mult ? 'double' : `add ${step}`}. ${seq.join(', ')}. What comes next?`,
        fields: [int(ans)],
        hints: [`Use the rule on the last number, ${seq[seq.length - 1]}.`, { text: 'Follow the jumps.', visual: { kind: 'jumps', seq: [...seq, '?'] } }, `${seq[seq.length - 1]} ${mult ? '× 2' : `+ ${step}`} = ${ans}.`],
        explain: () => `Apply the rule to ${seq[seq.length - 1]}.`, answerText: `${ans}`,
      };
    },
  },
  {
    id: 'two_step', name: 'Two-step problems', family: 'word',
    gen(r, L) {
      const bags = r.int(2, [4, 6, 9][L - 1]), each = r.int(3, [6, 9, 12][L - 1]);
      const give = r.int(1, bags * each - 1);
      const thing = r.pick(THINGS);
      const ans = bags * each - give;
      return {
        text: `You find ${bags} bags with ${each} ${thing} in each. You give ${give} to the museum. How many ${thing} do you have left?`,
        fields: [int(ans)],
        hints: ['First find how many in all, then take away what you gave.', { text: `${bags} bags of ${each}.`, visual: { kind: 'array', rows: bags, cols: each } }, `${bags} × ${each} = ${bags * each}. ${bags * each} − ${give} = ${ans}.`],
        explain: (g) => (g.a === bags * each ? 'That is how many in all. Now take away the ones you gave!' : `Step 1: ${bags} × ${each}. Step 2: subtract ${give}.`),
        answerText: `${bags} × ${each} − ${give} = ${ans}`,
      };
    },
  },
  // ---------------------------------------------------------------- Numbers and operations in base ten
  {
    id: 'place_value', name: 'Place value', family: 'place',
    gen(r, L) {
      const digits = [4, 5, 6][L - 1];
      let n = r.int(10 ** (digits - 1), 10 ** digits - 1);
      const s = String(n).split('');
      const pos = r.int(0, digits - 2);
      if (s[pos] === '0') { s[pos] = String(r.int(1, 9)); n = Number(s.join('')); }
      const d = Number(s[pos]), place = digits - pos;
      const value = d * 10 ** (place - 1);
      return {
        text: `What is the value of the ${d} in ${fmt(n)}?`,
        fields: [int(value)],
        hints: [`Which place is the ${d} in? Count from the right: ones, tens, hundreds...`, { text: 'Read the place-value chart.', visual: { kind: 'place', digits: s.join(''), highlight: pos } }, `The ${d} is in the ${ORD[place]} place, so it's worth ${d} × ${fmt(10 ** (place - 1))} = ${fmt(value)}.`],
        explain: (g) => (g.a === d ? `That's the digit. What is it worth in the ${ORD[place]} place?` : `The ${d} is in the ${ORD[place]} place.`),
        answerText: `${fmt(value)}`,
      };
    },
  },
  {
    id: 'compare_big', name: 'Comparing big numbers', family: 'place',
    gen(r, L) {
      const digits = [4, 5, 6][L - 1];
      const a = r.int(10 ** (digits - 1), 10 ** digits - 1);
      let b = a;
      if (r() > 0.12) {
        const s = String(a).split('');
        const i = r.int(1, digits - 1);
        s[i] = String((Number(s[i]) + r.int(1, 9)) % 10);
        b = Number(s.join(''));
      }
      const c = cmpIndex(a, b);
      return {
        text: `${fmt(a)}  ?  ${fmt(b)}`, speak: `Compare ${fmt(a)} and ${fmt(b)}. Less than, equal, or greater than?`,
        choices: cmpChoices, correct: c,
        hints: ['Line up the digits. Compare from the left until two digits are different.', { text: 'Find the first place where they differ.', visual: { kind: 'place', digits: String(a), compare: String(b) } }, `${fmt(a)} ${cmpWord[c]} ${fmt(b)}.`],
        explain: () => 'Compare digit by digit, starting from the left.', answerText: `${fmt(a)} ${cmpChoices[c]} ${fmt(b)}`,
      };
    },
  },
  {
    id: 'rounding', name: 'Rounding', family: 'place',
    gen(r, L) {
      const to = [10, 100, 1000][L - 1];
      const n = r.int(to + 1, to * 99);
      const ans = Math.round(n / to) * to;
      const lo = Math.floor(n / to) * to, hi = lo + to;
      return {
        text: `Round ${fmt(n)} to the nearest ${fmt(to)}.`,
        fields: [int(ans)],
        hints: [`Is ${fmt(n)} closer to ${fmt(lo)} or ${fmt(hi)}?`, { text: 'Where does it sit on the number line?', visual: { kind: 'line', from: lo, to: hi, mark: n } }, `${fmt(n)} is ${n - lo < hi - n ? 'closer to ' + fmt(lo) : n - lo === hi - n ? 'right in the middle, so it rounds up to ' + fmt(hi) : 'closer to ' + fmt(hi)}. It rounds to ${fmt(ans)}.`],
        explain: () => `Look at the digit to the right of the ${fmt(to)}s place. 5 or more rounds up.`, answerText: `${fmt(ans)}`,
      };
    },
  },
  {
    id: 'add_big', name: 'Adding big numbers', family: 'addsub',
    gen(r, L) {
      const digits = [3, 4, 5][L - 1];
      const a = r.int(10 ** (digits - 1), 10 ** digits / 2), b = r.int(10 ** (digits - 1), 10 ** digits / 2);
      return {
        text: `${fmt(a)} + ${fmt(b)} = ?`, speak: `${fmt(a)} plus ${fmt(b)}.`,
        fields: [int(a + b)],
        hints: ['Add the ones first, then tens, then hundreds. Carry when a place makes 10 or more.', { text: 'Line up the places.', visual: { kind: 'column', a, b, op: '+' } }, `${fmt(a)} + ${fmt(b)} = ${fmt(a + b)}.`],
        explain: (g) => (Math.abs(g.a - (a + b)) % 10 === 0 || Math.abs(g.a - (a + b)) % 100 === 0 ? 'So close! Did you carry when a place made 10 or more?' : 'Line up the digits and add one place at a time.'),
        answerText: `${fmt(a + b)}`,
      };
    },
  },
  {
    id: 'sub_big', name: 'Subtracting big numbers', family: 'addsub',
    gen(r, L) {
      const digits = [3, 4, 5][L - 1];
      const a = r.int(10 ** (digits - 1) * 2, 10 ** digits - 1), b = r.int(10 ** (digits - 1), a - 1);
      return {
        text: `${fmt(a)} − ${fmt(b)} = ?`, speak: `${fmt(a)} minus ${fmt(b)}.`,
        fields: [int(a - b)],
        hints: ['Subtract the ones first. If the top digit is smaller, regroup from the next place.', { text: 'Line up the places.', visual: { kind: 'column', a, b, op: '−' } }, `${fmt(a)} − ${fmt(b)} = ${fmt(a - b)}. Check: ${fmt(a - b)} + ${fmt(b)} = ${fmt(a)}.`],
        explain: () => 'Check by adding your answer back to the number you took away.', answerText: `${fmt(a - b)}`,
      };
    },
  },
  {
    id: 'mult_1digit', name: 'Multiply by one digit', family: 'multiplication',
    gen(r, L) {
      const a = r.int([12, 102, 1002][L - 1], [99, 999, 4999][L - 1]), b = r.int(2, 9);
      const tens = a - (a % 10), ones = a % 10;
      return {
        text: `${fmt(a)} × ${b} = ?`, speak: `${fmt(a)} times ${b}.`,
        fields: [int(a * b)],
        hints: [`Break ${fmt(a)} into parts, multiply each by ${b}, then add.`, { text: 'Area model: one part at a time.', visual: { kind: 'area', parts: String(a).split('').map((d, i, s) => Number(d) * 10 ** (s.length - 1 - i)).filter(Boolean), by: b } }, `${fmt(tens)} × ${b} = ${fmt(tens * b)} and ${ones} × ${b} = ${ones * b}. Together: ${fmt(a * b)}.`],
        explain: () => 'Multiply each place, then add the parts together.', answerText: `${fmt(a * b)}`,
      };
    },
  },
  {
    id: 'mult_2x2', name: 'Two-digit times two-digit', family: 'multiplication',
    gen(r, L) {
      const a = r.int(11, [19, 39, 99][L - 1]), b = r.int(11, [15, 29, 99][L - 1]);
      const at = a - (a % 10), ao = a % 10;
      return {
        text: `${a} × ${b} = ?`, speak: `${a} times ${b}.`,
        fields: [int(a * b)],
        hints: [`Split ${a} into ${at} + ${ao}. Multiply each part by ${b}.`, { text: 'Area model.', visual: { kind: 'area', parts: [at, ao].filter(Boolean), by: b } }, `${at} × ${b} = ${at * b}. ${ao} × ${b} = ${ao * b}. ${at * b} + ${ao * b} = ${fmt(a * b)}.`],
        explain: () => 'Split one number into tens and ones, multiply both parts, then add.', answerText: `${fmt(a * b)}`,
      };
    },
  },
  {
    id: 'div_long', name: 'Bigger division', family: 'division',
    gen(r, L, ctx) {
      const d = r.int(2, Math.min(ctx?.maxGroups ?? 9, 9));
      const q = r.int([11, 21, 101][L - 1], [24, 99, 999][L - 1]);
      const rem = L === 1 ? 0 : r.int(0, d - 1);
      const n = d * q + rem;
      const feed = ctx?.theme === 'feeding';
      const fields = rem || L > 1 ? [{ key: 'q', value: q, label: feed ? 'Each baby gets' : 'Each group' }, { key: 'r', value: rem, label: feed ? 'Left for Pebble' : 'Left over' }] : [int(q, feed ? 'Each baby gets' : undefined)];
      return {
        text: feed ? `A big delivery! Share ${fmt(n)} berries fairly with ${d} babies.` : `${fmt(n)} ÷ ${d} = ?${fields.length > 1 ? ' with ? left over' : ''}`,
        speak: feed ? `Share ${fmt(n)} berries fairly with ${d} babies. How many each${fields.length > 1 ? ', and how many left over' : ''}?` : `${fmt(n)} divided by ${d}.`,
        fields, groups: d, total: n,
        hints: [`Split ${fmt(n)} into friendly parts that ${d} goes into, like tens.`, { text: 'Share the big parts first.', visual: { kind: 'groups', groups: d, each: Math.min(q, 12), extra: rem, note: q > 12 ? `${q} each` : null } }, `${d} × ${q} = ${fmt(d * q)}${rem ? ` and ${fmt(n)} − ${fmt(d * q)} = ${rem} left over` : ''}. So the answer is ${q}${rem ? ` R ${rem}` : ''}.`],
        explain: (g) => (g.r !== undefined && g.r >= d ? `Leftovers must be fewer than ${d}.` : `Check: ${g.q ?? g.a} × ${d} = ${(g.q ?? g.a) * d}.`),
        answerText: `${fmt(n)} ÷ ${d} = ${q}${rem ? ' R ' + rem : ''}`,
      };
    },
  },
  {
    id: 'mult_10s', name: 'Times tens and hundreds', family: 'multiplication',
    gen(r, L) {
      const a = r.int(2, 9), b = r.int(2, 9);
      const za = [1, 1, 2][L - 1], zb = [0, 1, 1][L - 1];
      const A = a * 10 ** za, B = b * 10 ** zb;
      return {
        text: `${fmt(A)} × ${fmt(B)} = ?`, speak: `${fmt(A)} times ${fmt(B)}.`,
        fields: [int(A * B)],
        hints: [`Multiply ${a} × ${b} first, then think about the zeros.`, { text: `${fmt(A)} is ${a} ${za === 1 ? 'tens' : 'hundreds'}.`, visual: { kind: 'array', rows: a, cols: b } }, `${a} × ${b} = ${a * b}. Add ${za + zb} zero${za + zb > 1 ? 's' : ''}: ${fmt(A * B)}.`],
        explain: () => `Start with ${a} × ${b}, then count the zeros.`, answerText: `${fmt(A * B)}`,
      };
    },
  },
  // ---------------------------------------------------------------- Fractions
  {
    id: 'equiv_frac', name: 'Equal fractions', family: 'fractions',
    gen(r, L) {
      const d = r.pick([[2, 3, 4], [2, 3, 4, 5, 6], [3, 4, 5, 6, 8, 10]][L - 1]);
      const n = r.int(1, d - 1), k = r.int(2, [3, 4, 6][L - 1]);
      return {
        text: `${n}/${d} = ?/${d * k}`, speak: `${fracWords(n, d)} equals how many ${FR[d * k] ? FR[d * k] + 's' : 'parts out of ' + d * k}?`,
        fields: [int(n * k, undefined, { suffix: `/${d * k}` })],
        hints: [`${d} × ${k} = ${d * k}. Do the same to the top number.`, { text: 'Same amount, cut into more pieces.', visual: { kind: 'bars', fracs: [[n, d], [n * k, d * k]] } }, `${n}/${d} = ${n} × ${k} / ${d} × ${k} = ${n * k}/${d * k}.`],
        explain: () => `Multiply the top and bottom by the same number (${k}).`, answerText: `${n}/${d} = ${n * k}/${d * k}`,
      };
    },
  },
  {
    id: 'compare_frac', name: 'Comparing fractions', family: 'fractions',
    gen(r, L) {
      let a, b, c, d;
      if (L === 1) { b = d = r.int(3, 10); a = r.int(1, b - 1); c = r.int(1, d - 1); }
      else if (L === 2) { a = c = r.int(1, 4); b = r.int(a + 1, 10); d = r.int(a + 1, 10); }
      else { b = r.pick([3, 4, 5, 6, 8]); d = r.pick([2, 3, 4, 6, 8, 10, 12].filter((x) => x !== b)); a = r.int(1, b - 1); c = r.int(1, d - 1); }
      const ci = cmpIndex(a / b, c / d);
      return {
        text: `${a}/${b}  ?  ${c}/${d}`, speak: `Compare ${fracWords(a, b)} and ${fracWords(c, d)}.`,
        choices: cmpChoices, correct: ci,
        hints: [L === 1 ? 'Same size pieces: more pieces is more.' : L === 2 ? 'Same number of pieces: bigger pieces win. Fewer cuts make bigger pieces!' : 'Compare each one to 1/2, or make the bottoms the same.', { text: 'See the bars.', visual: { kind: 'bars', fracs: [[a, b], [c, d]] } }, `${a}/${b} ${cmpWord[ci]} ${c}/${d}.`],
        explain: () => 'Look at the bars: which one is filled more?', answerText: `${a}/${b} ${cmpChoices[ci]} ${c}/${d}`,
      };
    },
  },
  {
    id: 'add_frac', name: 'Adding fractions', family: 'fractions',
    gen(r, L) {
      const d = r.int(L === 1 ? 4 : 5, [8, 10, 12][L - 1]);
      const a = r.int(1, d - 2), b = r.int(1, d - a - (L === 3 ? 0 : 1));
      return {
        text: `${a}/${d} + ${b}/${d} = ?/${d}`, speak: `${fracWords(a, d)} plus ${fracWords(b, d)}.`,
        fields: [int(a + b, undefined, { suffix: `/${d}` })],
        hints: ['When the bottoms match, add the tops. The bottom stays the same.', { text: 'Put the pieces together.', visual: { kind: 'bars', fracs: [[a, d], [b, d], [a + b, d]] } }, `${a} + ${b} = ${a + b}, so ${a}/${d} + ${b}/${d} = ${a + b}/${d}.`],
        explain: (g) => (g.a === a + b + d ? 'Only add the tops. The size of the pieces does not change.' : `Add the tops: ${a} + ${b}.`), answerText: `${a + b}/${d}`,
      };
    },
  },
  {
    id: 'sub_frac', name: 'Taking away fractions', family: 'fractions',
    gen(r, L) {
      const d = r.int(4, [8, 10, 12][L - 1]);
      const a = r.int(2, d), b = r.int(1, a - 1);
      return {
        text: `${a}/${d} − ${b}/${d} = ?/${d}`, speak: `${fracWords(a, d)} minus ${fracWords(b, d)}.`,
        fields: [int(a - b, undefined, { suffix: `/${d}` })],
        hints: ['Same bottoms: subtract the tops.', { text: 'Take pieces away.', visual: { kind: 'bars', fracs: [[a, d], [a - b, d]] } }, `${a} − ${b} = ${a - b}, so the answer is ${a - b}/${d}.`],
        explain: () => `Subtract the tops: ${a} − ${b}.`, answerText: `${a - b}/${d}`,
      };
    },
  },
  {
    id: 'mixed', name: 'Mixed numbers', family: 'fractions',
    gen(r, L) {
      const d = r.int(2, [4, 6, 8][L - 1]), w = r.int(1, [2, 3, 5][L - 1]), n = r.int(1, d - 1);
      const top = w * d + n;
      return {
        text: `${top}/${d} = ? and ?/${d}`, speak: `Write ${fracWords(top, d)} as a mixed number.`,
        fields: [{ key: 'w', value: w, label: 'Wholes' }, { key: 'n', value: n, label: 'Parts', suffix: `/${d}` }],
        hints: [`Every ${d} pieces make one whole. How many wholes can ${top} pieces make?`, { text: `Groups of ${d}.`, visual: { kind: 'groups', groups: w, each: d, extra: n, wholes: true } }, `${top} ÷ ${d} = ${w} with ${n} left over: ${w} and ${n}/${d}.`],
        explain: () => `How many groups of ${d} fit in ${top}?`, answerText: `${w} ${n}/${d}`,
      };
    },
  },
  {
    id: 'frac_whole', name: 'Fraction times a whole number', family: 'fractions',
    gen(r, L) {
      const d = r.int(3, [5, 8, 10][L - 1]), n = r.int(1, d - 1), k = r.int(2, [3, 5, 6][L - 1]);
      return {
        text: `${k} × ${n}/${d} = ?/${d}`, speak: `${k} times ${fracWords(n, d)}.`,
        fields: [int(k * n, undefined, { suffix: `/${d}` })],
        hints: [`${k} × ${n}/${d} means ${k} groups of ${n}/${d}.`, { text: `${k} groups of ${n} ${FR[d] || 'part'}${n > 1 ? 's' : ''}.`, visual: { kind: 'bars', fracs: Array.from({ length: Math.min(k, 4) }, () => [n, d]) } }, `${k} × ${n} = ${k * n}, so it's ${k * n}/${d}.`],
        explain: () => `Multiply the top by ${k}. The bottom stays ${d}.`, answerText: `${k * n}/${d}`,
      };
    },
  },
  {
    id: 'decimals', name: 'Tenths and hundredths', family: 'decimals',
    gen(r, L) {
      if (L === 1) {
        const n = r.int(1, 9);
        return {
          text: `${n}/10 = ?`, speak: `Write ${fracWords(n, 10)} as a decimal.`,
          fields: [int(n / 10, undefined, { decimal: true })],
          hints: ['Tenths go in the first place after the decimal point.', { text: 'Ten equal parts.', visual: { kind: 'bars', fracs: [[n, 10]] } }, `${n}/10 = 0.${n}.`],
          explain: () => `${n} tenths is written 0.${n}.`, answerText: `0.${n}`,
        };
      }
      const n = r.int(L === 2 ? 11 : 1, 99);
      const asDec = r() < 0.5;
      const dec = (n / 100).toFixed(2);
      return asDec ? {
        text: `${n}/100 = ?`, speak: `Write ${fracWords(n, 100)} as a decimal.`,
        fields: [int(n / 100, undefined, { decimal: true })],
        hints: ['Hundredths use two places after the decimal point.', { text: 'A hundred grid.', visual: { kind: 'grid100', n } }, `${n}/100 = ${dec}.`],
        explain: () => `Hundredths fill two places: ${dec}.`, answerText: dec,
      } : {
        text: `${dec} = ?/100`, speak: `${dec} is how many hundredths?`,
        fields: [int(n, undefined, { suffix: '/100' })],
        hints: ['Read the digits after the point as hundredths.', { text: 'A hundred grid.', visual: { kind: 'grid100', n } }, `${dec} = ${n}/100.`],
        explain: () => `The two digits after the point tell how many hundredths: ${n}.`, answerText: `${n}/100`,
      };
    },
  },
  {
    id: 'compare_dec', name: 'Comparing decimals', family: 'decimals',
    gen(r, L) {
      let a = r.int(1, 99) / 100, b = r.int(1, 99) / 100;
      if (L === 1) { a = r.int(1, 9) / 10; b = r.int(1, 9) / 10; }
      if (L === 3 && r() < 0.6) { a = r.int(1, 9) / 10; b = Math.round((a + (r.sign() * r.int(1, 9)) / 100) * 100) / 100; }
      const fa = L === 1 ? a.toFixed(1) : String(a), fb = L === 1 ? b.toFixed(1) : String(b);
      const c = cmpIndex(a, b);
      return {
        text: `${fa}  ?  ${fb}`, speak: `Compare ${fa} and ${fb}.`,
        choices: cmpChoices, correct: c,
        hints: ['Compare tenths first, then hundredths. 0.5 is the same as 0.50!', { text: 'Shade them.', visual: { kind: 'grid100pair', a: Math.round(a * 100), b: Math.round(b * 100) } }, `${fa} ${cmpWord[c]} ${fb}.`],
        explain: () => 'Write both with two places (like 0.50 and 0.45) and compare.', answerText: `${fa} ${cmpChoices[c]} ${fb}`,
      };
    },
  },
  // ---------------------------------------------------------------- Measurement and data
  {
    id: 'convert', name: 'Measurement', family: 'measure',
    gen(r, L) {
      const units = [
        ['meters', 'centimeters', 100], ['kilometers', 'meters', 1000], ['kilograms', 'grams', 1000], ['hours', 'minutes', 60],
        ['minutes', 'seconds', 60], ['feet', 'inches', 12], ['yards', 'feet', 3], ['pounds', 'ounces', 16], ['days', 'hours', 24],
      ];
      const [big, small, k] = r.pick(L === 1 ? units.filter((u) => [100, 1000, 12, 3].includes(u[2])) : units);
      const n = r.int(2, [5, 9, 12][L - 1]);
      const extra = L === 3 ? r.int(1, k - 1) : 0;
      const ans = n * k + extra;
      return {
        text: extra ? `${n} ${big} and ${extra} ${small} = ? ${small}` : `${n} ${big} = ? ${small}`,
        fields: [int(ans, undefined, { suffix: ` ${small}` })],
        hints: [`1 ${SINGULAR[big]} = ${fmt(k)} ${small}.`, { text: `${n} groups of ${fmt(k)}.`, visual: { kind: 'table', rows: [[1, k], [2, 2 * k], [n, '?']], heads: [big, small] } }, `${n} × ${fmt(k)} = ${fmt(n * k)}${extra ? ` plus ${extra} more = ${fmt(ans)}` : ''}.`],
        explain: (g) => (g.a === n + k || g.a < n * k / 2 ? `Big units to small units: there will be MORE ${small}. Multiply!` : `Multiply ${n} by ${fmt(k)}${extra ? `, then add ${extra}` : ''}.`),
        answerText: `${fmt(ans)} ${small}`,
      };
    },
  },
  {
    id: 'area_perimeter', name: 'Area and perimeter', family: 'measure',
    gen(r, L) {
      const w = r.int(2, [6, 9, 12][L - 1]), h = r.int(2, [5, 8, 10][L - 1]);
      const mode = L === 1 ? 'area' : L === 2 ? r.pick(['area', 'perimeter']) : r.pick(['perimeter', 'missing']);
      if (mode === 'area') return {
        text: `A dig square is ${w} m long and ${h} m wide. What is its area?`, fields: [int(w * h, undefined, { suffix: ' sq m' })],
        hints: ['Area is how many unit squares cover it: length × width.', { text: 'Count the squares.', visual: { kind: 'rect', w, h, grid: true } }, `${w} × ${h} = ${w * h} square meters.`],
        explain: (g) => (g.a === 2 * (w + h) ? "That's the perimeter (the edge). Area covers the inside: multiply." : `Multiply ${w} × ${h}.`), answerText: `${w * h} sq m`,
      };
      if (mode === 'perimeter') return {
        text: `A pen is ${w} m long and ${h} m wide. How much fence goes all the way around?`, fields: [int(2 * (w + h), undefined, { suffix: ' m' })],
        hints: ['Perimeter is the distance all the way around. Add all four sides.', { text: 'Walk around the edge.', visual: { kind: 'rect', w, h } }, `${w} + ${h} + ${w} + ${h} = ${2 * (w + h)} m.`],
        explain: (g) => (g.a === w * h ? "That's the area (the inside). Perimeter is around the edge: add the sides." : 'Add all four sides.'), answerText: `${2 * (w + h)} m`,
      };
      return {
        text: `A rectangle has an area of ${w * h} sq m. One side is ${w} m. How long is the other side?`, fields: [int(h, undefined, { suffix: ' m' })],
        hints: [`${w} × ? = ${w * h}`, { text: 'Rows of squares.', visual: { kind: 'rect', w, h: '?', grid: false } }, `${w * h} ÷ ${w} = ${h} m.`],
        explain: () => `Divide the area by ${w}.`, answerText: `${h} m`,
      };
    },
  },
  {
    id: 'angles', name: 'Angles', family: 'measure',
    gen(r, L) {
      if (L === 1) {
        const turns = r.pick([[90, 'a quarter turn'], [180, 'a half turn'], [360, 'a full turn']]);
        return {
          text: `How many degrees is ${turns[1]}?`, fields: [int(turns[0], undefined, { suffix: '°' })],
          hints: ['A full turn all the way around is 360°.', { text: 'See the turn.', visual: { kind: 'angle', deg: turns[0] } }, `${turns[1]} is ${turns[0]}°.`],
          explain: () => 'A full circle is 360°. A quarter of that is 90°.', answerText: `${turns[0]}°`,
        };
      }
      const a = r.int(2, 8) * 5, b = r.int(2, 10) * 5;
      if (L === 2) return {
        text: `Two angles side by side: ${a}° and ${b}°. How big is the whole angle?`, fields: [int(a + b, undefined, { suffix: '°' })],
        hints: ['Angles side by side add up.', { text: 'Two parts make the whole.', visual: { kind: 'angle', deg: a + b, split: a } }, `${a}° + ${b}° = ${a + b}°.`],
        explain: () => 'Add the two parts.', answerText: `${a + b}°`,
      };
      const whole = r.pick([90, 180]), part = r.int(3, whole / 5 - 3) * 5;
      return {
        text: `A ${whole === 90 ? 'right angle (90°)' : 'straight angle (180°)'} is split in two. One part is ${part}°. How big is the other part?`,
        fields: [int(whole - part, undefined, { suffix: '°' })],
        hints: ['The parts add up to the whole angle.', { text: 'Split angle.', visual: { kind: 'angle', deg: whole, split: part } }, `${whole}° − ${part}° = ${whole - part}°.`],
        explain: () => `Subtract: ${whole} − ${part}.`, answerText: `${whole - part}°`,
      };
    },
  },
  {
    id: 'elapsed_time', name: 'Time', family: 'measure',
    gen(r, L) {
      const h = r.int(1, 11), m = r.int(0, 11) * 5;
      const dur = L === 1 ? r.int(1, 6) * 5 : L === 2 ? r.int(3, 11) * 5 : r.int(13, 30) * 5;
      const end = h * 60 + m + dur;
      const t = (mins) => `${((Math.floor(mins / 60) - 1) % 12) + 1}:${String(mins % 60).padStart(2, '0')}`;
      return {
        text: `The herd starts walking at ${t(h * 60 + m)} and stops at ${t(end)}. How many minutes did they walk?`,
        fields: [int(dur, undefined, { suffix: ' min' })],
        hints: ['Count up from the start time to the end time. Jump to the next hour if it helps.', { text: 'Jump along the time line.', visual: { kind: 'timeline', start: h * 60 + m, end } }, `From ${t(h * 60 + m)} to ${t(end)} is ${dur} minutes.`],
        explain: () => 'Count on in 5s from the start time.', answerText: `${dur} minutes`,
      };
    },
  },
];

export const SKILL_BY_ID = Object.fromEntries(SKILLS.map((s) => [s.id, s]));

/** Builds a problem for a skill at a level, with a seeded random source. */
export function makeProblem(id, level, r, ctx) {
  const s = SKILL_BY_ID[id];
  const p = s.gen(r, level, ctx);
  p.skill = id;
  p.level = level;
  p.skillName = s.name;
  return p;
}

/** Checks an answer. given: { key: number } for fields, or { choice: index }. */
export function checkAnswer(p, given) {
  if (p.choices) return given.choice === p.correct;
  return p.fields.every((f) => {
    const v = given[f.key];
    return typeof v === 'number' && Math.abs(v - f.value) < 1e-9;
  });
}

export { gcd };
