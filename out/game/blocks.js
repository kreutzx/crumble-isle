// Block types and the procedural texture atlas. Every tile here is painted on a canvas at load
// time: turf, loam, stone, bark (side and rings), leaves, sand, crystal ore, planks, glass, a
// lantern, three themed shard palettes (frost, ember, crystal), forge metal and the crack overlay.
// Nothing is loaded from disk or the network.
import * as THREE from 'three';

const TILE = 32;
const COLS = 8;
const ROWS = 3;
const RES = 16;

/** A small deterministic PRNG so every seed paints the same textures. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rng, list) => list[Math.floor(rng() * list.length)];

/** Paints one 16x16 logical tile, scaled 2x into the atlas. */
function paint(put, rng, fn) {
  fn((x, y, color) => {
    if (x < 0 || y < 0 || x >= RES || y >= RES) return;
    put(x, y, color);
  }, rng);
}

const TURF = ['#6fbf4a', '#65b344', '#7bcc52', '#58a63c', '#86d45c'];
const DIRT = ['#8a5a35', '#7c4f2e', '#95633b', '#6f4628', '#9c6a41'];
const LOAM = ['#8a5a35', '#7b4d2c', '#96643c', '#684125', '#a06d45'];
const STONE = ['#8b8f92', '#7e8386', '#979b9d', '#6f7477', '#a3a6a7'];
const BARK = ['#7a4d2a', '#6a4224', '#87582f', '#5c391f', '#94643a'];
const LEAF = ['#3f7d34', '#356d2c', '#4b8d3d', '#2c5d27', '#5a9c46'];
const SAND = ['#e8d49a', '#e0c98a', '#f0dfae', '#d6bd7e', '#f7e7bb'];
const ORE = ['#2f3b47', '#26313b', '#394857', '#1f2932'];
const GEM = ['#7df6e1', '#b8fff2', '#3fd3c4', '#25a9a1', '#e6fffb'];
const PLANK = ['#c39355', '#b3854a', '#d3a462', '#a77a42', '#e0b574'];
const FROST = ['#d9ecff', '#c3ddf7', '#eaf6ff', '#b3d0ec', '#f7fcff'];
const EMBER = ['#4a3038', '#3d262d', '#573a42', '#2f1e24', '#6b4449'];
const CRYSTAL = ['#5a4b8a', '#6e5da6', '#4b3f77', '#8574bf', '#3f3567'];

function jaggedTop(put, rng, colors, rows, topFn) {
  for (let x = 0; x < RES; x++) {
    const depth = rows + Math.floor(rng() * 2);
    for (let y = 0; y < RES; y++) {
      if (y < depth) put(x, y, pick(rng, colors));
      else put(x, y, topFn ? topFn(x, y) : pick(rng, DIRT));
    }
  }
}

function noiseFill(put, rng, colors) {
  for (let y = 0; y < RES; y++) {
    for (let x = 0; x < RES; x++) put(x, y, pick(rng, colors));
  }
}

/**
 * Builds the atlas texture and its per-tile UVs. Tile indices are shared with the block definitions
 * below, with the shard themes and with the crack overlay.
 */
