// Merges the plain meshes directly under each group into one mesh per group, keeping each part's
// colour and roughness per vertex. The Ranger and Dr. Pip are built from ~50 small primitives on a
// few moving joints; this makes them one draw call per joint. Only call it on rigs whose animation
// moves groups, never single meshes, and before the first render.
import * as THREE from 'three/webgpu';
import { attribute } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let partMat = null;
function material() {
  if (!partMat) {
    partMat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
    partMat.name = 'merged-parts';
    partMat.colorNode = attribute('color', 'vec3');
    partMat.roughnessNode = attribute('rough', 'float');
  }
  return partMat;
}

const plain = (o) => o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.children.length
  && o.material && !Array.isArray(o.material) && o.material.color && !o.material.transparent && !o.material.map;

export function mergeRigidParts(root) {
  const groups = [];
  root.traverse((o) => groups.push(o));
  let before = 0, after = 0;
  for (const g of groups) {
    const parts = g.children.filter(plain);
    if (parts.length < 2) continue;
    before += parts.length;
    for (const m of parts) m.updateMatrix();
    // Mirrored parts flip their triangle winding when baked, so work non-indexed if any are.
    const flat = parts.some((m) => !m.geometry.index || m.matrix.determinant() < 0);
    const geos = parts.map((m) => {
      let geo = m.geometry.clone();
      for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
      for (const k of Object.keys(geo.morphAttributes)) delete geo.morphAttributes[k];
      if (flat && geo.index) geo = geo.toNonIndexed();
      geo.applyMatrix4(m.matrix);
      if (m.matrix.determinant() < 0) {
        for (const a of Object.values(geo.attributes)) {
          const s = a.itemSize, arr = a.array;
          for (let t = 0; t < a.count; t += 3) {
            for (let k = 0; k < s; k++) { const i1 = (t + 1) * s + k, i2 = (t + 2) * s + k; const v = arr[i1]; arr[i1] = arr[i2]; arr[i2] = v; }
          }
        }
      }
      const n = geo.attributes.position.count, c = m.material.color;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('rough', new THREE.BufferAttribute(new Float32Array(n).fill(m.material.roughness ?? 0.8), 1));
      return geo;
    });
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, material());
    mesh.name = g.name ? g.name + '-parts' : 'parts';
    mesh.castShadow = parts.some((m) => m.castShadow);
    mesh.receiveShadow = parts.some((m) => m.receiveShadow);
    for (const m of parts) g.remove(m);
    g.add(mesh);
    after++;
  }
  return { before, after };
}
