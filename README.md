# Dino Dig: Fossil Isle

A 3D dinosaur adventure that teaches 4th grade math, made for a little brother who's working at a 4th grade level. You're a Field Ranger on Ember Isle, with Dr. Pip, a parrot paleontologist, riding on your shoulder. You share berries fairly with baby dinosaurs, dig up fossils and explore a valley full of herds at sunset. Math is how you play, and mistakes never cost progress.

It runs in the browser, phones and tablets first, and computers work too. It uses WebGPU where the browser has it and falls back to WebGL 2.

Status: work in progress. The build plan is in `docs/DESIGN.md`.

## Run it on your computer

You need Node.js 18 or newer.

```sh
npm install
npm run vendor   # only if the vendor/ folder is missing
npm run serve
```

Then open http://localhost:8080. To use a different port, run `npm run serve -- 9000`.

Open the game through the server. Double-clicking `index.html` won't work, because browsers block the game's modules and models on `file://` pages. The server only answers on the computer it runs on, so a phone on your Wi-Fi can't reach it.

## Controls

| | Touch | Keyboard and mouse | Gamepad |
|---|---|---|---|
| Move | Touch the left side and a joystick appears under your thumb | WASD or arrow keys (hold Shift to walk) | Left stick |
| Look around | Drag on the right side | Drag with the mouse; the wheel zooms | Right stick |
| Action (Talk, Feed, Dig, Look) | Action button | E or Enter | B or X |
| Jump | Jump button | Space | A |
| Menu | ☰ button | Esc | Start |

Gamepad buttons use Xbox names. On a PlayStation pad they're Cross to jump, Circle or Square for action, and Options for the menu.

## Where things live

| Path | What's there |
|---|---|
| `index.html`, `styles/`, `src/main.js` | The page, its styles, and the startup code (save, renderer, world, game loop) |
| `src/engine/` | Renderer (WebGPU with a WebGL 2 fallback), quality presets, asset loader, save system, helpers |
| `src/world/` | Terrain, sky, water, plants, props and the valley layout |
| `src/creatures/` | Dinosaur models and herd behavior |
| `src/player/` | The Field Ranger, the camera and input |
| `src/math/` | Grade 4 skills and the adaptive practice engine |
| `src/ui/` | Title screen, HUD, menu, math cards and picture hints |
| `src/audio/` | Synthesized music and sound, and read-aloud |
| `src/game/` | Story and objectives, feeding, the dig site, fossils and Dr. Pip |
| `assets/` | Dinosaur models (`models/dinos/`) and generated textures (`textures/`) |
| `vendor/` | three.js r187 and the fonts, copied from npm by `npm run vendor` so the game needs no CDN |
| `tools/` | Local server, vendoring, model and texture prep, tests, and test pages (`tools/scenes/`) |
| `docs/` | `DESIGN.md` (the blueprint and plan) and `CREDITS.md` (third-party assets and licenses) |
| `legacy/` | The two earlier versions, for reference only |
| `CLAUDE.md` | The project brief for Claude sessions |

## Testing

| Command | What it does |
|---|---|
| `npm run test:math` | Checks every math skill at every level: problems are valid, right answers count as right, wrong answers get an explanation, and the adaptive engine behaves. Fast, with no browser. |
| `npm run test:shots` | Runs `tools/harness.mjs`, which boots the game in headless Chromium at phone (390×844) and desktop (1280×720) sizes and plays scripted flows. It saves screenshots, plus a `summary.json` of console errors, failed requests and fps, in `test-results/harness/`. |
| `npm run test:game` | Same as `test:shots`. |

Harness options go after `--`, for example `npm run test:shots -- --flow all --backends webgpu,webgl`. The flows are `boot` (the default), `reveal`, `feed`, `dig` and `all`. The harness is slow, because headless WebGPU runs at about 1 fps. It needs Playwright and its Chromium, which come preinstalled in Claude's cloud sessions but aren't in `package.json`.

`tools/scenes/` has test pages for single parts of the game (math cards, dinosaurs, sky and world), for example http://localhost:8080/tools/scenes/dinos.html.

These URL options help with testing:

- `?fresh` starts a new game that doesn't load or save progress.
- `?webgl` forces the WebGL 2 fallback.
- `?q=low` (or `medium`, `high`, `ultra`) picks a quality preset instead of `auto`.
- `?obj=camp` (or `reveal`, `feed`, `dig`, `free`) starts at a story step.
- `?at=x,z,yaw` starts at a spot on the map.
- `?maxdt=1` allows long frame steps; the harness uses it.

## Privacy

There are no accounts, no backend, no ads and no data collection. The game only loads its own files.

- Progress saves automatically in the browser on this device. The save holds only game progress, settings and math practice stats, with no names.
- To move progress to another device, open Menu → Save and copy the save code. Then paste it under "Load a save code" on the other device.
- When the game runs as a claude.ai artifact, it also hands its save to the claude.ai page, so progress survives an update.
- Read-aloud uses only the voices built into the device. Browsers also list some cloud voices (for example Chrome's "Google" voices on computers); the game skips those, so the words being read never leave the device. If a device has no on-device English voice, read-aloud is turned off.

## Credits

Third-party assets (three.js, three fonts and the Quaternius dinosaur models) and their licenses are listed in `docs/CREDITS.md`. Everything else was made for this project.
