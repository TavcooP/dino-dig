// The game: story beats and objectives (the reveal, camp, feeding, digging, free play), the
// action button, the objective marker, camera holds and blends, light by region, sound
// placement and autosave.
import * as THREE from 'three/webgpu';
import { SPOTS, HERDS } from '../world/layout.js';
import { SPECIES } from '../creatures/dino.js';
import { Ranger } from '../player/ranger.js';
import { FollowCamera } from '../player/camera.js';
import { Input } from '../player/input.js';
import { MathEngine } from '../math/engine.js';
import { ProblemCard } from '../ui/problem.js';
import { ui } from '../ui/ui.js';
import { Pip } from './pip.js';
import { Feeding } from './feeding.js';
import { Dig } from './dig.js';
import { FOSSILS } from './fossils.js';
import { saves } from '../engine/save.js';
import { audio } from '../audio/audio.js';
import { speech } from '../audio/speech.js';
import { clamp, damp, lerp, smooth, smoothstep, sleep, dayNumber, wrapAngle } from '../engine/util.js';

const OBJECTIVES = {
  reveal: { text: 'Follow the trail to the lookout', label: 'Lookout' },
  camp: { text: 'Meet Dr. Pip at Ranger Camp', label: 'Dr. Pip' },
  feed: { text: 'Feed the hungry babies at the Baby Pen', label: 'Baby Pen' },
  dig: { text: 'Dig for fossils at the Dig Site', label: 'Dig Site' },
  free: { text: 'Explore! Feed the babies or dig for fossils', label: '' },
};

export const SPECIES_INFO = {
  apatosaurus: { icon: '🦕', hello: 'Look how tall it is! That’s an Apatosaurus.', fact: 'Apatosaurus was about 22 meters long, longer than two school buses! It ate plants all day long.' },
  triceratops: { icon: '🦕', hello: 'A Triceratops! Look at those horns.', fact: 'Triceratops had three horns and a huge bony frill. Its two brow horns could be about 1 meter long!' },
  parasaurolophus: { icon: '🦕', hello: 'Hear that honk? That’s a Parasaurolophus!', fact: 'Parasaurolophus had a long hollow crest on its head. It may have used it to make deep, honking calls to its herd.' },
};

