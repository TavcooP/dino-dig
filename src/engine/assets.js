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
    if (!this.cache.has(key)) this.cache.set(key, this._track(this.gltfLoader.loadAsync(url)));
    return this.cache.get(key);
  }
}

export const assets = new Assets();
