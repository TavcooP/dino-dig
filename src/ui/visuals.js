// Picture hints drawn as SVG: groups, arrays, number lines, place value, fraction bars, area
// models, rectangles, angles and time lines. Colors are paired with shapes and labels, so nothing
// depends on color alone.
const NS = 'http://www.w3.org/2000/svg';
const INK = '#2d2a26', AMBER = '#e89a2c', BERRY = '#c2413b', LEAF = '#5f9a45', PAPER = '#fbf6ea', SKY = '#4d86b8';
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : n);

function svg(w, h, body) {
  return `<svg xmlns="${NS}" viewBox="0 0 ${w} ${h}" role="img" class="visual">${body}</svg>`;
}
const text = (x, y, s, size = 16, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" fill="${INK}" ${extra}>${s}</text>`;

const renderers = {
  groups({ groups, each, extra = 0, wholes, note }) {
    const cols = Math.min(groups, 5), rows = Math.ceil(groups / cols);
    const per = Math.ceil(Math.sqrt(each));
    const cell = Math.max(64, per * 14 + 18);
    const W = cols * (cell + 10) + (extra ? 90 : 0) + 10, H = rows * (cell + 10) + 10 + (note ? 20 : 0);
    let b = '';
    for (let g = 0; g < groups; g++) {
      const gx = 10 + (g % cols) * (cell + 10), gy = 10 + Math.floor(g / cols) * (cell + 10);
      b += wholes
        ? `<rect x="${gx}" y="${gy}" width="${cell}" height="${cell}" rx="10" fill="#fff" stroke="${AMBER}" stroke-width="3"/>`
        : `<ellipse cx="${gx + cell / 2}" cy="${gy + cell / 2}" rx="${cell / 2}" ry="${cell / 2}" fill="#fff" stroke="${LEAF}" stroke-width="3"/>`;
      for (let i = 0; i < each; i++) {
        const x = gx + 9 + (i % per) * 14 + (cell - per * 14) / 2, y = gy + 9 + Math.floor(i / per) * 14 + (cell - per * 14) / 2;
        b += `<circle cx="${x + 5}" cy="${y + 5}" r="5.5" fill="${BERRY}"/>`;
      }
    }
    if (extra) {
      const ex = W - 82;
      b += `<rect x="${ex}" y="10" width="72" height="${Math.max(64, Math.ceil(extra / 3) * 16 + 30)}" rx="10" fill="#fff4dc" stroke="${AMBER}" stroke-width="3" stroke-dasharray="6 4"/>`;
      for (let i = 0; i < extra; i++) b += `<rect x="${ex + 12 + (i % 3) * 18}" y="${18 + Math.floor(i / 3) * 16}" width="11" height="11" fill="${AMBER}" transform="rotate(45 ${ex + 17.5 + (i % 3) * 18} ${23.5 + Math.floor(i / 3) * 16})"/>`;
      b += text(ex + 36, Math.max(64, Math.ceil(extra / 3) * 16 + 30) + 4, 'left over', 12);
    }
    if (note) b += text(W / 2, H - 6, note, 14);
    return svg(W, H + (extra ? 14 : 0), b);
  },
  array({ rows, cols }) {
    const s = Math.min(22, 260 / Math.max(rows, cols));
    const W = cols * s + 50, H = rows * s + 30;
    let b = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) b += `<circle cx="${40 + c * s + s / 2}" cy="${10 + r * s + s / 2}" r="${s * 0.36}" fill="${(r % 2) ? AMBER : SKY}"/>`;
    for (let r = 0; r < rows; r++) b += text(16, 10 + r * s + s / 2 + 5, r + 1, 11);
    b += text(40 + (cols * s) / 2, H - 4, `${rows} rows of ${cols}`, 13);
    return svg(W, H, b);
  },
  skip({ step, to, mark }) {
    const n = Math.round(to / step);
    const W = 340, H = 70, x = (v) => 15 + (v / to) * (W - 30);
    let b = `<line x1="15" y1="35" x2="${W - 15}" y2="35" stroke="${INK}" stroke-width="2"/>`;
    for (let i = 0; i <= n; i++) {
      const v = i * step;
      b += `<line x1="${x(v)}" y1="28" x2="${x(v)}" y2="42" stroke="${INK}" stroke-width="2"/>` + text(x(v), 60, v, 11);
      if (i) b += `<path d="M${x(v - step)},30 Q${x(v - step / 2)},6 ${x(v)},30" fill="none" stroke="${SKY}" stroke-width="2"/>`;
    }
    b += `<path d="M${x(mark)},8 l-6,-8 h12 z" fill="${BERRY}" transform="translate(0 16)"/>` + text(x(mark), 12, `${mark}?`, 12, `fill="${BERRY}"`);
    return svg(W, H, b);
  },
  jumps({ seq }) {
    const W = Math.max(300, seq.length * 64), H = 70;
    let b = '';
    seq.forEach((v, i) => {
      const x = 32 + i * 60;
      b += `<rect x="${x - 24}" y="30" width="48" height="30" rx="8" fill="${v === '?' ? '#fff4dc' : '#fff'}" stroke="${v === '?' ? AMBER : INK}" stroke-width="2"/>` + text(x, 51, fmt(v), 15);
      if (i) b += `<path d="M${x - 50},28 Q${x - 30},4 ${x - 10},28" fill="none" stroke="${SKY}" stroke-width="2" marker-end="url(#ar)"/>`;
    });
    return svg(W, H, `<defs><marker id="ar" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="${SKY}"/></marker></defs>` + b);
  },
  place({ digits, highlight = -1, compare }) {
    const names = ['hundred thousands', 'ten thousands', 'thousands', 'hundreds', 'tens', 'ones'];
    const n = digits.length, cw = 54, W = n * cw + 20, H = compare ? 120 : 86;
    let b = '';
    let diff = -1;
    if (compare) for (let i = 0; i < n; i++) if (digits[i] !== compare[i]) { diff = i; break; }
    for (let i = 0; i < n; i++) {
      const x = 10 + i * cw, hl = i === highlight || i === diff;
      b += `<rect x="${x}" y="30" width="${cw - 4}" height="40" rx="6" fill="${hl ? '#fff4dc' : '#fff'}" stroke="${hl ? AMBER : INK}" stroke-width="${hl ? 3 : 1.5}"/>`;
      b += text(x + cw / 2 - 2, 58, digits[i], 22, 'font-weight="700"');
      b += text(x + cw / 2 - 2, 22, names[6 - n + i].replace(' thousands', 'K').replace('hundreds', 'hund.'), 10);
      if (compare) b += `<rect x="${x}" y="74" width="${cw - 4}" height="40" rx="6" fill="${hl ? '#fff4dc' : '#fff'}" stroke="${hl ? AMBER : INK}" stroke-width="${hl ? 3 : 1.5}"/>` + text(x + cw / 2 - 2, 102, compare[i], 22, 'font-weight="700"');
    }
    return svg(W, H, b);
  },
  line({ from, to, mark }) {
    const W = 340, H = 76, x = (v) => 20 + ((v - from) / (to - from)) * (W - 40);
    const mid = (from + to) / 2;
    let b = `<line x1="20" y1="40" x2="${W - 20}" y2="40" stroke="${INK}" stroke-width="2"/>`;
    for (const v of [from, mid, to]) b += `<line x1="${x(v)}" y1="32" x2="${x(v)}" y2="48" stroke="${INK}" stroke-width="2"/>` + text(x(v), 66, fmt(v), 12);
    b += `<circle cx="${x(mark)}" cy="40" r="7" fill="${BERRY}"/>` + text(x(mark), 22, fmt(mark), 13, `fill="${BERRY}" font-weight="700"`);
    return svg(W, H, b);
  },
  column({ a, b: bb, op }) {
    const sa = fmt(a), sb = fmt(bb), w = Math.max(sa.length, sb.length) * 16 + 40;
    const W = w + 20, H = 100;
    let b = `<text x="${W - 14}" y="32" font-size="24" text-anchor="end" font-family="monospace" fill="${INK}">${sa}</text>`;
    b += `<text x="${W - 14}" y="62" font-size="24" text-anchor="end" font-family="monospace" fill="${INK}">${sb}</text>`;
    b += `<text x="14" y="62" font-size="24" fill="${INK}">${op}</text><line x1="10" y1="72" x2="${W - 8}" y2="72" stroke="${INK}" stroke-width="2.5"/>`;
    b += `<text x="${W - 14}" y="96" font-size="22" text-anchor="end" font-family="monospace" fill="${AMBER}">?</text>`;
    return svg(W, H, b);
  },
  area({ parts, by }) {
    const total = parts.reduce((s, p) => s + p, 0);
    const W = 340, H = 110;
    let x = 30, b = text(14, 62, by, 15, 'font-weight="700"');
    parts.forEach((p, i) => {
      const w = Math.max(46, ((W - 50) * p) / total);
      b += `<rect x="${x}" y="30" width="${w - 4}" height="60" fill="${i % 2 ? '#fff4dc' : '#e8f1fa'}" stroke="${INK}" stroke-width="1.5"/>`;
      b += text(x + w / 2, 22, fmt(p), 13) + text(x + w / 2, 66, fmt(p * by), 14, 'font-weight="700"');
      x += w;
    });
    return svg(W, H, b + text(W / 2, 106, 'add the parts', 12));
  },
  bars({ fracs }) {
    const W = 320, bh = 26, H = fracs.length * (bh + 14) + 10;
    let b = '';
    fracs.forEach(([n, d], i) => {
      const y = 8 + i * (bh + 14), cw = (W - 80) / d;
      for (let k = 0; k < d; k++) b += `<rect x="${10 + k * cw}" y="${y}" width="${cw}" height="${bh}" fill="${k < n ? (i % 2 ? AMBER : SKY) : '#fff'}" stroke="${INK}" stroke-width="1.5"/>`;
      if (n > d) for (let k = d; k < n; k++) b += `<rect x="${10 + (k - d) * cw + 2}" y="${y + 4}" width="${cw - 4}" height="${bh - 8}" fill="${BERRY}" opacity=".5"/>`;
      b += text(W - 34, y + bh - 7, `${n}/${d}`, 16, 'font-weight="700"');
    });
    return svg(W, H, b);
  },
  grid100({ n }) {
    const s = 13, W = 10 * s + 20, H = 10 * s + 20;
    let b = '';
    for (let i = 0; i < 100; i++) b += `<rect x="${10 + (i % 10) * s}" y="${10 + Math.floor(i / 10) * s}" width="${s}" height="${s}" fill="${i < n ? SKY : '#fff'}" stroke="${INK}" stroke-width=".6"/>`;
    return svg(W, H, b);
  },
  grid100pair({ a, b: bb }) {
    const one = (n, ox, col) => { let s = ''; for (let i = 0; i < 100; i++) s += `<rect x="${ox + (i % 10) * 11}" y="${10 + Math.floor(i / 10) * 11}" width="11" height="11" fill="${i < n ? col : '#fff'}" stroke="${INK}" stroke-width=".5"/>`; return s; };
    return svg(260, 140, one(a, 10, SKY) + one(bb, 140, AMBER) + text(65, 136, (a / 100).toString(), 12) + text(195, 136, (bb / 100).toString(), 12));
  },
  table({ rows, heads }) {
    const W = 280, H = (rows.length + 1) * 30 + 10;
    let b = `<rect x="10" y="5" width="${W - 20}" height="${H - 10}" rx="8" fill="#fff" stroke="${INK}"/>`;
    b += text(W / 4 + 5, 26, heads[0], 14, 'font-weight="700"') + text((3 * W) / 4 - 5, 26, heads[1], 14, 'font-weight="700"');
    rows.forEach(([a, c], i) => { b += text(W / 4 + 5, 56 + i * 30, fmt(a), 15) + text((3 * W) / 4 - 5, 56 + i * 30, fmt(c), 15, c === '?' ? `fill="${AMBER}" font-weight="700"` : ''); });
    return svg(W, H, b);
  },
  rect({ w, h, grid }) {
    const hh = typeof h === 'number' ? h : 4;
    const s = Math.min(24, 240 / Math.max(w, hh));
    const W = w * s + 70, H = hh * s + 56;
    let b = `<rect x="40" y="16" width="${w * s}" height="${hh * s}" fill="#e8f1fa" stroke="${INK}" stroke-width="2.5"/>`;
    if (grid) for (let i = 1; i < w; i++) b += `<line x1="${40 + i * s}" y1="16" x2="${40 + i * s}" y2="${16 + hh * s}" stroke="${SKY}" stroke-width="1"/>`;
    if (grid) for (let j = 1; j < hh; j++) b += `<line x1="40" y1="${16 + j * s}" x2="${40 + w * s}" y2="${16 + j * s}" stroke="${SKY}" stroke-width="1"/>`;
    b += text(40 + (w * s) / 2, 16 + hh * s + 22, `${w} m`, 14) + text(20, 16 + (hh * s) / 2 + 5, `${h}${typeof h === 'number' ? ' m' : ''}`, 14);
    return svg(W, H, b);
  },
  angle({ deg, split }) {
    const W = 220, H = deg > 180 ? 210 : deg > 90 ? 130 : 140, cx = 110, cy = deg > 180 ? 105 : H - 16, R = 85;
    const pt = (a) => [cx + Math.cos((-a * Math.PI) / 180) * R, cy + Math.sin((-a * Math.PI) / 180) * R];
    const arc = (a0, a1, r, col) => {
      const [x0, y0] = [cx + Math.cos((-a0 * Math.PI) / 180) * r, cy + Math.sin((-a0 * Math.PI) / 180) * r];
      const [x1, y1] = [cx + Math.cos((-a1 * Math.PI) / 180) * r, cy + Math.sin((-a1 * Math.PI) / 180) * r];
      return `<path d="M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 0 ${x1},${y1} z" fill="${col}" opacity=".45"/>`;
    };
    let b = deg >= 360 ? `<circle cx="${cx}" cy="${cy}" r="40" fill="${SKY}" opacity=".45"/>` : arc(0, deg, 40, SKY);
    if (split) b += arc(0, split, 30, AMBER);
    const [x1, y1] = pt(0), [x2, y2] = pt(deg);
    b += `<line x1="${cx}" y1="${cy}" x2="${x1}" y2="${y1}" stroke="${INK}" stroke-width="3"/><line x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" stroke="${INK}" stroke-width="3"/>`;
    if (split) { const [x3, y3] = pt(split); b += `<line x1="${cx}" y1="${cy}" x2="${x3}" y2="${y3}" stroke="${AMBER}" stroke-width="3" stroke-dasharray="6 4"/>`; }
    return svg(W, H, b);
  },
  timeline({ start, end }) {
    const W = 340, H = 80, x = (v) => 20 + ((v - start) / (end - start)) * (W - 40);
    const t = (m) => `${((Math.floor(m / 60) - 1) % 12) + 1}:${String(m % 60).padStart(2, '0')}`;
    let b = `<line x1="20" y1="44" x2="${W - 20}" y2="44" stroke="${INK}" stroke-width="2"/>`;
    const nextHour = Math.ceil((start + 1) / 60) * 60;
    for (const v of [start, end, ...(nextHour < end ? [nextHour] : [])]) b += `<line x1="${x(v)}" y1="36" x2="${x(v)}" y2="52" stroke="${INK}" stroke-width="2"/>` + text(x(v), 70, t(v), 13);
    b += `<path d="M${x(start)},40 Q${(x(start) + x(end)) / 2},4 ${x(end)},40" fill="none" stroke="${AMBER}" stroke-width="3"/>` + text((x(start) + x(end)) / 2, 18, '? minutes', 13, `fill="${AMBER}" font-weight="700"`);
    return svg(W, H, b);
  },
};

export function renderVisual(v) {
  if (!v || !renderers[v.kind]) return '';
  try { return renderers[v.kind](v); } catch (e) { console.warn('visual failed', v, e); return ''; }
}

export { PAPER };
