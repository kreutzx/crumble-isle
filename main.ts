// Crumble Isle's hand-in program (Node 22.18+, standard library only).
//
// The playable entry is the static game in ./game and the four real renders in ./screenshots.
// This program copies both beside the dossier directory and writes dossier.json with the
// vendored make.fun library, so the judge can read the game's source outline and its images.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//   node serve.ts        # play it at http://localhost:8080

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');

if (!existsSync(join(gameDir, 'index.html'))) {
  console.error('main.ts: game/index.html is missing; nothing to hand in.');
  process.exit(1);
}

mkdirSync(out, { recursive: true });

// Replace an earlier copy so a stale file can never sneak into the dossier.
const outGame = join(out, 'game');
const outShots = join(out, 'screenshots');
rmSync(outGame, { recursive: true, force: true });
rmSync(outShots, { recursive: true, force: true });
cpSync(gameDir, outGame, { recursive: true });
mkdirSync(outShots, { recursive: true });
if (existsSync(shotsDir)) cpSync(shotsDir, outShots, { recursive: true });

// The same caps the bounty's gate applies: only text_max_bytes shapes the dossier, the rest
// refuse an entry the scorer would refuse rather than letting it through here.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);

const shotCount = readdirSync(outShots).filter((name) => /\.(png|jpe?g)$/i.test(name)).length;
console.log(`Crumble Isle handed in: game/ and ${shotCount} screenshots -> ${out}, dossier.json written.`);
