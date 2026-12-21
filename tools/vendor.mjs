// Copies the pinned three.js build (three@0.187.0) and the addons the game uses into
// vendor/, minified, so the game needs no CDN at runtime. Also copies font files.
// Usage: node tools/vendor.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const three = path.join(root, 'node_modules/three');
const pkg = JSON.parse(fs.readFileSync(path.join(three, 'package.json'), 'utf8'));
if (pkg.version !== '0.187.0') throw new Error('Expected three@0.187.0, found ' + pkg.version);

const out = path.join(root, 'vendor/three');
fs.rmSync(out, { recursive: true, force: true });

function writeMin(src, dst) {
  const code = fs.readFileSync(src, 'utf8');
  const res = transformSync(code, { format: 'esm', minify: true, target: 'es2022', legalComments: 'none' });
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, '/* three.js r187 (MIT) https://github.com/mrdoob/three.js */\n' + res.code);
  return res.code.length;
}

let total = 0;
for (const f of ['three.core.js', 'three.tsl.js', 'three.webgpu.js']) {
  total += writeMin(path.join(three, 'build', f), path.join(out, 'build', f));
}

// Addons used by the game; relative imports are followed automatically.
const ADDONS = [
  'loaders/GLTFLoader.js',
  'utils/SkeletonUtils.js',
  'objects/SkyMesh.js',
  'tsl/display/BloomNode.js',
  'tsl/display/FXAANode.js',
  'tsl/display/SMAANode.js',
];
const jsm = path.join(three, 'examples/jsm');
const seen = new Set();
const queue = [...ADDONS];
while (queue.length) {
  const rel = queue.shift();
  if (seen.has(rel)) continue;
  seen.add(rel);
  const src = path.join(jsm, rel);
  const code = fs.readFileSync(src, 'utf8');
  for (const m of code.matchAll(/(?:import|export)[^'"]*?from\s*['"](\.[^'"]+)['"]/g)) {
    queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  }
  total += writeMin(src, path.join(out, 'addons', rel));
}
fs.copyFileSync(path.join(three, 'LICENSE'), path.join(out, 'LICENSE'));

// Fonts (SIL Open Font License), latin subset only.
const fonts = path.join(root, 'vendor/fonts');
fs.rmSync(fonts, { recursive: true, force: true });
fs.mkdirSync(fonts, { recursive: true });
const FONTS = [
  ['lexend', ['latin-400-normal', 'latin-600-normal', 'latin-700-normal']],
  ['atkinson-hyperlegible', ['latin-400-normal', 'latin-700-normal']],
  ['opendyslexic', ['latin-400-normal', 'latin-700-normal']],
];
for (const [name, variants] of FONTS) {
  fs.copyFileSync(path.join(root, `node_modules/@fontsource/${name}/LICENSE`), path.join(fonts, `${name}-LICENSE.txt`));
  for (const v of variants) {
    fs.copyFileSync(path.join(root, `node_modules/@fontsource/${name}/files/${name}-${v}.woff2`), path.join(fonts, `${name}-${v}.woff2`));
  }
}
console.log(`Vendored three.js r${pkg.version.split('.')[1]} + ${seen.size} addons (${(total / 1024).toFixed(0)} KB) and fonts.`);
console.log([...seen].join('\n'));
