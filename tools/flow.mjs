// Quick scripted runs in headless Chromium (WebGPU via SwiftShader, or WebGL with a 6th arg).
// Usage: node tools/flow.mjs "<url query>" <tag> <width> <height> <steps file> [webgl]
// Screenshots go to $OUT (default /tmp/dino-dig-shots). Steps files live in tools/flows/.
// node flow.mjs <query> <tag> <w> <h> <stepsFile> [webgl]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { startServer } = await import(new URL('./serve.mjs', import.meta.url).href);
const [,, query, tag, w, h, stepsFile, webgl = ''] = process.argv;
const OUT = (process.env.OUT || '/tmp/dino-dig-shots') + '/';
fs.mkdirSync(OUT, { recursive: true });
const PORT = +(process.env.PORT || 8096);
const server = await startServer(PORT, new URL('..', import.meta.url).pathname);
const browser = await chromium.launch(webgl ? {} : { channel: 'chromium', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--enable-unsafe-swiftshader'] });
const mobile = +w < 600;
const page = await browser.newPage({ viewport: { width: +w, height: +h }, hasTouch: mobile, isMobile: mobile });
const logs = [];
const t0 = Date.now();
const T = () => ((Date.now() - t0) / 1000).toFixed(0) + 's';
page.on('console', (m) => { if (m.type() !== 'debug') logs.push(`${T()} ${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`${T()} PAGEERROR: ${e.message}\n${e.stack}`));
page.on('response', (r) => { if (r.status() >= 400) logs.push(`${T()} HTTP ${r.status()} ${r.url()}`); });
await page.goto(`http://localhost:${PORT}/index.html?${query}`);
await page.waitForFunction(() => window.__ready, null, { timeout: 400000, polling: 1000 });
const H = {
  page, logs, T,
  shot: (name) => page.screenshot({ path: OUT + tag + '-' + name + '.png', timeout: 240000 }),
  wait: (ms) => page.waitForTimeout(ms),
  ev: (fn, arg) => page.evaluate(fn, arg),
  async skipDialogs(n = 6, gap = 2500) {
    for (let i = 0; i < n; i++) {
      await page.waitForTimeout(gap);
      const open = await page.evaluate(() => !document.getElementById('dialog').classList.contains('hidden'));
      if (open) await page.click('#sayNext', { timeout: 60000 }).catch(() => {});
      else if (i > 0) break;
    }
  },
};
await page.click('#playBtn', { timeout: 60000 });
const steps = (await import(new URL(stepsFile, `file://${process.cwd()}/`).href + '?' + Date.now())).default;
try { await steps(H); } catch (e) { logs.push('STEP ERROR ' + e.message); }
const stats = await page.evaluate(() => JSON.stringify(window.__stats));
console.log(logs.join('\n'));
console.log('STATS', stats, T());
await browser.close(); server.close();
