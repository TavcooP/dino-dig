# Credits and licenses

List every third-party asset used in the game here, with its source URL and license. Prefer CC0. CC-BY assets also need a credit shown in the game's credits screen.

The licenses below were checked on Dec 21, 2026 against the files on disk: each package's `LICENSE` and `package.json`, and the dinosaur mirror's README and license files.

## Shipped with the game

| Asset | Author | Source | License | Used for |
|---|---|---|---|---|
| three.js r187 (`three@0.187.0`), minified into `vendor/three/` | three.js authors | https://github.com/mrdoob/three.js | MIT (`vendor/three/LICENSE`) | 3D engine, and the addons in `vendor/three/addons/` |
| Lexend (`@fontsource/lexend` 5.3.1) | The Lexend Project Authors | https://github.com/googlefonts/lexend, packaged by https://fontsource.org/fonts/lexend | SIL OFL 1.1 | Default font |
| Atkinson Hyperlegible (`@fontsource/atkinson-hyperlegible` 5.3.1) | Braille Institute of America, Inc. | https://github.com/google/fonts, packaged by https://fontsource.org/fonts/atkinson-hyperlegible | SIL OFL 1.1 | Font option in Settings |
| OpenDyslexic (`@fontsource/opendyslexic` 5.3.1) | Abbie Gonzalez | https://github.com/antijingoist/opendyslexic, packaged by https://fontsource.org/fonts/opendyslexic | SIL OFL 1.1, Reserved Font Name "OpenDyslexic" | Dyslexia-friendly font option |
| Triceratops, Parasaurolophus and Apatosaurus models, `assets/models/dinos/` | Quaternius | https://github.com/SGTpepperoni94/quaternius-dinosaur-kit (tag v1.0.0), a GLB mirror of the Quaternius pack (https://quaternius.com/) | CC0 1.0 | The three herds |

The fonts are the Latin-subset `.woff2` files in `vendor/fonts/`.

### Dinosaur models

- The mirror's `README.md` says: "Original animated dinosaur assets by [Quaternius](https://quaternius.com/), CC0 1.0 Universal. Source pack: Dinosaur Animated Pack - Dec 2018."
- Its `LICENSE.txt` (identical to its `sources/License.txt`) says "LowPoly Models by @Quaternius" and "License: CC0 1.0 Universal (CC0 1.0) Public Domain Dedication https://creativecommons.org/publicdomain/zero/1.0/". It also invites support at https://www.patreon.com/quaternius.
- Per its README, the mirror exported its GLBs from the original `.blend` files with Blender 4.2 LTS. We took `Triceratops.glb`, `Parasaurolophus.glb` and `Apatosaurus.glb` from its `models/` folder at tag v1.0.0 (commit `e6a974b`). Their SHA-256 sums match the mirror's `manifest.json`.
- `tools/prep-dinos.mjs` then removed the Attack and Death clips (the game never shows fighting or dying), dropped the species prefix from the clip names (`Triceratops_Walk` became `Walk`), and ran glTF-Transform's `dedup` and `prune`. Each shipped model keeps Idle, Walk, Run and Jump. Re-running those steps on the mirror's files reproduces the shipped models byte for byte. They ship as embedded glTF JSON (`assets/models/dinos/*.json`, written by `tools/glb-json.mjs`), because the claude.ai artifact host does not serve `.glb` files; the model data is unchanged.
- `docs/DESIGN.md` gives the pack page as https://quaternius.com/packs/animateddinosaurs.html. That page wasn't checked, because the cloud session can't reach quaternius.com.
- CC0 needs no credit, but credit Quaternius anyway.
- The kit's Stegosaurus, T. rex and Velociraptor (also CC0) aren't used yet.

### Fonts

- Each package's `LICENSE` is the SIL Open Font License 1.1 (https://openfontlicense.org), with these copyright notices:
  - Lexend: "Copyright 2019 The Lexend Project Authors (https://github.com/googlefonts/lexend)"
  - Atkinson Hyperlegible: "Copyright 2020 Braille Institute of America, Inc."
  - OpenDyslexic: "Copyright (c) 2019-07-29, Abbie Gonzalez (https://abbiecod.es|support@abbiecod.es), with Reserved Font Name OpenDyslexic. Copyright (c) 12/2012 - 2019"