export function makeAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * TILE;
  canvas.height = ROWS * TILE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const icons = [];
  const rng = mulberry32(0x5eedc0de);

  const tile = (index, painter) => {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const tc = document.createElement('canvas');
    tc.width = TILE;
    tc.height = TILE;
    const tctx = tc.getContext('2d');
    tctx.imageSmoothingEnabled = false;
    const put = (x, y, color) => {
      tctx.fillStyle = color;
      tctx.fillRect(x * 2, y * 2, 2, 2);
    };
    paint(put, rng, painter);
    ctx.drawImage(tc, col * TILE, row * TILE);
    icons.push(tc);
  };

  // 0: turf, seen from above
  tile(0, (p) => {
    noiseFill(p, rng, TURF);
    for (let i = 0; i < 22; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), pick(rng, ['#a5e77a', '#4f9d38']));
    for (let i = 0; i < 7; i++) {
      const x = Math.floor(rng() * (RES - 2));
      const y = Math.floor(rng() * (RES - 2));
      p(x, y, '#4a9334');
      p(x + 1, y, '#4a9334');
      p(x, y + 1, '#4a9334');
    }
  });

  // 1: turf from the side, a grass lid over loam
  tile(1, (p) => {
    jaggedTop(p, rng, TURF, 5, () => pick(rng, DIRT));
    for (let i = 0; i < 28; i++) p(Math.floor(rng() * RES), 5 + Math.floor(rng() * 11), pick(rng, DIRT));
    for (let i = 0; i < 8; i++) {
      const x = Math.floor(rng() * RES);
      p(x, 6 + Math.floor(rng() * 3), pick(rng, ['#5aa23f', '#4d9136']));
    }
  });

  // 2: loam
  tile(2, (p) => {
    noiseFill(p, rng, LOAM);
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(rng() * RES);
      const y = Math.floor(rng() * RES);
      p(x, y, '#5c3a22');
      if (rng() > 0.6) p(x + 1, y, '#a5754c');
    }
  });

  // 3: stone with a few hairline cracks
  tile(3, (p) => {
    noiseFill(p, rng, STONE);
    for (let i = 0; i < 18; i++) {
      let x = Math.floor(rng() * RES);
      let y = Math.floor(rng() * RES);
      const len = 2 + Math.floor(rng() * 4);
      for (let s = 0; s < len; s++) {
        p(x, y, pick(rng, ['#666b6e', '#5b6063']));
        x += rng() > 0.5 ? 1 : 0;
        y += rng() > 0.3 ? 1 : 0;
      }
    }
    for (let i = 0; i < 10; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#b0b2b2');
  });

  // 4: bark, vertical ridges
  tile(4, (p) => {
    for (let x = 0; x < RES; x++) {
      const streak = pick(rng, BARK);
      for (let y = 0; y < RES; y++) p(x, y, rng() > 0.22 ? streak : pick(rng, BARK));
    }
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(rng() * RES);
      const y = Math.floor(rng() * RES);
      p(x, y, '#4b2d18');
      p(x, y + 1, '#4b2d18');
    }
    for (let i = 0; i < 6; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#ad7a48');
  });

  // 5: the cut rings of a trunk
  tile(5, (p) => {
    for (let y = 0; y < RES; y++) {
      for (let x = 0; x < RES; x++) {
        const dx = x - 7.5;
        const dy = y - 7.5;
        const d = Math.sqrt(dx * dx + dy * dy);
        const ring = Math.floor(d * 1.45) % 2 === 0;
        p(x, y, ring ? '#c29464' : '#a97b4c');
      }
    }
    for (let i = 0; i < 5; i++) p(7 + Math.floor(rng() * 3), 7 + Math.floor(rng() * 3), '#7d5530');
    for (let i = 0; i < 6; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#6a4224');
  });

  // 6: leaves, clustered with dark gaps
  tile(6, (p) => {
    noiseFill(p, rng, LEAF);
    for (let i = 0; i < 18; i++) {
      const x = Math.floor(rng() * RES);
      const y = Math.floor(rng() * RES);
      p(x, y, '#244d21');
      if (rng() > 0.5) p(x + 1, y, '#1d421c');
    }
    for (let i = 0; i < 22; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#6cb052');
  });

  // 7: sand
  tile(7, (p) => {
    noiseFill(p, rng, SAND);
    for (let i = 0; i < 30; i++) {
      p(Math.floor(rng() * RES), Math.floor(rng() * RES), pick(rng, ['#c9ad6b', '#fff0c8', '#e9d59d']));
    }
  });

  // 8: crystal ore inside dark rock
  tile(8, (p) => {
    noiseFill(p, rng, ORE);
    const shards = [
      [4, 9, 3, 5],
      [10, 5, 4, 6],
      [7, 11, 2, 3],
    ];
    for (const [sx, sy, w, h] of shards) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (rng() > 0.22) p(sx + x, sy + y, pick(rng, GEM));
        }
      }
      p(sx + 1, sy, '#e6fffb');
      p(sx, sy + 1, '#b8fff2');
    }
    for (let i = 0; i < 8; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#58e8d8');
  });

  // 9: transparent crack overlay. Bold molten seams radiate from the middle of each block with a
  // soft orange bloom and a white-hot core, so a doomed rim reads instantly even in a still frame.
  tile(9, (p) => {
    const stroke = (x0, y0, x1, y1, color, width = 0) => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
      for (let s = 0; s <= steps; s++) {
        const x = Math.round(x0 + ((x1 - x0) * s) / steps);
        const y = Math.round(y0 + ((y1 - y0) * s) / steps);
        for (let oy = -width; oy <= width; oy++) {
          for (let ox = -width; ox <= width; ox++) {
            if (Math.abs(ox) + Math.abs(oy) > width) continue;
            p(x + ox, y + oy, color);
          }
        }
      }
    };
    const arms = [
      [8, 8, 8, 0],
      [8, 8, 15, 8],
      [8, 8, 8, 15],
      [8, 8, 0, 8],
      [8, 8, 14, 3],
      [8, 8, 3, 13],
    ];
    for (const [x0, y0, x1, y1] of arms) stroke(x0, y0, x1, y1, 'rgba(255,96,10,0.42)', 2);
    for (const [x0, y0, x1, y1] of arms) stroke(x0, y0, x1, y1, '#ff7a14', 1);
    stroke(8, 8, 8, 0, '#ffe6a0');
    stroke(8, 8, 15, 8, '#ffe6a0');
    // Branches splitting off the main seams.
    stroke(8, 4, 4, 2, '#ffb02e');
    stroke(11, 8, 13, 12, '#ffb02e');
    stroke(4, 8, 1, 11, '#ffb02e');
    stroke(8, 12, 11, 15, '#ff9a24');
    for (let y = 7; y <= 9; y++) {
      for (let x = 7; x <= 9; x++) p(x, y, '#ffc75c');
    }
    p(8, 8, '#fff3cd');
  });

  // 10: planks, horizontal boards with nails
  tile(10, (p) => {
    for (let y = 0; y < RES; y++) {
      const board = Math.floor(y / 4);
      const base = PLANK[(board + 1) % PLANK.length];
      for (let x = 0; x < RES; x++) {
        let color = base;
        if (y % 4 === 3) color = '#7a552c';
        else if (rng() > 0.86) color = pick(rng, PLANK);
        p(x, y, color);
      }
    }
    for (let b = 0; b < 4; b++) {
      const y = b * 4 + 1;
      const x = (b % 2) * 10 + 2;
      p(x, y, '#5f411f');
      p(x + 1, y, '#5f411f');
    }
    for (let i = 0; i < 12; i++) {
      const x = Math.floor(rng() * RES);
      const y = Math.floor(rng() * RES);
      if (y % 4 !== 3) p(x, y, '#8f6736');
    }
  });

  // 11: glass, pale panes with a bright frame and a diagonal sheen
  tile(11, (p) => {
    for (let y = 0; y < RES; y++) {
      for (let x = 0; x < RES; x++) {
        const edge = x === 0 || y === 0 || x === RES - 1 || y === RES - 1;
        const sheen = Math.abs(x - y) < 2 || Math.abs(x + y - 15) < 2;
        p(x, y, edge ? '#dff4ff' : sheen ? 'rgba(225,249,255,0.38)' : 'rgba(168,219,240,0.22)');
      }
    }
    p(2, 13, '#ffffff');
    p(13, 2, '#ffffff');
  });

  // 12: lantern, a warm glowing pane in an iron frame
  tile(12, (p) => {
    for (let y = 0; y < RES; y++) {
      for (let x = 0; x < RES; x++) {
        const frame = x < 2 || x > 13 || y < 2 || y > 13 || (x > 6 && x < 9) || (y > 6 && y < 9);
        p(x, y, frame ? (x === 0 || y === 0 ? '#3b332c' : '#5c4f3c') : pick(rng, ['#ffd98a', '#ffe9b0', '#ffc861', '#ffefa0']));
      }
    }
    for (let i = 0; i < 8; i++) p(3 + Math.floor(rng() * 10), 3 + Math.floor(rng() * 10), '#fff6cf');
    p(7, 7, '#fffdf0');
  });

  // 13: frost rock, pale blue stone with ice cracks
  tile(13, (p) => {
    noiseFill(p, rng, ['#9fbedb', '#8fb1d1', '#b4cfe8', '#7fa2c4', '#c6dcf0']);
    for (let i = 0; i < 16; i++) {
      let x = Math.floor(rng() * RES);
      let y = Math.floor(rng() * RES);
      for (let s = 0; s < 4; s++) {
        p(x, y, pick(rng, ['#e8f6ff', '#d3e9fb']));
        x += rng() > 0.4 ? 1 : 0;
        y += rng() > 0.4 ? 1 : 0;
      }
    }
    for (let i = 0; i < 10; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#6d90b4');
  });

  // 14: frostcap, snow on top
  tile(14, (p) => {
    noiseFill(p, rng, FROST);
    for (let i = 0; i < 20; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), pick(rng, ['#ffffff', '#cfe6fb', '#b9d6f2']));
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(rng() * RES);
      const y = Math.floor(rng() * RES);
      p(x, y, '#8fb7dd');
      p(x + 1, y, '#a6c9e9');
    }
  });

  // 15: ember basalt, dark volcanic rock with warm seams
  tile(15, (p) => {
    noiseFill(p, rng, EMBER);
    for (let i = 0; i < 14; i++) {
      let x = Math.floor(rng() * RES);
      let y = Math.floor(rng() * RES);
      for (let s = 0; s < 5; s++) {
        p(x, y, pick(rng, ['#ff8a3c', '#e8632a', '#ffb45c', '#c74b22']));
        x += rng() > 0.4 ? 1 : 0;
        y += rng() > 0.5 ? 1 : 0;
      }
    }
    for (let i = 0; i < 12; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#1d1116');
  });

  // 16: ember crust, glowing fissured top
  tile(16, (p) => {
    noiseFill(p, rng, ['#5b3030', '#6d3b34', '#4a2628', '#7d4538']);
    for (let i = 0; i < 20; i++) {
      const x = Math.floor(rng() * RES);
      const y = Math.floor(rng() * RES);
      p(x, y, pick(rng, ['#ff9a46', '#ffd27a', '#ff6a2a']));
      if (rng() > 0.55) p(x + 1, y, '#ffb45c');
      if (rng() > 0.7) p(x, y + 1, '#e8632a');
    }
  });

  // 17: crystal rock, violet stone
  tile(17, (p) => {
    noiseFill(p, rng, CRYSTAL);
    for (let i = 0; i < 18; i++) {
      let x = Math.floor(rng() * RES);
      let y = Math.floor(rng() * RES);
      for (let s = 0; s < 4; s++) {
        p(x, y, pick(rng, ['#c0a8ff', '#a98cf0', '#e0d0ff']));
        x += rng() > 0.45 ? 1 : 0;
        y += rng() > 0.45 ? 1 : 0;
      }
    }
    for (let i = 0; i < 10; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#2c2450');
  });

  // 18: crystal facet, a bright cut face
  tile(18, (p) => {
    noiseFill(p, rng, ['#7a63c0', '#8f78d8', '#6551a3', '#a58ee8']);
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(rng() * 11);
      const y = Math.floor(rng() * 11);
      const w = 3 + Math.floor(rng() * 4);
      for (let k = 0; k < w; k++) p(x + k, y + k, pick(rng, ['#efe6ff', '#d9c8ff', '#c2aaff']));
    }
    for (let i = 0; i < 14; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#fbf6ff');
  });

  // 19: forge metal, riveted dark bronze
  tile(19, (p) => {
    noiseFill(p, rng, ['#6b5a44', '#7a6750', '#5b4c3a', '#8a775d']);
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(rng() * (RES - 2));
      const y = Math.floor(rng() * (RES - 2));
      p(x, y, '#3d3327');
      p(x + 1, y, '#a08a69');
      p(x, y + 1, '#a08a69');
      p(x + 1, y + 1, '#3d3327');
    }
    for (let i = 0; i < 10; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#b5a17f');
  });

  // 20: voidstone, almost black with faint stars
  tile(20, (p) => {
    noiseFill(p, rng, ['#141a26', '#1a2231', '#101620', '#222c3d']);
    for (let i = 0; i < 6; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#6f87b5');
    for (let i = 0; i < 3; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#d7e6ff');
  });

  // 21: rune glow, for the forge's floating glyphs
  tile(21, (p) => {
    for (let y = 0; y < RES; y++) {
      for (let x = 0; x < RES; x++) p(x, y, 'rgba(255,214,120,0.06)');
    }
    const lines = [
      [3, 3, 11, 11],
      [11, 3, 3, 11],
      [8, 1, 8, 14],
      [2, 8, 13, 8],
    ];
    for (const [x1, y1, x2, y2] of lines) {
      const steps = 12;
      for (let s = 0; s <= steps; s++) {
        const x = Math.round(x1 + ((x2 - x1) * s) / steps);
        const y = Math.round(y1 + ((y2 - y1) * s) / steps);
        p(x, y, '#ffd98a');
        p(x + 1, y, '#ffb84d');
      }
    }
  });

  // 22: ice, translucent blue with bright streaks
  tile(22, (p) => {
    for (let y = 0; y < RES; y++) {
      for (let x = 0; x < RES; x++) {
        p(x, y, Math.abs(x - y) < 3 ? 'rgba(230,250,255,0.55)' : 'rgba(150,205,240,0.35)');
      }
    }
    for (let i = 0; i < 14; i++) {
      const x = Math.floor(rng() * RES);
      const y = Math.floor(rng() * RES);
      p(x, y, '#f2fdff');
    }
  });

  // 23: mossy stone, for the island's shaded pockets
  tile(23, (p) => {
    noiseFill(p, rng, STONE);
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(rng() * RES);
      const y = Math.floor(rng() * RES);
      p(x, y, pick(rng, ['#5d7f4d', '#4d6d40', '#6d9158']));
    }
    for (let i = 0; i < 10; i++) p(Math.floor(rng() * RES), Math.floor(rng() * RES), '#3f5c36');
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  const uv = (index) => {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const pad = 0.4 / (COLS * TILE);
    return [
      col / COLS + pad,
      1 - (row + 1) / ROWS + pad,
      (col + 1) / COLS - pad,
      1 - row / ROWS - pad,
    ];
  };

  return { texture, canvas, icons, uv };
}

/**
 * Every block the player can hold. `tiles` picks a texture for the top, bottom and side faces;
 * `translucent` blocks are meshed into a second, see-through pass; `glow` blocks emit light.
 */
export const BLOCKS = {
  1: { id: 1, name: 'Turf', tiles: { top: 0, bottom: 2, side: 1 }, color: '#6fbf4a', soft: true },
  2: { id: 2, name: 'Loam', tiles: { top: 2, bottom: 2, side: 2 }, color: '#8a5a35' },
  3: { id: 3, name: 'Stone', tiles: { top: 3, bottom: 3, side: 3 }, color: '#8b8f92' },
  4: { id: 4, name: 'Bark', tiles: { top: 5, bottom: 5, side: 4 }, color: '#7a4d2a' },
  5: { id: 5, name: 'Leaves', tiles: { top: 6, bottom: 6, side: 6 }, color: '#3f7d34', soft: true },
  6: { id: 6, name: 'Sand', tiles: { top: 7, bottom: 7, side: 7 }, color: '#e8d49a' },
  7: { id: 7, name: 'Planks', tiles: { top: 10, bottom: 10, side: 10 }, color: '#c39355' },
  8: { id: 8, name: 'Glass', tiles: { top: 11, bottom: 11, side: 11 }, color: '#bfe8f7', translucent: true },
  9: { id: 9, name: 'Lantern', tiles: { top: 12, bottom: 12, side: 12 }, color: '#ffd98a', glow: true },
  10: { id: 10, name: 'Crystal Ore', tiles: { top: 8, bottom: 8, side: 8 }, color: '#54e6d2', crystal: true },
};

export const HOTBAR = [1, 2, 3, 4, 5, 6, 7, 8, 9];
export const CRACK_TILE = 9;
export const ORE_TILE = 8;
export const PLANK_TILE = 10;
export const FORGE_TILE = 19;
export const RUNE_TILE = 21;

/** Themed palettes for the floating gem shards. */
export const SHARD_THEMES = [
  {
    key: 'frost',
    name: 'Frost',
    rockTiles: [13, 13, 14],
    tint: 0xdff2ff,
    accent: 0x9fe8ff,
    gem: 0xc8f6ff,
    crystal: 0x7fd8ff,
    dust: 0xbfe9ff,
    glow: 0x6fcfff,
  },
  {
    key: 'ember',
    name: 'Ember',
    rockTiles: [15, 16, 15],
    tint: 0xffd9b8,
    accent: 0xff9a46,
    gem: 0xffd08a,
    crystal: 0xff8a3c,
    dust: 0xffb45c,
    glow: 0xff7a2a,
  },
  {
    key: 'crystal',
    name: 'Crystal',
    rockTiles: [17, 18, 17],
    tint: 0xe4d8ff,
    accent: 0xc2aaff,
    gem: 0xdfc8ff,
    crystal: 0xa98cf0,
    dust: 0xc9b3ff,
    glow: 0x9d7bff,
  },
];

/** The atlas tile a block face draws with. */
export function faceTile(id, face, ore) {
  if (ore) return ORE_TILE;
  const block = BLOCKS[id];
  if (!block) return 3;
  return block.tiles[face] ?? block.tiles.side;
}
