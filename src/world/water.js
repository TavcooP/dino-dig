// Lake and river water: physically based reflections of the sunset sky, depth-based color,
// soft shores with foam, and scrolling normal maps for sun glitter.
import * as THREE from 'three/webgpu';
import {
  Fn, texture, positionWorld, vec2, vec3, float, mix, smoothstep, normalMap, time, uniform, max, saturate,
} from 'three/tsl';
import { WATER_LEVEL } from './layout.js';
import { GRID } from './terrain.js';

export function makeWater(terrain, normalTex, envTexture) {
  // Terrain height as a half-float texture (always filterable) to get water depth per pixel.
  const { n, half, step } = GRID;
  const hTex = terrain.heightTextureHalf();

  const mat = new THREE.MeshStandardNodeMaterial({ transparent: true });
  // Dimmer sky reflection stands in for the hills and trees a real lake would also reflect.
  if (envTexture) { mat.envMap = envTexture; mat.envMapIntensity = 0.6; }
  mat.name = 'water';
  const wp = positionWorld;
  const huv = wp.xz.add(half).div(step).add(0.5).div(n);
  const ground = texture(hTex, huv).r;
  // Outside the detailed grid (mountain gorge) assume moderately deep water.
  const inside = smoothstep(half, half - 6, max(wp.x.abs(), wp.z.abs()));
  const depth = mix(float(2.5), float(WATER_LEVEL).sub(ground), inside).max(0);

  const flow = uniform(new THREE.Vector2(0.018, 0.011));
  const uv1 = wp.xz.mul(1 / 13).add(flow.mul(time));
  const uv2 = wp.xz.mul(1 / 31).sub(flow.mul(time).mul(0.6)).add(vec2(0.37, 0.71));
  const nm = texture(normalTex, uv1).rgb.add(texture(normalTex, uv2).rgb).mul(0.5);
  mat.normalNode = normalMap(nm, vec2(0.55, 0.55));

  const shallow = vec3(0.16, 0.24, 0.17);
  const deep = vec3(0.012, 0.045, 0.05);
  const d01 = smoothstep(0.0, 3.2, depth);
  const foamN = texture(normalTex, wp.xz.mul(1 / 3.5).add(flow.mul(time).mul(2))).g;
  const foam = smoothstep(0.3, 0.0, depth).mul(smoothstep(0.45, 0.8, foamN)).mul(0.45);
  mat.colorNode = mix(mix(shallow, deep, d01), vec3(0.85, 0.82, 0.75), foam);
  mat.roughnessNode = mix(float(0.06), float(0.5), foam);
  mat.metalnessNode = float(0);
  mat.opacityNode = saturate(smoothstep(0.0, 0.9, depth).mul(0.82).add(foam).add(0.12));

  const geo = new THREE.PlaneGeometry(1400, 1400, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_LEVEL;
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  mesh.name = 'water';
  return mesh;
}
