// Asset loader with overall progress for the title screen. All files are local (no CDN).
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

class Assets {
  constructor() {
    this.manager = new THREE.LoadingManager();
    this.textureLoader = new THREE.TextureLoader(this.manager);
    this.gltfLoader = new GLTFLoader(this.manager);
    this.cache = new Map();
    this.total = 0;
    this.done = 0;
    this.onProgress = null;
    this.maxAnisotropy = 8;
  }

  _track(promise) {
    this.total++;
    this._emit();
    return promise.finally(() => { this.done++; this._emit(); });
  }

  _emit() { this.onProgress?.(this.total ? this.done / this.total : 0); }

  texture(url, { srgb = true, repeat = true, flipY = true } = {}) {
    const key = 'tex:' + url + srgb;
    if (!this.cache.has(key)) {
      const p = this._track(this.textureLoader.loadAsync(url).then((t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.flipY = flipY;
        t.anisotropy = this.maxAnisotropy;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        return t;
      }));
      this.cache.set(key, p);
    }
    return this.cache.get(key);
  }

  gltf(url) {
    const key = 'gltf:' + url;
    if (!this.cache.has(key)) {
      const p = url.endsWith('.json')
        ? fetch(url).then((r) => { if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.json(); })
          .then((j) => this.gltfLoader.parseAsync(packGLB(j), url.slice(0, url.lastIndexOf('/') + 1)))
        : this.gltfLoader.loadAsync(url);
      this.cache.set(key, this._track(p));
    }
    return this.cache.get(key);
  }
}

// Models ship as embedded glTF JSON (see tools/glb-json.mjs) because the artifact host serves .json
// but not .glb. Rebuild the GLB in memory so the loader never fetches a data: URL, which the host's
// security policy may block.
function packGLB(json) {
  const uri = json.buffers[0].uri;
  const bin = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const j = { ...json, buffers: [{ ...json.buffers[0], uri: undefined }] };
  const enc = new TextEncoder().encode(JSON.stringify(j));
  const pad4 = (n) => (n + 3) & ~3;
  const jl = pad4(enc.length), bl = pad4(bin.length);
  const out = new Uint8Array(12 + 8 + jl + 8 + bl);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(enc, 20); out.fill(0x20, 20 + enc.length, 20 + jl);
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004e4942, true);
  out.set(bin, 28 + jl);
  return out.buffer;
}

export const assets = new Assets();
