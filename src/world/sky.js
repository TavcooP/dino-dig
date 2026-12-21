// Sky, sun, image-based lighting baked from the sky, and aerial-perspective height fog.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec3, float, normalize, positionWorld, cameraPosition, dot, max, pow, exp,
  fog, select, clamp, distance, pmremTexture,
} from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';

const tmp = new THREE.Vector3();
const SKY_KEYS = ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG', 'cloudCoverage', 'cloudDensity', 'cloudElevation', 'cloudScale', 'cloudSpeed'];

export class Sky {
  constructor(scene, renderer, opts = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.sunDir = new THREE.Vector3();
    this.elevation = opts.elevation ?? 7; // degrees above the horizon
    this.azimuth = opts.azimuth ?? -76; // degrees; 0 = north (-Z), -90 = west (-X)

    // Sky dome with procedural clouds.
    const sky = (this.mesh = new SkyMesh());
    sky.scale.setScalar(4000);
    sky.frustumCulled = false;
    Object.assign(this, { params: {
      turbidity: 4.6, rayleigh: 2.1, mieCoefficient: 0.0032, mieDirectionalG: 0.86,
      cloudCoverage: 0.36, cloudDensity: 0.55, cloudElevation: 0.6, cloudScale: 0.00024, cloudSpeed: 0.00002,
    } });
    this.skyGain = uniform(0.62);
    sky.material.colorNode = sky.material.colorNode.mul(this.skyGain);
    scene.add(sky);

    // A copy of the sky (no sun disc) plus a warm ground disc, used to bake environment light.
    this.envScene = new THREE.Scene();
    this.envSky = new SkyMesh();
    this.envSky.scale.setScalar(100);
    this.envSky.showSunDisc.value = 0;
    this.envSky.material.colorNode = this.envSky.material.colorNode.mul(this.skyGain);
    this.envScene.add(this.envSky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0.05, 0.055, 0.03) }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -3;
    this.envScene.add(ground);
    this.pmrem = new THREE.PMREMGenerator(renderer);

    // Sun with soft shadows that follow the player.
    const sun = (this.sun = new THREE.DirectionalLight(0xffc79a, 3));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.5;
    sun.shadow.radius = 3;
    scene.add(sun, sun.target);

    // Fog: color from the blurred sky in the view direction, plus a warm glow toward the sun.
    this.fogSunDir = uniform(new THREE.Vector3(0, 0.1, -1));
    this.fogSunColor = uniform(new THREE.Color(1.0, 0.56, 0.26));
    this.fogSunBoost = uniform(0.28);
    this.fogTint = uniform(new THREE.Color(1.0, 0.95, 0.9));
    this.fogDensity = uniform(0.002);
    this.fogFalloff = uniform(0.018);
    this.fogBase = uniform(0);
    this.fogMax = uniform(0.96);

    this.applyParams();
    this.setSun(this.elevation, this.azimuth, false);
    this.bakeEnvironment();
    const envTex = this.envTarget.texture;

    const fogColor = Fn(() => {
      const v = normalize(positionWorld.sub(cameraPosition));
      const dir = normalize(vec3(v.x, max(v.y, 0.035), v.z));
      const s = max(dot(v, this.fogSunDir), 0);
      const raw = pmremTexture(envTex, dir, float(0.5)).rgb;
      // Soft-clamp very bright sky (around the sun) so distant haze never turns pure white.
      const skyCol = raw.div(dot(raw, vec3(0.2126, 0.7152, 0.0722)).mul(0.22).add(1));
      return skyCol.mul(this.fogTint).add(this.fogSunColor.mul(pow(s, 10).mul(this.fogSunBoost)));
    })();
    const fogAmount = Fn(() => {
      // Exponential height fog integrated along the view ray (denser near the valley floor).
      const ro = cameraPosition;
      const d = distance(positionWorld, ro);
      const rdy = positionWorld.y.sub(ro.y).div(max(d, 0.001));
      const b = this.fogFalloff;
      const ry = select(rdy.greaterThanEqual(0), max(rdy, 0.0008), rdy.min(-0.0008));
      const h = exp(ro.y.sub(this.fogBase).mul(b).negate());
      const amount = this.fogDensity.mul(h).mul(float(1).sub(exp(d.mul(ry).mul(b).negate()))).div(ry.mul(b));
      return clamp(float(1).sub(exp(amount.negate())), 0, this.fogMax);
    })();
    scene.fogNode = fog(fogColor, fogAmount);
  }

  applyParams() {
    for (const k of SKY_KEYS) {
      if (this.params[k] === undefined) continue;
      this.mesh[k].value = this.params[k];
      this.envSky[k].value = this.params[k];
    }
  }

  setSun(elevation, azimuth, rebake = true) {
    this.elevation = elevation;
    this.azimuth = azimuth;
    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(180 - azimuth);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    this.mesh.sunPosition.value.copy(this.sunDir);
    this.envSky.sunPosition.value.copy(this.sunDir);
    this.fogSunDir.value.copy(this.sunDir);
    // Warm low sun, whiter higher up.
    const e = THREE.MathUtils.clamp(elevation / 30, 0, 1);
    this.sun.color.setRGB(1.0, 0.6 + 0.32 * e, 0.36 + 0.52 * e);
    this.sun.intensity = 3.2 + 1.2 * e;
    if (rebake) this.bakeEnvironment();
  }

  /** Bake image-based lighting from the current sky into a reusable PMREM target. */
  bakeEnvironment() {
    if (!this.envTarget) this.envTarget = this.pmrem.fromScene(this.envScene, 0, 0.1, 500);
    else this.pmrem.fromScene(this.envScene, 0, 0.1, 500, { renderTarget: this.envTarget });
    this.scene.environment = this.envTarget.texture;
  }

  setShadowQuality(size, range) {
    const s = this.sun.shadow;
    if (s.mapSize.x !== size) {
      s.mapSize.set(size, size);
      if (s.map) { s.map.dispose(); s.map = null; }
    }
    this.shadowRange = range;
    const cam = s.camera;
    cam.left = -range / 2; cam.right = range / 2; cam.top = range / 2; cam.bottom = -range / 2;
    cam.near = 1; cam.far = 1000;
    cam.updateProjectionMatrix();
  }

  /** Keep the shadow box centered on what the camera is looking at. */
  update(focus, cameraPos) {
    const r = this.shadowRange || 120;
    const texel = r / this.sun.shadow.mapSize.x;
    tmp.copy(focus);
    tmp.x = Math.round(tmp.x / texel) * texel;
    tmp.z = Math.round(tmp.z / texel) * texel;
    this.sun.target.position.copy(tmp);
    this.sun.position.copy(tmp).addScaledVector(this.sunDir, 450);
    this.mesh.position.copy(cameraPos || focus);
  }
}
