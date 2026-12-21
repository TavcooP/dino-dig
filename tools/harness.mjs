// Dino Dig test harness. Boots the game in headless Chromium (WebGPU through SwiftShader, or
// WebGL 2) at phone and desktop sizes, plays scripted flows through the real UI, and records
// screenshots, console errors, failed requests and fps into a JSON summary.
//
// Usage:
//   node tools/harness.mjs [--sizes phone,desktop] [--backends webgpu,webgl]
//                          [--flow boot|reveal|feed|dig|all] [--out DIR] [--port 8101]
//                          [--params "q=low"] [--dpr 1]
// Flows:
//   boot    title -> tap to play -> intro dialog -> a few seconds of the HUD
//   reveal  start near the lookout, walk north with the keyboard, film the reveal cinematic
//   feed    stand at the Baby Pen, press Feed, answer 3 division problems (one wrong first)
//   dig     stand at the Dig Site, press Dig, answer 6 problems (one wrong first), film the fossil
// Headless WebGPU is slow (about 1 fps), so the game runs with ?maxdt=1 and every wait is long.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

// ---------------------------------------------------------------- options
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : def;
};
const SIZES_ALL = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 720 } },
};
const sizes = opt('sizes', 'phone,desktop').split(',').filter((s) => SIZES_ALL[s]);
const backends = opt('backends', 'webgpu').split(',').filter((b) => ['webgpu', 'webgl'].includes(b));
const flowArg = opt('flow', 'boot');
const flows = flowArg === 'all' ? ['boot', 'reveal', 'feed', 'dig'] : flowArg.split(',');
const out = path.resolve(opt('out', path.join(root, 'test-results', 'harness')));
const port = Number(opt('port', 8101));
const extra = opt('params', '');
const dpr = Number(opt('dpr', 1));
const RUN_LIMIT = Number(opt('limit', 20 * 60)) * 1000; // per run, ms
fs.mkdirSync(out, { recursive: true });