- `tools/vendor.mjs` copies the files unchanged; they are byte-identical to the files in the npm packages. Under the OFL a modified OpenDyslexic (re-subset or converted, for example) can't keep that name, so keep using the files as published.
- The font files carry their copyright line in their built-in metadata. Lexend and Atkinson also carry an OFL link, and OpenDyslexic the license summary. The full license text ships next to them as `vendor/fonts/<name>-LICENSE.txt`, copied unchanged from each package by `tools/vendor.mjs`.

### three.js

- `vendor/three/LICENSE` is the package's MIT license, copied unchanged. The minifier drops the original `@license` comments, so each vendored file starts with a short `three.js r187 (MIT)` header instead. Keep `vendor/three/LICENSE` in any published build.
- three.js includes bryc's cyrb53 hash function (public domain, "Attribution appreciated").

## Build and test tools (not shipped to players)

| Tool | Version | Author | Source | License | Used for |
|---|---|---|---|---|---|
| esbuild | 0.25.12 | Evan Wallace | https://github.com/evanw/esbuild | MIT | Minifying three.js (`tools/vendor.mjs`) |
| @gltf-transform/core and @gltf-transform/functions | 4.2.1 | Don McCurdy | https://github.com/donmccurdy/glTF-Transform | MIT | Cleaning up the dinosaur models (`tools/prep-dinos.mjs`) |
| NumPy | 2.5.3 | NumPy Developers | https://github.com/numpy/numpy | BSD-3-Clause (bundled parts: 0BSD, MIT, Zlib, CC0-1.0) | Texture generator (`tools/make-textures.py`) |
| Pillow | 13.0.0.post1 | Jeffrey 'Alex' Clark and contributors | https://github.com/python-pillow/Pillow | MIT-CMU | Texture generator (`tools/make-textures.py`) |
| Playwright | 1.63.0 | Microsoft Corporation | https://github.com/microsoft/playwright | Apache-2.0 | Screenshot and fps harness (`tools/harness.mjs`) |

- esbuild and glTF-Transform are pinned in `package.json`. NumPy, Pillow and Playwright come preinstalled in the cloud session and aren't pinned; the versions above are the ones installed on Dec 21, 2026.
- The npm packages' own dependencies are under MIT, ISC, 0BSD or Apache-2.0, plus libvips (LGPL-3.0-or-later), which comes with sharp through @gltf-transform/functions. None of them ship.

## Made for this project (not third-party)

- **Textures** in `assets/textures/` (ground, rock, bark, plants and water normals) are generated by `tools/make-textures.py` from seeded procedural noise. No photos or downloaded textures.
- **Music and sound** are synthesized live with Web Audio in `src/audio/audio.js`: an original theme, island ambience, dinosaur calls, footsteps and interface sounds. There are no audio files in the repo.
- **Dr. Pip and the Field Ranger** are built in code from simple three.js shapes (`src/game/pip.js`, `src/player/ranger.js`).
- **Fossils** are built in code from simple shapes, with original facts (`src/game/fossils.js`).
- **Read-aloud** uses the speech voices built into the browser or device, through the Web Speech API (`src/audio/speech.js`). Only on-device voices are used, so the text never leaves the device. No voice recordings ship with the game.
- The world (terrain, sky, water, plants and props), the dinosaurs' skin shading, the picture hints, the math problems and the story are also original, made in code for this project. Icons are emoji, drawn by the device's own emoji font.

## Earlier versions (`legacy/`)

These are for reference only and aren't part of the new game. `Dino_Dig_3D.html` loads three.js r128 and its GLTFLoader from cdnjs and jsDelivr, and both files load the Fredoka font from Google Fonts. Those are CDN links, not files in this repo, and their licenses weren't re-checked. Everything else in `legacy/` was made for this project.
