# Earlier versions (reference only)

These are the two versions built before this repo existed. Open either file in a browser to play it. Don't edit them; the new game lives at the repo root.

## Dino_Dig_Math.html (v1, 2D)

A single-page quiz game for 4th graders. Five dig sites, each a round of 6 multiple-choice questions with hints and no penalties:

- Roar Times: multiplication
- Big Bone Numbers: adding and subtracting big numbers
- Nest Sharing: division (with remainders at the top level)
- Fraction Fossils: fractions (reading fraction bars, equivalent fractions, adding like denominators)
- Rounding Rocks: place value and rounding

Each site has 3 difficulty levels that unlock as you finish digs. Finishing a round earns 1–3 stars (by first-try answers) and hatches a dinosaur for the collection shelf (Triceratops, Brachiosaurus, Stegosaurus, T. rex). Progress is saved in localStorage under `dinodig`.

## Dino_Dig_3D.html (v2, 3D open world)

One self-contained HTML file (about 3.8 MB). It loads three.js r128 from cdnjs and GLTFLoader from jsDelivr.

- **Dinosaurs:** you pick one of four to play as. The models are simple Blender-made GLBs embedded as base64 (`DGLB`), with four leg bones swung in code. Procedural fallback models are built in code (`dino2`).
- **World:** a play area about 110 m across, with procedural terrain with canvas-generated textures, instanced grass with a wind and player-push shader, ponds with ripples, trees, ferns, berry bushes, rocks, flying pterosaurs, a day/night cycle with stars, fog and a sky dome.
- **Math:** the same five topics and question generators as v1, placed as glowing-ring dig sites (Roar Volcano, Bone Yard, Nest Valley, Fossil Cliffs, Stone Circle). Walk in and press OK for a 6-question round.
- **Controls:** touch joystick plus OK, Stomp, Chomp and Jump buttons; keyboard (WASD or arrow keys, Enter/E, Space, Z, X).
- **Systems:** stamina; an energy bar filled by eating that triggers "Super Dino" (speed, smashing through trees and rocks, wider gem pickup); gems and bones; a cosmetic shop (colors, hats, glasses, clothes); rotating quests; a minimap; a menu with dino facts, a journal and settings (graphics presets, day/night, sound). Progress is saved in localStorage under `dinodig3d`.