// SwiftShader WebGPU in headless Chromium needs these flags (Vulkan through ANGLE).
const LAUNCH = { channel: 'chromium', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--enable-unsafe-swiftshader'] };

const FLOW_PARAMS = {
  boot: '',
  reveal: 'obj=reveal&at=2,118,3.1416',
  feed: 'obj=feed',
  dig: 'obj=dig',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now();

// ---------------------------------------------------------------- one run
async function run(browser, size, backend, flow) {
  const t0 = now();
  const tag = `${size}-${backend}-${flow}`;
  const rec = {
    size, backend, flow, url: '', ok: false, ms: 0, errors: [], warnings: [], failed: [], screenshots: [], notes: [],
    stats: null, fpsMeasured: null, problems: [],
  };
  const context = await browser.newContext({ ...SIZES_ALL[size], deviceScaleFactor: dpr });
  const page = await context.newPage();
  page.setDefaultTimeout(240000);
  const where = (m) => {
    const l = m.location?.();
    return l && l.url ? ` (${l.url.replace(`http://localhost:${port}/`, '')}:${l.lineNumber + 1}:${l.columnNumber + 1})` : '';
  };
  const noise = (u) => /favicon\.ico$/.test(u || ''); // browsers ask for it by themselves
  page.on('console', (m) => {
    const t = m.type();
    if (noise(m.location?.()?.url)) return;
    if (t === 'error') rec.errors.push(`console.error: ${m.text()}${where(m)}`);
    else if (t === 'warning') rec.warnings.push(`${m.text()}${where(m)}`);
  });
  page.on('pageerror', (e) => rec.errors.push(`pageerror: ${e.message}\n${(e.stack || '').split('\n').slice(1, 4).join('\n')}`));
  page.on('requestfailed', (r) => { if (!noise(r.url())) rec.failed.push(`${r.url()} ${r.failure()?.errorText || ''}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !noise(r.url())) rec.failed.push(`${r.status()} ${r.url()}`); });

  let n = 0;
  const shot = async (label) => {
    const file = path.join(out, `${tag}-${String(++n).padStart(2, '0')}-${label}.png`);
    try {
      await page.screenshot({ path: file, timeout: 240000 });
      rec.screenshots.push(file);
    } catch (e) { rec.notes.push(`screenshot ${label} failed: ${e.message.split('\n')[0]}`); }
  };
  const evalSafe = async (fn, arg) => { try { return await page.evaluate(fn, arg); } catch (e) { return { __error: e.message }; } };
  const dialogVisible = () => evalSafe(() => !document.getElementById('dialog').classList.contains('hidden'));
  const click = async (sel) => { await page.locator(sel).first().click({ timeout: 60000 }); };

  /** Clicks through Dr. Pip's lines until the dialog closes. Optionally screenshots the first line. */
  const advanceDialogs = async (label, maxMs = 120000) => {
    const end = now() + maxMs;
    let shotTaken = !label, lines = 0;
    while (now() < end) {
      if (!(await dialogVisible())) return lines;
      await sleep(450);
      if (!shotTaken) { await shot(label); shotTaken = true; }
      try { await click('#sayNext'); lines++; } catch { /* the dialog may have closed */ }
      await sleep(500);
    }
    rec.notes.push(`dialog still open after ${maxMs} ms`);
    return lines;
  };

  /** Waits for a predicate (run in the page) while clicking through any dialog that appears. */
  const pumpUntil = async (pred, maxMs, { dialogs = true, arg } = {}) => {
    const end = now() + maxMs;
    while (now() < end) {
      const v = await evalSafe(pred, arg);
      if (v && !v.__error) return true;
      if (dialogs && (await dialogVisible())) await advanceDialogs(null, 60000);
      await sleep(700);
    }
    return false;
  };

  const sampleFps = async (ms) => {
    const a = await evalSafe(() => ({ f: window.__stats?.frames ?? 0, t: performance.now() }));
    await sleep(ms);
    const b = await evalSafe(() => ({ f: window.__stats?.frames ?? 0, t: performance.now() }));
    return a && b && !a.__error && !b.__error ? Math.round(((b.f - a.f) * 1000 / (b.t - a.t)) * 100) / 100 : null;
  };

  /** Types a number into the active slot with the pad. */
  const typeNumber = async (v) => {
    const s = Number.isInteger(v) ? String(v) : String(Number(v.toFixed(6)));
    for (const ch of s) {
      if (ch === '.') await click('#card [data-k="dot"]');
      else if (/\d/.test(ch)) await click(`#card [data-n="${ch}"]`);
    }
  };

  /** Answers the problem on the card. wrongFirst: try a wrong answer, look at the hint, then fix it. */
  const answer = async (idx, { wrongFirst = false, label = '' } = {}) => {
    const p = await evalSafe(() => {
      const c = window.__game.card.current;
      window.__harnessLast = c;
      return {
        skill: c.skill, text: c.text, answerText: c.answerText, correct: c.correct ?? null, choices: c.choices ?? null,
        fields: c.fields ? c.fields.map((f) => ({ key: f.key, value: f.value, decimal: !!f.decimal })) : null,
      };
    });
    rec.problems.push({ i: idx, skill: p.skill, text: p.text, answer: p.answerText, wrongFirst });
    if (label) await shot(label);
    if (p.choices) {
      if (wrongFirst) {
        const wrong = p.choices.findIndex((_, i) => i !== p.correct);
        await click(`#card [data-choice="${wrong}"]`);
        await sleep(600);
        await shot(`p${idx}-wrong`);
        if (await page.locator('#card [data-k="next"]').count()) { await click('#card [data-k="next"]'); return 'revealed'; }
        await click('#card [data-k="hint"]');
        await sleep(700);
        await shot(`p${idx}-hint`);
      }
      await click(`#card [data-choice="${p.correct}"]`);
    } else {
      if (wrongFirst) {
        await click('#card [data-slot="0"]');
        await typeNumber(p.fields[0].value + 1);
        for (let i = 1; i < p.fields.length; i++) { await click(`#card [data-slot="${i}"]`); await typeNumber(p.fields[i].value); }
        await click('#card [data-k="check"]');
        await sleep(700);
        await shot(`p${idx}-wrong`);
        if (await page.locator('#card [data-k="next"]').count()) { await click('#card [data-k="next"]'); return 'revealed'; }
        await click('#card [data-k="hint"]');
        await sleep(700);
        await click('#card [data-k="hint"]'); // second tier: the picture
        await sleep(900);
        await shot(`p${idx}-hint`);
        // Clear the wrong value.
        await click('#card [data-slot="0"]');
        for (let k = 0; k < 9; k++) await click('#card [data-k="del"]');
        await typeNumber(p.fields[0].value);
      } else {
        for (let i = 0; i < p.fields.length; i++) { await click(`#card [data-slot="${i}"]`); await typeNumber(p.fields[i].value); }
      }
      await click('#card [data-k="check"]');
    }
    await page.locator('#card [data-k="next"]').first().waitFor({ timeout: 60000 });
    const good = await page.locator('#card .feedback.good').count();
    if (!good) rec.notes.push(`problem ${idx} (${p.skill}): no ✓ feedback after the correct answer`);
    if (idx === 0) await shot(`p${idx}-correct`);
    await click('#card [data-k="next"]');
    return good ? 'correct' : 'unclear';
  };

  /** Waits for the next new problem on the card (or for the activity to end). */
  const nextProblem = (maxMs) => pumpUntil(() => {
    const g = window.__game;
    return g.card.isOpen && g.card.current && g.card.current !== window.__harnessLast && !!document.querySelector('#card [data-k="check"], #card [data-choice]');
  }, maxMs);

  const goTo = async (anchor) => evalSafe((a) => {
    const g = window.__game, A = g.world.props.anchors, p = A[a];
    g.ranger.place(p.x + 0.6, p.z + 0.6, g.ranger.heading);
    g.cam.snapBehind(g.ranger);
    return true;
  }, anchor);

  const startActivity = async (label, fallback) => {
    const shown = await pumpUntil((l) => {
      const b = document.getElementById('actionBtn');
      return !b.classList.contains('idle') && document.getElementById('actionLbl').textContent === l;
    }, 30000, { arg: label });
    if (shown) {
      await shot(`action-${label.toLowerCase()}`);
      await click('#actionBtn');
      const began = await pumpUntil(() => window.__game.mode === 'activity', 20000, { dialogs: false });
      if (began) return true;
      rec.notes.push(`pressing ${label} did not start the activity; calling ${fallback}() directly`);
    } else rec.notes.push(`action button never showed "${label}"; calling ${fallback}() directly`);
    await evalSafe((f) => { window.__game[f](); return true; }, fallback);
    return pumpUntil(() => window.__game.mode === 'activity', 20000, { dialogs: false });
  };

  try {
    const q = ['fresh', 'maxdt=1', FLOW_PARAMS[flow], backend === 'webgl' ? 'webgl' : '', extra].filter(Boolean).join('&');
    rec.url = `http://localhost:${port}/index.html?${q}`;
    const deadline = setTimeout(() => { rec.notes.push('run time limit reached'); page.close().catch(() => {}); }, RUN_LIMIT);
    await page.goto(rec.url, { timeout: 120000 });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 300000, polling: 1000 });
    rec.notes.push(`ready after ${Math.round((now() - t0) / 1000)} s`);
    await sleep(1500);
    await shot('title');
    await click('#playBtn');
    await page.waitForFunction(() => window.__started === true || document.getElementById('title').classList.contains('hidden'), null, { timeout: 60000 });
    await sleep(1200);
    await advanceDialogs(flow === 'boot' ? 'intro-dialog' : null);
    await sleep(3000);

    if (flow === 'boot') {
      await shot('hud');
      rec.fpsMeasured = await sampleFps(10000);
      // Walk a little so the ranger, footsteps and camera follow get exercised.
      await page.keyboard.down('KeyW');
      await sleep(4000);
      await page.keyboard.up('KeyW');
      await sleep(1500);
      await shot('walked');
    }

    if (flow === 'reveal') {
      await shot('before');
      await page.keyboard.down('KeyW');
      const triggered = await pumpUntil(() => window.__game.mode === 'cinematic', 60000, { dialogs: false });
      await page.keyboard.up('KeyW');
      if (!triggered) {
        rec.notes.push('walking north did not trigger the reveal; calling reveal() directly');
        await evalSafe(() => { window.__game.reveal(); return true; });
      }
      await sleep(4000);
      await shot('reveal-glide');
      await pumpUntil(() => !window.__game.cam.shot, 120000, { dialogs: false });
      await shot('reveal-end');
      await pumpUntil(() => !document.getElementById('dialog').classList.contains('hidden'), 30000, { dialogs: false });
      await advanceDialogs('reveal-dialog');
      await pumpUntil(() => window.__game.mode === 'play', 30000);
      await sleep(3000);
      await shot('after-reveal');
      const obj = await evalSafe(() => window.__game.state.progress.objective);
      if (obj !== 'camp') rec.notes.push(`after the reveal the objective is "${obj}", expected "camp"`);
      rec.fpsMeasured = await sampleFps(8000);
    }

    if (flow === 'feed' || flow === 'dig') {
      const isFeed = flow === 'feed';
      await goTo(isFeed ? 'feedSpot' : 'digSpot');
      await sleep(1500);
      const began = await startActivity(isFeed ? 'Feed' : 'Dig', isFeed ? 'runFeeding' : 'runDig');
      if (!began) throw new Error('the activity did not start');
      const count = isFeed ? 3 : 6;
      const wrongAt = 1;
      for (let i = 0; i < count; i++) {
        const got = await nextProblem(180000);
        if (!got) { rec.notes.push(`problem ${i + 1} of ${count} never appeared`); break; }
        await sleep(800);
        const res = await answer(i, { wrongFirst: i === wrongAt, label: i === 0 ? 'card' : i === 3 ? 'card-later' : '' });
        rec.problems[rec.problems.length - 1].result = res;
        if (isFeed && i === 0) { await sleep(1500); await shot('dealing'); await sleep(2500); await shot('eating'); }
        if (!isFeed && i === 2) { await sleep(1200); await shot('tiles-cleared'); }
      }
      if (!isFeed) {
        await pumpUntil(() => !window.__game.card.isOpen, 30000, { dialogs: false });
        await sleep(2500);
        await shot('fossil-reveal');
        await pumpUntil(() => !document.getElementById('dialog').classList.contains('hidden'), 60000, { dialogs: false });
        await advanceDialogs('fossil-dialog');
      }
      const done = await pumpUntil(() => window.__game.mode === 'play' && !window.__game.busy, 180000);
      if (!done) rec.notes.push('the activity did not finish (mode or busy did not return to play)');
      await sleep(2500);
      await shot('after');
      const st = await evalSafe(() => {
        const s = window.__game.state;
        return { objective: s.progress.objective, amber: s.inventory.amber, feedSessions: s.progress.feedSessions, digs: s.progress.digs, fossils: s.progress.fossils, answered: s.math.totalAnswered, correct: s.math.totalCorrect };
      });
      rec.notes.push(`state after: ${JSON.stringify(st)}`);
      rec.fpsMeasured = await sampleFps(6000);
    }

    rec.stats = await evalSafe(() => window.__stats);
    rec.ok = rec.errors.length === 0;
    clearTimeout(deadline);
  } catch (e) {
    rec.notes.push(`run failed: ${e.message.split('\n')[0]}`);
    await shot('failure');
    rec.stats = await evalSafe(() => window.__stats);
  }
  rec.ms = now() - t0;
  await context.close().catch(() => {});
  return rec;
}

// ---------------------------------------------------------------- main
const server = await startServer(port, root);
const results = [];
for (const backend of backends) {
  const browser = await chromium.launch(LAUNCH);
  for (const flow of flows) {
    for (const size of sizes) {
      console.log(`▶ ${size} ${backend} ${flow}`);
      const r = await run(browser, size, backend, flow);
      results.push(r);
      console.log(`  ${r.ok ? 'ok' : 'PROBLEMS'} in ${Math.round(r.ms / 1000)} s, fps ${r.fpsMeasured ?? '?'} (game ${r.stats?.fps?.toFixed?.(2) ?? '?'}), ${r.errors.length} errors, ${r.warnings.length} warnings, ${r.failed.length} failed requests`);
      for (const e of r.errors.slice(0, 6)) console.log(`    ✗ ${e.split('\n')[0]}`);
      for (const note of r.notes) console.log(`    · ${note}`);
      const json = JSON.stringify({ when: new Date().toISOString(), results }, null, 2);
      fs.writeFileSync(path.join(out, 'summary.json'), json);
      fs.writeFileSync(path.join(out, `summary-${flowArg}-${sizes.join('+')}-${backends.join('+')}.json`), json);
    }
  }
  await browser.close();
}
server.close();
console.log(`summary: ${path.join(out, `summary-${flowArg}-${sizes.join('+')}-${backends.join('+')}.json`)}`);
const bad = results.filter((r) => !r.ok).length;
process.exit(bad ? 1 : 0);
