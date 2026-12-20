# Dino Dig: Fossil Isle (design blueprint)

This blueprint comes from the planning research done on Dec 20, 2026. Items marked **verify** were not confirmed at the time.

## 1. Pillars: what makes the big dinosaur games feel the way they do

1. **Awe and scale.** The first sight of a giant herd from a ridge. Looking up at a sauropod. Low camera angles, camera shake and dust on big footsteps.
2. **A lush, mysterious island.** Jungle, mist, waterfalls, a volcano, an old research outpost.
3. **Science fantasy.** Fossils lead to DNA, then the incubator, then hatching. Field-lab screens, specimen tags, and a field guide (codex) with real facts.
4. **Ownership and growth.** Befriend, raise and ride dinosaurs, and build a sanctuary that grows.
5. **Controlled tension.** Storms, a big predator nearby, fences that matter. Never horror.
6. **Collecting.** New species, rarities, a codex to fill, and a photo mode.
7. **Sound.** Layered roars, distant calls, rain on leaves, rising brass.

## 2. Core loop

Explore → spot fossil and egg signals on the minimap → **dig** (math) → **field lab**: splice DNA (fractions) → **incubator**: set temperature and time (place value, rounding, time) → **hatching** cinematic → **raise and befriend** (feeding uses division and multiplication) → **ride** to reach new regions → **build sanctuary pens** (area and perimeter) → visitors bring gems → new expeditions.

Storm events bring optional, gentle "fix the fence / restore the power" challenges.

**Keep from v2** (`legacy/Dino_Dig_3D.html`): shop and cosmetics, quests, minimap, day/night cycle, Super Dino mode, the five regions (Roar Volcano, Bone Yard, Nest Valley, Fossil Cliffs, Stone Circle), and the quick 6-question dig-site challenges as one mode among several.

## 3. Math design

### Grade 4 skills mapped to mechanics

| Skill | Mechanic |
|---|---|
| Multi-digit multiplication | Herd feeding (23 dinos × 14 ferns each); egg crates as arrays and area models |
| Division with remainders | Share 47 berries among 6 babies; the leftover goes to the runt, so the remainder means something |
| Adding and subtracting big numbers | Expedition supply ledger, visitor counts, museum donations |
| Fractions (equivalence, comparing, like denominators) | DNA splicing (fill a strand with 3/8 + 2/8), comparing amber samples, mixing incubator formula |
| Decimals as fractions | Lab scale readings (0.7 kg = 7/10 kg), measuring dino heights |
| Place value and rounding | Incubator dial set to the nearest 10 or 100; fossil age estimates |
| Measurement and conversions | Dino size cards (m ↔ cm, kg ↔ g, hours ↔ minutes for incubation) |
| Angles | Compass and steering puzzles ("turn 90° to reach the nest") |
| Area and perimeter | Building pens: a species needs X m² and you have Y m of fence |
| Factors and multiples | Arranging 24 eggs in equal rows; migration cycles that line up |

Answers come in by typing numbers or dragging manipulatives (number lines, fraction bars, area grids), not only by multiple choice.

### Adaptive engine

- About 30 fine-grained skills (for example "2-digit × 1-digit" or "divide with remainder, 1-digit divisor").
- For each skill, track accuracy over the last 10 attempts, median response time, hint use and when it was last practiced.
- A skill is **mastered** at 80% or better over the last 10, with at least 3 correct on 2 different days. Hinted answers count as half.
- Session mix: about 60% current focus skill, 25% spaced review of mastered skills (after 1, 3, 7 and 14 days) and 15% stretch. Always interleave problem types. In Taylor & Rohrer (2010), 4th graders who did mixed practice did far better on a next-day test than those who practiced one type at a time.
- Aim for 75–85% success. Ease off after 2 misses in a row. There is never a fail state.
- Hints come in 3 tiers: a nudge, then a visual model, then a worked example of a similar problem before a retry. A wrong answer gets a kind explanation, never a penalty.

### Motivation and pacing

- No timers by default. An optional "Storm Mode" adds gentle time pressure.
- Praise effort and strategy ("You used the array trick!").
- Tie rewards to the fantasy (new species, cosmetics, park buildings) rather than points alone. Streaks forgive missed days.
- Design for 15–25 minute sessions with natural stopping points such as a hatching or the end of a day. Show a gentle "Rangers rest too" prompt after about 30 minutes.

### Ranger HQ (progress screen for the owner)

A PIN-protected screen with a skill grid (learning / practicing / mastered), time played per day, an accuracy trend, a "needs help with" list, and a JSON or printable export. Everything stays local.

### Kid UX and accessibility

