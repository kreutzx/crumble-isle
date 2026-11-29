# Crumble Isle

[![Make Minecraft (with a twist!)](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01)
[![Crumble Isle rank](https://make.fun/badge/make-minecraft-01/kreutzx/crumble-isle/rank.svg)](https://make.fun/bounty/make-minecraft-01)
[![Crumble Isle reward](https://make.fun/badge/make-minecraft-01/kreutzx/crumble-isle/reward.svg)](https://make.fun/bounty/make-minecraft-01)

Crumble Isle is a first-person voxel sandbox on a floating island in the sky, and your ground is on a clock. Mine turf, loam, stone, bark, leaves, sand and glowing crystal ore; build planks, glass and lanterns into bridges over the void; and hunt the 8 Sky Gems that drift on three kinds of themed shard — frost, ember and crystal — beyond the rim.

The first gem waits just past the rim for a quick early win. The island gives you 30 seconds before the first rumble shakes its outermost ring: the rock cracks with glowing orange seams, shudders for three seconds, then breaks away and falls into the void. From your second gem on the interval tightens along a 20s-to-12s curve. New gem shards appear further out as the island shrinks, so the only way to reach them is to spend what you mined on bridges and platforms built over empty air. Void Wisps stay away until you have two gems, and the first storm gust holds off for two minutes.

## Systems

- **Crystal shards** are a second currency. Crystal ore blocks glow in the rock and drop 3 shards each. Carry them to the **Sky Forge** at the island core (press `E` nearby) and buy a faster pickaxe, a glide cloak, or a gem magnet.
- **Void Wisps** gather on the outer shards and drift toward you once you carry two gems. A touch costs one of your three hearts and throws you backward; escape one and it counts as a dodge for the achievements.
- **Storm gusts** build every ninety seconds after the opening two minutes. A warning banner and racing dust precede a three-second sideways shove that can walk you off a bridge.
- **Falling** costs a heart and respawns you at the core. The run only ends at zero hearts, or when the crumble reaches the core.
- **Achievements** (First Gem, Bridge Builder, Survivor, Wisp Dodger, Rich) unlock with toasts and stay listed at the top right.
- **Best score and best time** persist in `localStorage` and appear on the title screen.
- **Settings** cover mouse sensitivity, master volume and graphics quality (which scales particle density). A help sheet lists controls and goals.

Score is gems × 100 + blocks placed × 5 + crystal shards mined × 2. Collect all eight gems to win: the sky is yours and the isle is saved.

Everything is original and made in code: the procedural block and shard textures, the seeded island, the shifting sky dome, drifting voxel clouds, particles, the Sky Forge prop, and every sound — ambient pad, mining, placement, collapse rumble, gem chime, wisp hum, storm wind, hearts, forge and achievements — synthesized with WebAudio. Three.js is vendored locally; nothing is fetched from the network.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Mouse | Look (click to lock the pointer) |
| `Space` | Jump; hold in mid-air to glide once the cloak is forged |
| Left click | Mine the targeted block |
| Right click | Place the selected block |
| `1` – `9` | Choose a hotbar block |
| Mouse wheel | Cycle the hotbar |
| `E` | Open the Sky Forge when near it |
| `H` | Help |
| `P` / `Esc` | Pause and resume |

## How to run

Node 22.18 or later, and a desktop browser.

```sh
node serve.ts
```

Then open <http://localhost:8080>. The game is plain static files under `game/` — no build step, no network requests.

The four screenshots are real renders of played moments: the title, the crumbling rim mid-run, a gem pickup with a wisp closing in, and the win screen. They are reached with `?shot=title|twist|gem|win&seed=7` (see `shots.json`). Regenerate them by loading those URLs in a browser and capturing the frame, or run `node tools/capture.mjs` against a headless Chrome started with `--remote-debugging-port=9222` to write all four at 1600×900.

To hand in the entry:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` into `out/` and writes `out/dossier.json`.
