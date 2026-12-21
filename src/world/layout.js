// The Phase 1 valley ("Fossil Valley" on Ember Isle). Units are meters; north is -Z, east is +X.
// The player starts in the jungle on the southern plateau and walks north to the overlook,
// where the valley opens up at sunset with the herds below.
import { smoothPath } from '../engine/util.js';

export const WATER_LEVEL = 0;

export const SPOTS = {
  spawn: { x: 3, z: 198, yaw: Math.PI }, // yaw PI faces north (-Z)
  overlook: { x: -3, z: 97 },
  revealLine: 113, // crossing this z (heading north) triggers the reveal
  camp: { x: 46, z: 48 },
  pen: { x: 76, z: 24 },
  dig: { x: -62, z: 60 },
  lake: { x: -32, z: -72, r: 50 },
  volcano: { x: -150, z: -380 },
};

const raw = {
  jungleTrail: [[3, 214], [5, 196], [8, 182], [1, 166], [-4, 152], [3, 138], [5, 126], [-1, 112], [-3, 99]],
  rimPath: [[-3, 99], [8, 101], [20, 100], [30, 97]],
  ramp: [[30, 97], [35, 86], [39, 74], [43, 62], [46, 50]],
  toPen: [[46, 50], [58, 40], [68, 31], [76, 25]],
  toDig: [[46, 50], [30, 56], [10, 60], [-14, 63], [-38, 64], [-60, 61]],
  toLake: [[46, 50], [36, 30], [20, 8], [4, -14], [-8, -28]],
};
export const PATHS = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, smoothPath(v, 6)]));

// River: inflow from the north-west mountains into the lake, outflow east through a gorge.
export const RIVERS = [
  smoothPath([[-330, -260], [-250, -205], [-190, -160], [-140, -128], [-100, -104], [-66, -86], [-40, -76]], 8),
  smoothPath([[-10, -64], [28, -54], [62, -34], [104, -38], [150, -22], [196, -4], [250, 6], [330, 22]], 8),
];

// Herd home areas (centers the herds wander around).
// The sauropods graze in front of the lake, right in view of the overlook.
export const HERDS = {
  apatosaurus: { x: -40, z: 22, r: 22 },
  triceratops: { x: 100, z: -12, r: 32 },
  parasaurolophus: { x: -122, z: 18, r: 28 },
};
