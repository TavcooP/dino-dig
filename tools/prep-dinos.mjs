// Copies the Quaternius dinosaurs (CC0) used in the game into assets/models/dinos, removing the
// Attack and Death clips (the game never shows fighting or dying) and unused data.
// Usage: node tools/prep-dinos.mjs <folder with the source .glb files>
import { glbToJson } from './glb-json.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { prune, dedup } from '@gltf-transform/functions';

const src = process.argv[2];
if (!src) { console.error('usage: node tools/prep-dinos.mjs <source folder>'); process.exit(1); }
const out = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../assets/models/dinos');
fs.mkdirSync(out, { recursive: true });
const io = new NodeIO();
for (const name of ['Triceratops', 'Parasaurolophus', 'Apatosaurus']) {
  const doc = await io.read(path.join(src, `${name}.glb`));
  const root = doc.getRoot();
  for (const anim of root.listAnimations()) {
    if (/Attack|Death/i.test(anim.getName())) anim.dispose();
    else anim.setName(anim.getName().replace(`${name}_`, ''));
  }
  await doc.transform(dedup(), prune());
  const file = path.join(out, `${name.toLowerCase()}.json`); // embedded glTF: the artifact host serves .json, not .glb
  fs.writeFileSync(file, glbToJson(await io.writeBinary(doc)));
  console.log(file, fs.statSync(file).size, 'bytes, clips:', root.listAnimations().map((a) => a.getName()).join(', '));
}
