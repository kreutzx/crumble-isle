# Crumble Isle

[![Make Minecraft (with a twist!)](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01)
[![Crumble Isle rank](https://make.fun/badge/make-minecraft-01/kreutzx/crumble-isle/rank.svg)](https://make.fun/bounty/make-minecraft-01)
[![Crumble Isle reward](https://make.fun/badge/make-minecraft-01/kreutzx/crumble-isle/reward.svg)](https://make.fun/bounty/make-minecraft-01)

Crumble Isle is a first-person voxel sandbox on a floating island in the sky, and your ground is on a clock. You mine the island's turf, loam, stone, bark, leaves and sand, place them anywhere, and hunt the Sky Gems that drift on small rock shards beyond the rim. Every twenty seconds a rumble shakes the outermost ring: the rock cracks, shudders for three seconds, then breaks away and falls into the void, so the island shrinks ring by ring toward its core. New gem shards appear further out as it goes, which means the only way to reach them is to spend what you mined on bridges and platforms built over empty air. Score is gems × 100 plus blocks placed × 5; collect all eight gems to win, and lose if you step into the void or the crumble reaches the core.

Everything here is original and made in code: the procedural block textures (turf, loam, stone, bark rings, leaves, sand, glowing crystal ore), the seeded island, the sky gradient, drifting voxel clouds and distance fog, and every sound, synthesized with WebAudio (mining thock, placement click, crack rumble, falling whoosh, gem chime, win jingle, lose tone and a quiet pentatonic music loop).

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Mouse | Look (click to lock the pointer) |
| `Space` | Jump |
| Left click | Mine the targeted block |
| Right click | Place the selected block |
| `1` – `6` | Choose a hotbar block |
| `P` / `Esc` | Pause and resume |

## How to run

Node 22.18 or later, and a desktop browser.

```sh
node serve.ts
```

Then open <http://localhost:8080>. The game is plain static files under `game/` — no build step, no network requests; Three.js is vendored locally as a minified module under `game/vendor/`.

To hand in the entry:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` into `out/` and writes `out/dossier.json`.