const NO_LOOK = { dx: 0, dy: 0, zoom: 0 };
const WALK_IN = { move: { x: 0, y: 0.5 }, jump: false };
const STAND = { move: { x: 0, y: 0 }, jump: false };
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Game {
  constructor({ renderer, scene, camera, world, post, quality, backend }) {
    Object.assign(this, { renderer, scene, camera, world, post, quality, backend });
    this.ui = ui;
    this.state = saves.state;
    this.state.progress.seen ??= [];
    // A save from another build might hold an objective this one doesn't know.
    if (!OBJECTIVES[this.state.progress.objective]) this.state.progress.objective = this.state.progress.revealSeen ? 'free' : 'reveal';
    this.engine = new MathEngine(this.state.math);
    this.card = new ProblemCard(document.getElementById('card'));
    this.ranger = new Ranger(scene, world);
    this.cam = new FollowCamera(camera, world, { portrait: innerHeight > innerWidth });
    this.input = new Input(document.getElementById('touch'), { stick: ui.el.stick, knob: ui.el.knob });
    this.pip = new Pip(scene, world);
    this.feeding = new Feeding(this);
    this.dig = new Dig(this);
    this.mode = 'title'; // title | play | activity | cinematic
    this.busy = false; // a story beat or activity is running
    this.paused = false;
    this.hold = null; // fixed camera { pos, look }
    this.blend = { t: 1, dur: 1, pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
    this.shift = { x: 0, y: 0 };
    this.exposure = 1.3;
    this.time = 0;
    this.saveT = 0;
    this.floaters = [];
    this.ctx = null;
    this.fps = 0;
    this.baseFov = innerHeight > innerWidth ? 66 : 55;
    this.zoom = 1;
    this.zoomTo = 1;
    this.walkIn = null; // { x, z, heading, t } while walking to an activity spot
    this.audioT = 0;

    const A = world.props.anchors;
    const pen = SPOTS.pen, gateA = Math.atan2(SPOTS.camp.z - pen.z, SPOTS.camp.x - pen.x);
    const pa = gateA + 0.22, px = pen.x + Math.cos(pa) * 13, pz = pen.z + Math.sin(pa) * 13;
    const oa = Math.PI * 1.5 - 0.3, ox = SPOTS.overlook.x + Math.cos(oa) * 6.2, oz = SPOTS.overlook.z + 1.5 + Math.sin(oa) * 6.2;
    this.perches = {
      camp: A.perchCamp.clone(),
      pen: new THREE.Vector3(px, world.heightAt(px, pz) + 1.3, pz),
      dig: A.perchDig.clone(),
      overlook: new THREE.Vector3(ox, world.heightAt(ox, oz) + 1.0, oz),
    };

    this.ranger.onStep = (surface) => audio.step(surface, world.jungle(this.ranger.position.x, this.ranger.position.z));
    this.ranger.onLand = () => audio.land();
    for (const key of ['apatosaurus', 'triceratops', 'parasaurolophus']) {
      world.herds[key].onCall = (dino) => {
        if (this.mode === 'title') return;
        if (dino.position.distanceTo(camera.position) < 420) audio.call(dino.def.voice, dino.position, dino.size);
      };
    }
    ui.onAction = () => this.action();
    ui.onJump = () => { this.input.jump = true; };
    ui.onMenuChange = (open) => { this.paused = open; if (!open) saves.save(); };
    ui.getGuide = () => this.guide();
    ui.onSettings = (s, key) => this.applySettings(s, key);
    ui.onRestart = () => { saves.reset(); location.reload(); };
    ui.onImported = () => setTimeout(() => location.reload(), 900);
    ui.perfText = () => `Graphics: ${this.backend}, ${this.quality.config.name}${this.quality.config.rung !== undefined ? ` (step ${this.quality.config.rung + 1})` : ''}, about ${Math.round(this.fps)} fps`;
    this.placeStart();
    this.titleCam(0);
  }

  // ---------------------------------------------------------------- setup
  placeStart() {
    const st = this.state, p = st.player, obj = st.progress.objective;
    const R = this.ranger;
    if (obj !== 'reveal' && p.x !== null && this.world.walkable(p.x, p.z)) R.place(p.x, p.z, p.yaw);
    else if (obj !== 'reveal') { const o = SPOTS.overlook; R.place(o.x, o.z + 1, Math.PI); }
    else R.place(SPOTS.spawn.x, SPOTS.spawn.z, SPOTS.spawn.yaw);
    this.cam.snapBehind(R);
    const perch = { camp: 'camp', feed: 'pen', dig: 'dig', free: 'camp' }[obj];
    if (perch) this.pip.sitAt(this.perches[perch]);
    else this.pip.rideShoulder(R);
    this.pip.lookAt = R.position;
  }

  applySettings(s, key) {
    const b = document.body.classList;
    b.toggle('font-atkinson', s.font === 'atkinson');
    b.toggle('font-dyslexic', s.font === 'dyslexic');
    b.toggle('high-contrast', !!s.highContrast);
    b.toggle('reduce-motion', !!s.reduceMotion);
    audio.setVolumes(s.music, s.sfx);
    speech.enabled = !!s.readAloud;
    this.card.readAloud = !!s.readAloud;
    if (!s.readAloud) speech.stop();
    this.cam.sensitivity = s.cameraSpeed || 1;
    this.cam.invertY = !!s.invertY;
    if (key === 'quality') this.quality.setMode(s.quality);
  }

  /** The slow drift behind the title screen. */
  titleCam(dt) {
    this.time += dt;
    const t = this.time;
    const W = this.world;
    if (this.state.progress.revealSeen) {
      const o = SPOTS.overlook, h = W.heightAt(o.x, o.z);
      this.camera.position.set(o.x + 3 + Math.sin(t * 0.05) * 2, h + 5, o.z - 6);
      _v.set(HERDS.apatosaurus.x, W.heightAt(HERDS.apatosaurus.x, HERDS.apatosaurus.z) + 8, HERDS.apatosaurus.z);
    } else {
      const s = SPOTS.spawn, h = W.heightAt(s.x, s.z);
      this.camera.position.set(s.x + Math.sin(t * 0.07) * 1.2, h + 1.6, s.z + 5);
      _v.set(s.x - 1, h + 5.5 + Math.sin(t * 0.05), s.z - 22);
    }
    this.camera.lookAt(_v);
  }

  async start() {
    this.ui.showHUD(true);
    this.ui.setAmber(this.state.inventory.amber);
    this.startBlend(1.4);
    this.mode = 'play';
    audio.setMode('explore');
    const st = this.state.progress;
    this.ui.setObjective(OBJECTIVES[st.objective].text);
    if (!st.pipIntro) {
      this.busy = true;
      await this.guard(async () => {
        await this.wait(900);
        await this.say(['Hi, Ranger! I’m Dr. Pip. I study fossils, and I help look after the dinosaurs.', 'Welcome to Ember Isle! Follow the trail north. I want to show you something amazing.']);
        st.pipIntro = true;
        saves.save();
        const touch = this.input.lastDevice === 'touch' && matchMedia('(pointer: coarse)').matches;
        this.ui.tip(touch ? 'Drag on the left side to walk. Drag on the right side to look around.' : 'Walk with WASD or the arrow keys. Drag to look around. Space jumps.', 8000);
      });
    } else {
      this.ui.toast('Welcome back, Ranger!');
    }
  }

  // ---------------------------------------------------------------- helpers used by activities
  /** Sleeps, but holds while the menu is open or the page is hidden, so nothing in an activity
   *  happens behind the menu. */
  async wait(ms) {
    await sleep(ms);
    while (this.paused || document.hidden) await sleep(120);
  }

  /** Runs a story beat or activity. If anything inside it fails, the game goes back to free play
   *  instead of staying stuck with the camera held and the card open. */
  async guard(fn) {
    try {
      return await fn();
    } catch (e) {
      console.error(e);
      this.recover();
      return null;
    } finally {
      this.busy = false;
    }
  }

  recover() {
    this.feeding.abort();
    this.dig.busy = false;
    this.pip.talking = false;
    this.walkIn = null;
    if (this.card.isOpen) this.card.hide();
    if (this.ui.dialogOpen) { this.ui.el.dialog.classList.add('hidden'); this.ui.dialogOpen = false; }
    if (this.mode === 'activity' || this.mode === 'cinematic') {
      this.cam.shot = null;
      this.releaseCam(1);
      audio.setMode('explore');
      this.mode = 'play';
    }
  }

  async say(lines) {
    this.pip.talking = true;
    this.input.releaseStick();
    await this.ui.say(lines, { readAloud: this.state.settings.readAloud });
    this.pip.talking = false;
  }

  setObjective(o) {
    this.state.progress.objective = o;
    if (o === 'camp') this.state.progress.campReached = false;
    this.ui.setObjective(OBJECTIVES[o].text);
  }

  addAmber(n) {
    this.state.inventory.amber += n;
    this.ui.setAmber(this.state.inventory.amber, true);
    this.ui.toast(`+${n} amber`, 2200);
  }

  recordAnswer(p, res) {
    this.engine.record(p, res);
    saves.save(); // autosave after every challenge
  }

  floatText(pos, text, up = 1) {
    const el = document.createElement('div');
    el.className = 'floater';
    el.textContent = text;
    document.body.appendChild(el);
    this.floaters.push({ el, pos: pos.clone().setY(pos.y + up), t: 0 });
  }

  startBlend(dur) {
    this.blend.pos.copy(this.camera.position);
    this.blend.quat.copy(this.camera.quaternion);
    this.blend.t = 0;
    this.blend.dur = dur;
  }

  camHoldAt(pos, look, blend = 0) {
    if (blend) this.startBlend(blend);
    this.hold = { pos: pos.clone(), look: look.clone() };
  }

  /** Hands the camera back to the follow camera, behind the ranger. */
  releaseCam(blend = 1.2) {
    this.startBlend(blend);
    this.hold = null;
    this.zoomTo = 1;
    const r = this.ranger.position;
    this.cam.yaw = this.ranger.heading;
    this.cam.pitch = 0.22;
    this.cam.target.set(r.x, r.y + 1.45, r.z);
  }

  async beginActivity({ spot, heading, cam }) {
    this.mode = 'activity';
    this.busy = true;
    this.ui.setAction(null);
    this.input.releaseStick();
    audio.setMode('activity');
    // Walk to the spot (no teleport) while the camera moves to its activity view.
    this.walkIn = { x: spot.x, z: spot.z, heading, t: 0 };
    this.camHoldAt(cam.pos, cam.look, 1.2);
    await this.wait(1000);
    while (this.walkIn) await this.wait(100);
  }

  /** One frame of walking to an activity spot; turns to face the activity on arrival. */
  updateWalkIn(dt) {
    const w = this.walkIn, R = this.ranger, p = R.position;
    w.t += dt;
    const dx = w.x - p.x, dz = w.z - p.z, d = Math.hypot(dx, dz);
    if (d > 0.15 && w.t < 2.5) {
      R.frozen = false;
      WALK_IN.move.y = Math.min(0.55, 0.12 + d * 0.35);
      R.update(dt, WALK_IN, Math.atan2(dx, dz));
      return;
    }
    if (d > 0.15) R.place(w.x, w.z, R.heading); // something was in the way: finish the last bit
    R.frozen = true;
    R.update(dt, STAND, 0);
    const turn = wrapAngle(w.heading - R.heading);
    R.heading += turn * damp(9, dt);
    if (Math.abs(turn) < 0.02 || w.t > 4) { R.heading = w.heading; R.speed = 0; this.walkIn = null; }
  }

  async endActivity() {
    this.releaseCam(1.4);
    audio.setMode('explore');
    this.mode = 'play';
    this.savePosition();
    saves.save();
    await this.wait(50);
  }

  savePosition() {
    const r = this.ranger;
    this.state.player.x = Math.round(r.position.x * 10) / 10;
    this.state.player.z = Math.round(r.position.z * 10) / 10;
    this.state.player.yaw = Math.round(r.heading * 100) / 100;
  }

  // ---------------------------------------------------------------- story beats
  async reveal() {
    this.mode = 'cinematic';
    this.busy = true;
    this.ui.setAction(null);
    this.input.releaseStick();
    const W = this.world, R = this.ranger;
    const ov = W.props.anchors.overlook;
    const herd = HERDS.apatosaurus;
    audio.setMode('reveal');
    this.pip.flyTo(this.perches.overlook, { speed: 4.5 });
    const p0 = this.camera.position.clone();
    const l0 = this.cam.target.clone();
    const p1 = new THREE.Vector3(ov.x + 1.2, ov.y + 2.5, ov.z - 4.6);
    const l1 = new THREE.Vector3(ov.x - 6, ov.y - 8, ov.z - 70);
    // Drift out over the cliff toward the herd, like a drone shot, and zoom in a little.
    const p2 = new THREE.Vector3().lerpVectors(new THREE.Vector3(ov.x, 0, ov.z), new THREE.Vector3(herd.x, 0, herd.z), 0.36);
    p2.y = Math.max(W.heightAt(p2.x, p2.z) + 15, ov.y + 4);
    const l2 = new THREE.Vector3(herd.x, W.heightAt(herd.x, herd.z) + 5, herd.z);
    const pos = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3();
    let called = false, moved = false;
    await this.cam.play({
      duration: 11, ease: 'linear',
      path: (e) => {
        const a = smooth(clamp(e / 0.45)), b = smooth(clamp((e - 0.38) / 0.62));
        pos.lerpVectors(p0, p1, a);
        // Rise a little over the ranger's head while gliding out of the trees.
        pos.y += Math.sin(Math.PI * a) * 1.2;
        pos.lerp(tmp.copy(p2), b);
        look.lerpVectors(l0, l1, a).lerp(l2, b);
        this.zoom = 1 - b * 0.26;
        if (!called && e > 0.42) { called = true; audio.call('deep', l2, 1.3); }
        if (!moved && e > 0.5) { moved = true; R.place(ov.x, ov.z - 0.5, Math.PI); }
        return { pos, look };
      },
    });
    this.camHoldAt(this.camera.position, l2);
    this.zoomTo = this.zoom;
    await this.wait(400);
    await this.say([
      'Wow… look down there, Ranger! A whole herd of Apatosaurus!',
      'This is Fossil Valley. Dinosaurs live here again, and rangers like you help take care of them.',
      'Our camp is down the path to the right. Meet me there!',
    ]);
    this.state.progress.revealSeen = true;
    this.setObjective('camp');
    saves.save();
    this.pip.flyTo(this.perches.camp, { speed: 9 });
    this.releaseCam(1.8);
    audio.setMode('explore');
    this.mode = 'play';
    this.busy = false;
  }

  async campTalk() {
    this.busy = true;
    await this.say([
      'Welcome to Ranger Camp! This is where we look after the island’s dinosaurs.',
      'The babies in the Baby Pen are hungry, and they only eat when the berries are shared fairly.',
      'Fair means every baby gets the same amount. Can you help me feed them? Follow the sign to the pen!',
    ]);
    this.state.progress.campReached = true;
    this.setObjective('feed');
    saves.save();
    this.pip.flyTo(this.perches.pen, { speed: 8 });
    this.busy = false;
  }

  async runFeeding() {
    this.busy = true;
    const res = await this.feeding.run();
    if (!res) return;
    if (this.state.progress.objective === 'feed') {
      await this.say(['Wonderful! Fair shares make happy babies.', 'Now let’s dig for fossils! The Dig Site is west of camp. Follow the path, and I’ll meet you there.']);
      this.setObjective('dig');
      this.pip.flyTo(this.perches.dig, { speed: 9 });
    }
    saves.save();
  }

  async runDig() {
    this.busy = true;
    const res = await this.dig.run();
    if (!res) return;
    if (this.state.progress.objective === 'dig') {
      await this.say(['You’re a real fossil hunter now!', 'You can feed the babies or dig for more fossils any time. Go explore the valley and say hi to the herds!']);
      this.setObjective('free');
      this.pip.flyTo(this.perches.camp, { speed: 9 });
    }
    saves.save();
  }

  async observe(c) {
    this.busy = true;
    const key = c.species, info = SPECIES_INFO[key], name = SPECIES[key].name;
    const seen = this.state.progress.seen;
    audio.call(SPECIES[key].voice, c.member.dino.position, c.member.dino.size);
    if (!seen.includes(key)) {
      seen.push(key);
      await this.say([info.hello, info.fact]);
      this.addAmber(2);
      this.ui.toast(`📖 ${name} added to your Field Guide`, 3000);
      saves.save();
    } else {
      this.ui.tip(`${name}: ${info.fact}`, 6500);
      await this.wait(400);
    }
  }

  /** What the action button would do right now. */
  context() {
    if (this.mode !== 'play' || this.busy || this.ui.dialogOpen) return null;
    const r = this.ranger.position, obj = this.state.progress.objective, A = this.world.props.anchors;
    const near = (p, d) => Math.hypot(p.x - r.x, p.z - r.z) < d;
    if (obj === 'camp' && this.pip.mode === 'perch' && near(this.pip.root.position, 5)) return { id: 'talk', label: 'Talk', pulse: true };
    if (near(A.feedSpot, 3.4)) return ['feed', 'dig', 'free'].includes(obj) ? { id: 'feed', label: 'Feed', pulse: obj === 'feed' } : { id: 'early', hint: 'pen' };
    if (near(A.digSpot, 3.4) || near(A.dig, 4.5)) return ['dig', 'free'].includes(obj) ? { id: 'dig', label: 'Dig', pulse: obj === 'dig' } : { id: 'early', hint: 'dig' };
    for (const key of ['apatosaurus', 'triceratops', 'parasaurolophus']) {
      const { member, dist } = this.world.herds[key].nearest(r.x, r.z);
      if (member && dist < member.radius + 14) return { id: 'look', label: 'Look', species: key, member, pulse: !this.state.progress.seen.includes(key) };
    }
    return null;
  }

  action() {
    const c = this.ctx;
    if (!c || this.busy || this.mode !== 'play') return;
    if (c.id === 'talk') this.guard(() => this.campTalk());
    else if (c.id === 'feed') this.guard(() => this.runFeeding());
    else if (c.id === 'dig') this.guard(() => this.runDig());
    else if (c.id === 'look') this.guard(() => this.observe(c));
  }

  storyTriggers() {
    if (this.busy) return;
    const st = this.state.progress, r = this.ranger.position;
    if (st.objective === 'reveal' && r.z < SPOTS.revealLine) { this.guard(() => this.reveal()); return; }
    if (st.objective === 'camp' && this.pip.mode === 'perch' && Math.hypot(this.pip.root.position.x - r.x, this.pip.root.position.z - r.z) < 3.6) { this.guard(() => this.campTalk()); return; }
    if (this.ctx?.id === 'early' && this._early !== this.ctx.hint) {
      this._early = this.ctx.hint;
      this.ui.tip(this.ctx.hint === 'pen' ? 'The babies are waiting! Talk to Dr. Pip at camp first.' : 'Dr. Pip will show you the Dig Site soon.', 3500);
    } else if (this.ctx?.id !== 'early') this._early = null;
  }

  guide() {
    const st = this.state;
    return {
      fossils: FOSSILS.map((f) => ({ name: f.name, svg: f.svg, found: st.progress.fossils.includes(f.id) })),
      species: Object.entries(SPECIES_INFO).map(([k, v]) => ({ name: SPECIES[k].name, icon: v.icon, fact: v.fact, seen: st.progress.seen.includes(k) })),
      friends: Object.entries(st.friends).map(([name, f]) => ({ name, kind: f.kind, level: f.level })),
      skills: this.engine.report().map((k) => ({ ...k, stars: k.mastered ? 3 : k.score >= 0.6 ? 2 : k.score > 0 ? 1 : 0 })),
    };
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const ui = this.ui, input = this.input;
    input.poll();
    if (input.menu && this.mode !== 'title') { if (ui.menuOpen) ui.closeMenu(); else ui.openMenu(); }
    const canMove = this.mode === 'play' && !ui.dialogOpen && !this.paused;
    input.enabled = canMove;
    if (this.mode === 'title') this.titleCam(dt);
    else if (!this.paused) {
      // The menu pauses the ranger, camera moves, Pip and activity animations.
      this.time += dt;
      if (canMove && input.jump && this.ranger.onGround) audio.jump();
      if (this.walkIn) this.updateWalkIn(dt);
      else {
        this.ranger.frozen = !canMove;
        this.ranger.update(dt, input, this.cam.heading);
      }
      this.updateCamera(dt, canMove);
    }
    if (!this.paused) {
      this.pip.update(dt, this.camera);
      this.feeding.update(dt);
      this.dig.update(dt, this.ranger.position);
    }
    this.updateFov(dt);
    this.updateShift(dt);
    this.camera.updateMatrixWorld(); // the marker, hearts and sound read this frame's camera
    this.world.update(dt, this.camera, this.mode === 'title' ? null : this.ranger);
    this.ctx = this.context();
    if (canMove && input.action) this.action();
    ui.setAction(this.ctx?.label || null, !!this.ctx?.pulse);
    ui.el.hud.classList.toggle('busy', this.mode !== 'play' || ui.dialogOpen);
    if (this.mode === 'play' && !this.paused) this.storyTriggers();
    this.updateMarker();
    this.updateExposure(dt);
    this.updateFloaters(dt);
    // Sound placement 10 times a second is plenty, and kinder to iPhone audio than every frame.
    this.audioT += dt;
    if (this.audioT > 0.1) {
      this.audioT = 0;
      audio.setListener(this.camera);
      const r = this.ranger.position;
      audio.setRegion(this.world.jungle(this.camera.position.x, this.camera.position.z), clamp(1 - this.world.heightAt(r.x, r.z) / 6));
    }
    // Autosave the ranger's spot and play time every few seconds.
    this.saveT += dt;
    if (this.saveT > 5 && this.mode === 'play') {
      this.saveT = 0;
      this.savePosition();
      const day = dayNumber();
      this.state.stats.playMs[day] = (this.state.stats.playMs[day] || 0) + 5000;
      saves.saveSoon(800);
    }
    input.endFrame();
  }

  updateCamera(dt, canMove) {
    if (this.hold && !this.cam.shot) {
      this.camera.position.copy(this.hold.pos);
      this.camera.lookAt(this.hold.look);
    } else this.cam.update(dt, this.ranger, canMove ? this.input.look : NO_LOOK);
    const B = this.blend;
    if (B.t < B.dur) {
      B.t += dt;
      const k = smooth(clamp(B.t / B.dur));
      this.camera.position.lerpVectors(B.pos, this.camera.position, k);
      _q.copy(this.camera.quaternion);
      this.camera.quaternion.copy(B.quat).slerp(_q, k);
    }
  }

  objectiveTarget() {
    const A = this.world.props.anchors, obj = this.state.progress.objective;
    if (obj === 'reveal') return A.overlook;
    if (obj === 'camp') return this.perches.camp;
    if (obj === 'feed') return A.feedSpot;
    if (obj === 'dig') return A.digSpot;
    return null;
  }

  updateMarker() {
    const ui = this.ui, obj = this.state.progress.objective;
    const t = this.objectiveTarget();
    if (!t || this.mode !== 'play' || ui.dialogOpen) {
      ui.marker(0, 0, '', false);
      if (this.mode === 'play') ui.setObjective(OBJECTIVES[obj].text, '');
      return;
    }
    const r = this.ranger.position;
    const d = Math.hypot(t.x - r.x, t.z - r.z);
    ui.setObjective(OBJECTIVES[obj].text, d > 8 ? `${Math.round(d)} m` : '');
    if (d < 4.5) { ui.marker(0, 0, '', false); return; }
    const w = innerWidth, h = innerHeight;
    _v.set(t.x, t.y + 2.6, t.z).project(this.camera);
    let x = (_v.x * 0.5 + 0.5) * w, y = (-_v.y * 0.5 + 0.5) * h;
    const behind = _v.z > 1;
    if (behind) { x = w - x; y = h; }
    const m = 44;
    const edge = behind || x < m || x > w - m || y < 110 || y > h - 60;
    x = clamp(x, m, w - m);
    y = clamp(y, 110, h - 60);
    ui.marker(x, y, edge ? '' : OBJECTIVES[obj].label, true, edge);
  }

  updateExposure(dt) {
    // Eyes adjust: brighter under the dark jungle canopy, normal out in the open valley.
    const c = this.camera.position;
    const j = smoothstep(0.15, 0.85, this.world.jungle(c.x, c.z));
    const target = lerp(1.08, 1.42, j);
    this.exposure += (target - this.exposure) * damp(this.mode === 'cinematic' ? 0.6 : 1.4, dt);
    this.renderer.toneMappingExposure = this.exposure;
  }

  /** Slides the 3D view out from under the math card so the action stays visible. */
  updateShift(dt) {
    let tx = 0, ty = 0;
    const w = innerWidth, h = innerHeight;
    if (this.card.isOpen) {
      const rc = this.card.el.getBoundingClientRect();
      if (rc.top > 60) ty = (h - rc.top) / 2;
      else tx = (w - rc.left) / 2;
    }
    const k = damp(5, dt);
    this.shift.x += (tx - this.shift.x) * k;
    this.shift.y += (ty - this.shift.y) * k;
    if (Math.abs(this.shift.x) < 0.5 && Math.abs(this.shift.y) < 0.5 && !tx && !ty) {
      if (this.camera.view?.enabled) this.camera.clearViewOffset();
    } else {
      this.camera.setViewOffset(w, h, this.shift.x, this.shift.y, w, h);
    }
  }

  updateFloaters(dt) {
    const w = innerWidth, h = innerHeight;
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      _v.copy(f.pos).project(this.camera);
      const x = (_v.x * 0.5 + 0.5) * w, y = (-_v.y * 0.5 + 0.5) * h - f.t * 40;
      f.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${1 + f.t * 0.3})`;
      f.el.style.opacity = String(clamp(1.6 - f.t));
      if (f.t > 1.6 || _v.z > 1) { f.el.remove(); this.floaters.splice(i, 1); }
    }
  }

  onResize() {
    const portrait = innerHeight > innerWidth;
    this.cam.setPortrait(portrait);
    this.baseFov = portrait ? 66 : 55;
  }

  updateFov(dt) {
    if (!this.cam.shot) this.zoom += (this.zoomTo - this.zoom) * damp(2, dt);
    const fov = this.baseFov * this.zoom;
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }
}
