// Renderer setup: three.js WebGPURenderer (falls back to WebGL 2 automatically),
// tone mapping, and the TSL post-processing chain (bloom, grade, vignette, AA).
import * as THREE from 'three/webgpu';
import { pass, renderOutput, uniform, vec2, vec3, vec4, float, Fn, screenUV, mix, smoothstep, luminance, length } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';

export async function createRenderer(canvas, { forceWebGL = false } = {}) {
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    forceWebGL,
  });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  return { renderer, backend };
}

/**
 * Post chain: scene -> (+bloom) -> tone map + sRGB -> warm grade + vignette -> FXAA/SMAA.
 * Rebuilt when quality changes.
 */
export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    this.scenePass = pass(scene, camera);
    this.bloomStrength = uniform(0.22);
    this.vignette = uniform(0.32);
    this.warmth = uniform(0.06);
    this.lift = uniform(0.0);
    this.fade = uniform(0); // 0 = normal, 1 = black (scene transitions)
    this.config = null;
  }

  configure(cfg) {
    const key = `${cfg.bloom}|${cfg.aa}`;
    if (key === this._key) return;
    this._key = key;
    const color = this.scenePass.getTextureNode('output');
    let hdr = color;
    if (cfg.bloom) {
      this.bloomPass = bloom(color, 1, 0.55, 0.82);
      this.bloomPass.strength = this.bloomStrength;
      hdr = color.add(this.bloomPass);
    }
    const ldr = renderOutput(hdr);
    const graded = this.grade(ldr);
    const aa = cfg.aa === 'smaa' ? smaa(graded) : fxaa(graded);
    this.pipeline.outputNode = aa;
    this.pipeline.needsUpdate = true;
  }

  grade(input) {
    const { vignette, warmth, lift, fade } = this;
    return Fn(() => {
      const c = vec4(input).toVar();
      let rgb = c.rgb;
      // Gentle warm split-tone: warmer highlights, slightly cooler shadows.
      const l = luminance(rgb);
      const warm = vec3(1.0, 0.94, 0.84);
      const cool = vec3(0.9, 0.97, 1.05);
      rgb = rgb.mul(mix(cool, warm, smoothstep(0.15, 0.85, l)).sub(1).mul(warmth).add(1));
      rgb = rgb.add(lift);
      // Vignette.
      const d = length(screenUV.sub(0.5).mul(vec2(1.0, 0.85)));
      rgb = rgb.mul(float(1).sub(smoothstep(0.35, 0.85, d).mul(vignette)));
      rgb = mix(rgb, vec3(0), fade);
      return vec4(rgb, 1);
    })();
  }

  render() { this.pipeline.render(); }
}
