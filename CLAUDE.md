# Dino Dig: project brief for Claude

Read this first in every session. It carries over everything decided before this repo existed. Planning happened in a claude.ai chat on Dec 20, 2026.

## The project

Dino Dig is a 3D dinosaur adventure game that teaches 4th grade math. The owner (GitHub: TavcooP) is making it for his little brother, who is about 9–10 and working at a 4th grade level. It runs in the browser, phone and tablet first, with computers supported too.

The goal is "AAA vibes": the feel of Jurassic Park / Jurassic World and ARK, with top-notch graphics, sound and features. That means awe, scale, a lush mysterious island, hatching eggs, and befriending and riding dinosaurs. Math should be the way you play, not a quiz bolted on top.

## How the owner wants to work

- Claude does all the legwork: research, design, code, art, audio and testing. Subagents are fine.
- Come to the owner only for yes/no approvals, or when something really needs his input. He is usually on his phone, so keep updates short and plain.
- Show progress early (a playable link or screenshots), then iterate. The look can be tweaked as we go.
- **Keep session usage low** (his request, Dec 21, 2026): same quality, less waste. Use at most one or two focused subagents, and only for big independent jobs. Keep tool output short (grep, tail), don't re-read big files, run browser tests in the background and print only summary lines. Before the context gets long, update the status below and suggest a fresh session.

## Decisions already approved (Dec 20, 2026)

- **Network access while building: yes.** The default cloud environment reaches npm and GitHub. If you need other hosts (for example dl.polyhaven.org, freesound.org / cdn.freesound.org, static.poly.pizza or cdn.jsdelivr.net), propose an environment change and the owner will approve the card.
- **Target device:** his brother's device runs the newest OS. The exact model is unknown. Assume WebGPU is available on it (Safari on iOS/iPadOS 26 or current Android Chrome), but keep the WebGL 2 fallback looking good.
- **Art direction: stylized-realistic.** Use realistic lighting, sky, fog, water and sound with clean, slightly stylized dinosaurs. Don't attempt photo-real.
- **No accounts, no backend, no ads and no data collection.** Progress saves locally on the device.

## Hard rules

- **Kid-friendly:** thrills, never gore or horror. No death or combat: predators get scared off or lose interest. Mistakes never cost progress.
- **Original only:** no Jurassic Park / Jurassic World or ARK names, logos, music, gate, characters or designs. Don't use models copied from films or games, even if they are labeled CC-BY. See the table of original equivalents in `docs/DESIGN.md`.
- **Licenses:** prefer CC0. Use CC-BY only with credit. Record every third-party asset (source URL and license) in `docs/CREDITS.md`.
- **Pin versions:** three.js r187 is `three@0.187.0`. Don't upgrade mid-project.

## Repo layout

- `legacy/`: the two earlier versions, kept for reference (see `legacy/README.md`). Don't edit them.
- `docs/DESIGN.md`: the build blueprint covering tech, assets, game design, the math engine and the phased plan.
- `docs/CREDITS.md`: third-party assets and their licenses.
- The game: `index.html`, `styles/`, `src/`, `assets/` and `vendor/` (three.js r187 and fonts, made by `npm run vendor`). Test tools are in `tools/`. `README.md` explains running, controls and testing.

## Status and next step (updated Dec 21, 2026)

All work through Dec 21 is merged into `main`; the old work branch, `claude/serene-cerf-py2086`, was merged by pull request. **Starting a new session:** check out `main`, make a new branch for the next step, and pick up at "Next, in order" below.

- **Phase 0 is done:** vendored three.js r187 and fonts, a WebGPU renderer with WebGL 2 fallback and post effects, a quality governor, local saves with save codes, and an asset loader.
- **The Phase 1 slice is playable:** title, then Dr. Pip's intro, the jungle trail, the sunset reveal over the Apatosaurus herd, Ranger Camp, Baby Pen feeding (division by dealing berries out), the Dig Site (six mixed problems uncover a fossil), then free play. The math engine has 30 grade-4 skills and hint tiers. There is read-aloud (on-device voices only), a Field Guide, and settings and save menus.
- **Code review fixes are in (Dec 21):** crash-safe story beats (`Game.guard`), the ranger walks to activities, the menu pauses activities, the fossil glow no longer needs an extra light, the frill is fixed, bad values fall back safely, and input, audio and speech issues are fixed. The feeding smoke test passes. The dig flow and WebGL haven't been re-tested since.
- **Docs:** `README.md` and `docs/CREDITS.md` (assets and licenses verified).
- **Dec 21, later:** the dig flow and WebGL are re-tested at 390×844 (all pass). Fixed the dig card on phones: the six squares now sit in one short row, so the question shows.
- **Playable artifact (private to the owner):** https://claude.ai/artifact/WVsARuDXuFPGEQKYYL4V5U (slug `eee0c2af-1d6f-4621-9080-686f93ece9bb`). To update it, run `publish_files` with that slug and the current version (`get_artifact`); patch mode keeps the other files, so list only the changed ones, using the same paths as in the repo. The host doesn't serve `.glb`, so the models ship as embedded glTF JSON (`assets/models/dinos/*.json`, from `tools/glb-json.mjs`), and `assets.gltf()` rebuilds the GLB in memory.

