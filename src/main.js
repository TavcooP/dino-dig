// Boot: loads the save, starts the renderer (WebGPU, or WebGL 2 as a fallback), builds the world
// behind a loading bar, warms up shaders, shows the title, and runs the frame loop with the
// adaptive quality governor.
//
// Test and debug URL options: ?webgl (force WebGL 2), ?q=auto|high|medium|low, ?fresh (new game
// that is never saved), ?obj=reveal|camp|feed|dig|free, ?at=x,z,yaw, ?maxdt=seconds.
import * as THREE from 'three/webgpu';
import { createRenderer, Post } from './engine/renderer.js';
import { Quality } from './engine/quality.js';
import { saves, defaultState } from './engine/save.js';
import { World } from './world/world.js';
import { SPOTS, HERDS } from './world/layout.js';
import { Game } from './game/game.js';
import { ui } from './ui/ui.js';
import { audio } from './audio/audio.js';
import { speech } from './audio/speech.js';
import { nextFrame } from './engine/util.js';

const params = new URLSearchParams(location.search);
const stats = (window.__stats = { fps: 0, frames: 0, backend: '', calls: 0, tris: 0, quality: '' });

/** On claude.ai, a republish hands the page its last snapshot through claude.hot. */
function hotData() {
  const hot = window.claude?.hot;
  if (!hot?.ready) return Promise.resolve(hot?.data ?? null);
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 1500);
    try { hot.ready((d) => { clearTimeout(t); resolve(d ?? null); }); } catch { clearTimeout(t); resolve(null); }
  });
}

async function loadState() {
  if (params.has('fresh')) {
    saves.persistent = false;
    saves.state = defaultState();
  } else saves.load(await hotData());
  const st = saves.state;
  const obj = params.get('obj');
  if (obj && ['reveal', 'camp', 'feed', 'dig', 'free'].includes(obj)) {
    st.progress.objective = obj;
    if (obj !== 'reveal') { st.progress.pipIntro = true; st.progress.revealSeen = true; st.player.x = null; }
  }
  return st;
}

async function boot() {
  const state = await loadState();
  const canvas = document.getElementById('gl');
  let renderer, backend;
  try {
    ({ renderer, backend } = await createRenderer(canvas, { forceWebGL: params.has('webgl') }));
  } catch (e) {
    console.error(e);
    ui.hideLoading();
    ui.error('Oh no! This device could not start the 3D world.<br>Try the newest Safari or Chrome, then open the game again.');
    return;
  }
  stats.backend = backend;
  const isMobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const quality = new Quality({ mode: params.get('q') || state.settings.quality, isMobile, webgpu: backend === 'WebGPU' });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.25, 2800);
  let game = null;

  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = h > w ? 66 : 55;
    camera.updateProjectionMatrix();
    game?.onResize();
  };
  resize();
  addEventListener('resize', resize);

  const world = new World(renderer, scene, quality);
  await world.load((label, f) => ui.loadingProgress(label, f));
  const post = new Post(renderer, scene, camera);
  const applyQuality = (cfg) => {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, cfg.dprCap) * cfg.scale);
    resize();
    post.configure(cfg);
    world.sky.setShadowQuality(cfg.shadow, cfg.shadowRange);
    world.flora.setDensity(cfg.foliage);
    stats.quality = `${cfg.name}${cfg.rung !== undefined ? ` ${cfg.rung}` : ''}`;
  };
  quality.onChange(applyQuality);
  applyQuality(quality.config);

  ui.loadingProgress('Waking up the dinosaurs', 0.97);
  game = new Game({ renderer, scene, camera, world, post, quality, backend });
  game.applySettings(state.settings);
  window.__game = game;

  // Warm up shaders from the views the player will see first, so the reveal does not stutter.
  const warm = [
    () => game.titleCam(0),
    () => {
      const o = SPOTS.overlook, h = world.heightAt(o.x, o.z), H = HERDS.apatosaurus;
      camera.position.set(o.x + 3, h + 8, o.z - 6);
      camera.lookAt(H.x, world.heightAt(H.x, H.z) + 6, H.z);
    },
    () => {
      const p = world.props.anchors.feedSpot;
      camera.position.set(p.x + 3, p.y + 3.5, p.z + 3);
      camera.lookAt(SPOTS.pen.x, p.y, SPOTS.pen.z);
    },
  ];
  for (const pose of warm) {
    try {
      pose();
      world.update(0.016, camera, null);
      post.render();
    } catch (e) { console.warn('warm-up', e); }
    await nextFrame();
  }
  game.titleCam(0);

  const maxDt = Math.max(0.02, Number(params.get('maxdt')) || 0.05);
  let last = performance.now(), winStart = last, winFrames = 0;
  renderer.setAnimationLoop((now) => {
    const ms = Math.min(1000, now - last);
    last = now;
    quality.sample(ms, now);
    try { game.update(Math.min(ms / 1000, maxDt)); } catch (e) { if (!stats.err) console.error(e); stats.err = String(e); }
    post.render();
    stats.frames++;
    winFrames++;
    if (now - winStart > 1000) {
      stats.fps = (winFrames * 1000) / (now - winStart);
      game.fps = stats.fps;
      winStart = now;
      winFrames = 0;
      const info = renderer.info?.render;
      if (info) { stats.calls = info.drawCalls ?? info.calls ?? 0; stats.tris = info.triangles ?? 0; }
    }
  });

  ui.hideLoading();
  window.__ready = true;
  await ui.title({
    hasSave: state.progress.pipIntro && !params.has('fresh'),
    onTap: () => {
      // Sound and speech can only start from a tap.
      audio.unlock();
      speech.unlock();
      game.applySettings(state.settings);
    },
  });
  window.__started = true;
  game.start();
  const at = params.get('at');
  if (at) {
    const [x, z, yaw] = at.split(',').map(Number);
    game.ranger.place(x, z, Number.isFinite(yaw) ? yaw : game.ranger.heading);
    game.cam.snapBehind(game.ranger);
  }
}

boot().catch((e) => {
  console.error(e);
  ui.hideLoading();
  ui.error('Oops! Something went wrong while loading the island.<br>Please reload the page to try again.');
});