- Action buttons of 64–80 CSS px, a floating joystick that appears where the thumb lands, drag on the right side to orbit the camera, and an auto-follow camera. Use one context action button ("Dig", "Feed", "Ride") with Jump and Stomp as secondary buttons. Support gamepad and keyboard on desktop.
- Teach by doing in the first 3 minutes, one instruction at a time, with no walls of text.
- Read-aloud of every question and hint with `speechSynthesis`. On iOS it has to start from a tap.
- A readable font (Atkinson Hyperlegible or Lexend from Fontsource on npm), a dyslexia-friendly option and high contrast. Never show right or wrong by color alone; add ✓/✗ icons.
- Autosave after every challenge and on `visibilitychange`, with a versioned save format and an export/import save code.

## 4. Tech

- **Engine:** three.js r187 (`three@0.187.0`) using `three/webgpu` (WebGPURenderer and TSL), which falls back to WebGL 2 automatically. Post-processing goes through the TSL render pipeline, because EffectComposer and pmndrs/postprocessing don't run on WebGPURenderer. **Verify** the build file names in the installed package, since they have moved between releases.
- **Plan B:** WebGLRenderer with pmndrs/postprocessing at the same three.js version. Babylon.js 9.x is the runner-up engine (more built-in atmosphere and volumetrics) if three.js WebGPU turns into a blocker.
- **Vendoring:** install from npm and serve local copies through an import map (for example `./vendor/three/...`), so the game needs no CDN at runtime.
- **WebGPU support (Dec 2026):** Safari on iOS/iPadOS 26, and Chrome on Android 12+ with Qualcomm or ARM GPUs. Not yet on Samsung Xclipse GPUs or Firefox for Android. Treat WebGPU as the top-quality path and make WebGL 2 look great too.

### Rendering priorities (biggest payoff first)