- **Step 3 (performance) is done:** each dinosaur's parts merge into one skinned mesh at load (`mergeParts` in `src/creatures/dino.js`), and the Ranger and Pip merge into one mesh per moving joint (`src/engine/merge.js`). Free play went from 423 to 294 draw calls. Triangles are still about 1.0M; the biggest are grass (about 257k) and canopy trunks (about 109k), so cut those next if phones struggle.
- **Noticed, not yet fixed:** the dug-up fossil looks like a flat white cut-out in the reveal shot. It could use real bone shading or depth.

- **Step 4 (ambient life and picture-hint QA) is done (Dec 21):** `src/world/ambient.js` adds fireflies (billboards in the jungle, fade out in the open, count follows the quality `foliage` setting) and three bird flocks circling the valley (one merged mesh, flapped on the CPU). It is 2 draw calls and works on WebGPU and WebGL 2. The picture hints in `src/ui/visuals.js` were fixed from the sheet check (`tools/scenes/cards.html?mode=sheet&levels=1,2,3&seeds=1-20`): 1,800 cards now show no cut-off, overlapping or too-small (under 11px) text. The place-value chart now uses H/T/O letters with period brackets, and the timeline shows 12 instead of 0 for the 12 o'clock hour.
- **Birds are still small specks from the overlook.** If the owner wants them more noticeable, raise `size` or lower `lift` in `buildBirds`.

- **Hosting (Dec 22):** `.github/workflows/pages.yml` deploys only the game files (5.6 MB: `index.html`, `styles/`, `src/`, `assets/`, `vendor/`) to GitHub Pages on each push to `main`. The bundle was loaded standalone in headless Chrome with no missing files or errors. It only works once the repo is public (free plan) and Settings > Pages > Source is "GitHub Actions"; this session can't change either. No CC-BY assets are used, so no credits screen is needed yet. Until then, the claude.ai artifact (private) is the playable link.

Next, in order (steps 1–4 are done):
5. Phase 2 from `docs/DESIGN.md`. Smaller loose ends first if wanted: the fossil looks flat in the reveal shot, and trim grass and canopy trunk triangles if phones struggle.

## Testing and delivering builds

- Quick test runs: `node tools/flow.mjs "<url query>" <tag> <width> <height> tools/flows/<flow>.mjs [webgl]`. Screenshots go to `$OUT` (default `/tmp/dino-dig-shots`). The flows are:
  - `feed-start`: smoke test.
  - `reveal`: joystick and the reveal.
  - `probe`: draw calls by object.
  - `dig`: all six dig squares (one wrong first, to see the hints), the fossil, and the return to free play.
  - `ambient`: fireflies on the jungle trail, then the bird flocks (far and close) from the overlook. Use `obj=free`.

  Set `PORT=…` to run two at once. Set `CSP=1` to serve with a policy like the artifact host's.

  `tools/harness.mjs` (`npm run test:game`) has more flows but has never been run to the end.
- Headless WebGPU runs at about 0.3–1.5 fps, so use `?fresh&maxdt=1` and long timeouts.
  - URL parameters: `fresh`, `obj=reveal|camp|feed|dig|free`, `at=x,z,yaw`, `q=<quality>`, `webgl`, `maxdt`.
  - Page hooks: `window.__game`, `window.__stats` (fps, calls, tris, err), `window.__ready` and `window.__started`.
- Test before showing anything. Run the game in headless Chrome (Playwright) at a phone size (for example 390×844) and a desktop size, capture screenshots, check the console for errors, and log fps.
- Commit and push each working milestone with a clear message.
- To give the owner something playable, publish the game as a claude.ai artifact if the session can. The limits are 64 MiB total, 32 MiB per file and 256 files, so keep assets well under that (about 15–30 MB). Hosting on GitHub Pages is an option to discuss later; on a free GitHub plan it needs a public repo.
