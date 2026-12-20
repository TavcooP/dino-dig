# Dino Dig: project brief for Claude

Read this first in every session. It carries over everything decided before this repo existed. Planning happened in a claude.ai chat on Dec 20, 2026.

## The project

Dino Dig is a 3D dinosaur adventure game that teaches 4th grade math. The owner (GitHub: TavcooP) is making it for his little brother, who is about 9–10 and working at a 4th grade level. It runs in the browser, phone and tablet first, with computers supported too.

The goal is "AAA vibes": the feel of Jurassic Park / Jurassic World and ARK, with top-notch graphics, sound and features. That means awe, scale, a lush mysterious island, hatching eggs, and befriending and riding dinosaurs. Math should be the way you play, not a quiz bolted on top.

## How the owner wants to work

- Claude does all the legwork: research, design, code, art, audio and testing. Subagents are fine.
- Come to the owner only for yes/no approvals, or when something really needs his input. He is usually on his phone, so keep updates short and plain.
- Show progress early (a playable link or screenshots), then iterate. The look can be tweaked as we go.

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
- The new game goes in `index.html`, `src/` and `assets/` at the repo root. Create them in Phase 0.

## Status and next step

- Planning is done. There is no new game code yet.
- **Next:** Phase 0 (foundation), then Phase 1 (vertical slice), both described in `docs/DESIGN.md`. Phase 1 should deliver the "first reveal": walking out of the jungle to see a herd at sunset, plus one math mechanic working from start to finish.

## Testing and delivering builds

- Test before showing anything. Run the game in headless Chrome (Playwright) at a phone size (for example 390×844) and a desktop size, capture screenshots, check the console for errors, and log fps.
- Commit and push each working milestone with a clear message.
- To give the owner something playable, publish the game as a claude.ai artifact if the session can. The limits are 64 MiB total, 32 MiB per file and 256 files, so keep assets well under that (about 15–30 MB). Hosting on GitHub Pages is an option to discuss later; on a free GitHub plan it needs a public repo.