1. HDRI image-based lighting, one sun with soft shadows, ACES or AgX tonemapping, warm golden-hour default.
2. Atmosphere: height and distance fog matched to the sky.
3. Subtle bloom and SMAA (TAA on desktop only).
4. Ambient occlusion: GTAO on High/Ultra only, plus AO baked into vertex colors for terrain and rocks.
5. Water: the reflective water addon on High and above, a cheap fresnel shader with scrolling normals on Low.
6. Foliage: instanced grass and ferns with wind (keep v2's player-push grass shader), density that fades with distance, and impostors for far trees.
7. Shadows: on mobile, one 2048 shadow map that follows the player; cascaded shadows on desktop only.
8. Particles: footstep dust, pollen in sunbeams, rain and splashes.

### Performance budgets (rules of thumb; verify on the actual device)

- Mid-range phone: 30–60 fps, DPR capped at 1.5–2 with a 0.7–1.0 render scale, about 150–250 draw calls, 300–500k visible triangles and under 150 MB of GPU textures. Use KTX2 textures where possible.
- Adaptive governor: average frame time over about 2 s. Step down in this order: render scale, AO, shadow size, bloom, foliage density, draw distance. Step back up when there is steady headroom. Presets: Auto (default), Ultra, High, Medium, Low.
- Loading: a cinematic title flyover while assets stream in.

### Build tooling

gltf-transform from npm (meshopt, texture resizing), Python with numpy, Pillow and OpenCV for textures and terrain bakes, and Playwright headless Chrome for screenshots and fps checks.

## 5. Assets

### Dinosaurs

- **Quaternius "Animated Dinosaur Pack" (CC0).** Six species: T-Rex, Velociraptor, Triceratops, Stegosaurus, Apatosaurus and Parasaurolophus. Each has Idle, Walk, Run, Attack, Jump and Death clips. Low-poly (one converted T-Rex was about 1.8k triangles with 29 bones).
  - Pack pages: https://quaternius.com/packs/animateddinosaurs.html and https://quaternius.itch.io/animated-lowpoly-dinosaurs (FBX/OBJ/Blend, no glTF)
  - GLB downloads: https://poly.pizza/bundle/Animated-Dinosaur-Bundle-SmoLdBLO2K
  - GLB mirror on GitHub (**verify** file names, clip names and sizes): https://github.com/SGTpepperoni94/quaternius-dinosaur-kit (release v1.0.0)
  - **Pitfall:** the FBX files carry IK constraints that three.js can't evaluate, which stretches the legs. Use baked GLBs and check the legs in a test scene. If only FBX is available, convert it with FBXLoader and GLTFExporter in headless Chrome (no Blender needed).
- **Quaternius "Dino" (CC0):** one cute animated dino, good for a mascot or pet: https://poly.pizza/m/wuerCFCWNR
- **Making them look premium in code:** blend Idle/Walk/Run by speed; add head look-at, breathing, tail sway, and foot IK with slope alignment. Use a custom skin shader with scale-normal detail, countershading (darker back, lighter belly), species patterns, rim light and wetness after rain. Make the giants really big, with camera shake and dust on their footsteps.
- **Avoid:** models copied from films or games (even if labeled CC-BY) and any model whose license isn't shown.

### Environment

- **Quaternius Stylized Nature MegaKit (CC0, glTF):** 68 free models (trees, plants, rocks): https://poly.pizza/bundle/Stylized-Nature-MegaKit-T34GZFA0fm and https://quaternius.com/packs/stylizednaturemegakit.html. Tint it toward deep tropical greens and add palms and cycads procedurally. Its trees carry a wind-weight vertex color that the wind shader can use.
- **Poly Haven (CC0 HDRIs, textures, models):** https://polyhaven.com. Files are served from dl.polyhaven.org, which needs an allowed domain.
- **ambientCG (CC0 PBR textures):** https://ambientcg.com
- **@pmndrs/assets (npm, CC0):** compressed HDRIs, textures and normal maps, installable from npm.
- **Procedural:** terrain from noise plus ridges, with materials splatted by slope and height; the volcano with lava and smoke; cliffs; tileable textures made in Python.

### Audio

- **Freesound (CC0; verify that each page still shows CC0):** "Dinosaur 2.wav" (ID 233277) and "Dinosaur 4.wav" (ID 233279) by JarredGibb; an elephant trumpet by D.jones (527845) for sauropods; pig snorts by JarredGibb (233183) for ceratopsians; a squeak by Breviceps (705839) for babies. Previews are public; originals need a Freesound login.
- **Avoid:** CC BY-NC sources and anything labeled with a film's name. Pixabay sounds are under the Pixabay license (not CC0), so use them only for personal play.
- **Music:** an original score made with Web Audio: pads, horn-like brass, timpani and strings around our own heroic motif (never the film theme). Layers swell for discoveries and hatchings.
- **Creature voices:** formant-filtered saw and noise layered with pitched-down animal calls and a sub-bass thump, plus convolution reverb. Predators rumble rather than shriek.
- **Ambience:** wind, rain and surf from filtered noise; FM-synth birds and insects; distant herd calls positioned in 3D.

## 6. Original equivalents (no franchise IP)

| Familiar element | Ours |
|---|---|
| The famous park name and logo | "Dino Dig: Fossil Isle", with our own amber-fossil emblem |
| The famous wooden gate | A basalt-and-bamboo arch with a carved sun-and-fern glyph |
| The film islands | "Ember Isle", with our five regions |
| Corporations and famous characters | The player is a Field Ranger; the mentor is an original character (for example Dr. Pip, a friendly paleontologist parrot or robot) |
| The theme music | Our own brass motif |
| Knock-out taming | Feed-and-befriend with a friendship meter |

## 7. Phased plan

| Phase | Scope | Wow moment |
|---|---|---|
| 0. Foundation | Pinned, vendored three.js; renderer with fallback; quality governor; versioned save system; asset loader; Playwright screenshot/fps harness | Runs at target fps on Low and on Ultra |
| 1. Vertical slice | One valley (about 300–400 m) with HDRI light, fog, water and foliage; three species (Triceratops, Parasaurolophus, Apatosaurus) with blended animation; division feeding mechanic plus one dig site; adaptive engine v1; read-aloud | Walking out of the jungle to a herd at sunset |
| 2. Hatchery | DNA lab (fractions), incubator (place value and rounding), hatching cinematic, raising babies, codex | Egg hatch with a camera move and a music swell |
| 3. Ride and explore | Riding, the other regions, non-violent T-Rex and raptor tension, angle and measurement puzzles | Riding an Apatosaurus across the valley |
| 4. Sanctuary | Pen building (area and perimeter), visitors, a multiplication and big-number economy | A park you built, seen from above |
| 5. Polish | Storms, photo mode, Ranger HQ, accessibility pass, device tuning | A rainstorm with lightning and roaring herds |

What buys the most perceived quality, in order: lighting, HDRI, tonemapping and fog; real animated dinosaurs with look-at and footstep effects; sound and music; camera work (low angles, shake, slow reveals); foliage density and wind; UI polish. Polygon count is far down the list.

## 8. Open decisions and things to verify

- **Player avatar:** a Field Ranger who befriends and rides dinosaurs (recommended in planning) or playing as a dinosaur like v2. Confirm with the owner once Phase 1 is playable.
- **Verify:** the GitHub GLB mirror's file names, clip names and sizes; each Freesound license; the r187 build file names; WebGPU on the brother's actual device (ask for the model only if something breaks).
- **Hosting for his brother:** a claude.ai artifact link or GitHub Pages (which needs a public repo on a free plan).
