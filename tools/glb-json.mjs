// Converts a binary glTF (.glb) into embedded glTF JSON (.json): the same model, with its one binary
// buffer stored as a base64 data URI. The claude.ai artifact host serves .json but not .glb, and
// src/engine/assets.js turns the JSON back into a GLB in memory, so nothing fetches a data: URL.
// Usage: node tools/glb-json.mjs <file.glb>...   (writes file.json next to each and removes the .glb)
import fs from 'node:fs';

export function glbToJson(glb) {
  const b = Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB file');
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  if (json.buffers?.length !== 1 || binStart >= b.length) throw new Error('expected exactly one binary buffer');
  const binLen = b.readUInt32LE(binStart);
  const bin = b.subarray(binStart + 8, binStart + 8 + binLen);
  json.buffers[0].uri = 'data:application/octet-stream;base64,' + bin.toString('base64');
  return JSON.stringify(json);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const file of process.argv.slice(2)) {
    const out = file.replace(/\.glb$/, '.json');
    fs.writeFileSync(out, glbToJson(fs.readFileSync(file)));
    fs.rmSync(file);
    console.log(out, fs.statSync(out).size, 'bytes');
  }
}
