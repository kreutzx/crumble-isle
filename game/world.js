// The island: a seeded heightmap baked into a sparse voxel map, plus a chunked mesh builder that
// draws only the faces touching air. Blocks live at integer coordinates; a missing key is air.
import * as THREE from 'three';
import { BLOCKS, faceTile, mulberry32 } from './blocks.js';

export const CHUNK = 12;
export const ISLAND_RADIUS = 24;
export const AIR = 0;
export const MIN_Y = -7;

const FACES = [
  { key: 'top', dir: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1.0 },
  { key: 'bottom', dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.44 },
  { key: 'side', dir: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.72 },
  { key: 'side', dir: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.72 },
  { key: 'side', dir: [0, 0, 1], corners: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.86 },
  { key: 'side', dir: [0, 0, -1], corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.86 },
];

const key = (x, y, z) => `${x},${y},${z}`;

/**
 * The island's rings follow its rounded-square footprint: the L4 norm, (x^4 + z^4)^(1/4),
 * rounded down. A ring is therefore a full contour of the island rather than a square shell, so
 * one crumble peels the entire rim band instead of clipping the tips.
 */
export function ringOf(x, z) {
  const l4 = Math.pow(Math.abs(x) ** 4 + Math.abs(z) ** 4, 0.25);
  return Math.max(0, Math.ceil(l4 / 2) - 1);
}

/**
 * All faces of a set of blocks into one BufferGeometry. `solid` decides which faces are hidden;
 * `allFaces` draws every face (used by the crack overlay), and `tile` overrides the texture.
 */
export function buildBlockGeometry(blocks, atlas, opts = {}) {
  const { solid = null, allFaces = false, tile = null, inflate = 0 } = opts;
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  for (const b of blocks) {
    for (const face of FACES) {
      if (!allFaces && solid && solid(b.x + face.dir[0], b.y + face.dir[1], b.z + face.dir[2])) continue;
      const tileIndex = tile ?? faceTile(b.id, face.key, b.ore);
      const base0 = positions.length / 3;
      const [u0, v0, u1, v1] = atlas.uv(tileIndex);
      const uvList = [[u0, v0], [u0, v1], [u1, v1], [u1, v0]];
      const block = BLOCKS[b.id];
      const bright = block?.glow
        ? 1.85
        : b.ore || block?.crystal
          ? Math.min(1.4, face.shade * 1.32)
          : face.shade;
      for (let i = 0; i < 4; i++) {
        const c = face.corners[i];
        positions.push(
          b.x + c[0] + face.dir[0] * inflate,
          b.y + c[1] + face.dir[1] * inflate,
          b.z + c[2] + face.dir[2] * inflate,
        );
        normals.push(...face.dir);
        uvs.push(uvList[i][0], uvList[i][1]);
        colors.push(bright, bright, bright);
      }
      indices.push(base0, base0 + 1, base0 + 2, base0, base0 + 2, base0 + 3);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export class World {
  constructor(scene, atlas, seed = 7) {
    this.scene = scene;
    this.atlas = atlas;
    this.seed = seed;
    this.blocks = new Map();
    this.ore = new Set();
    this.lanterns = new Set();
    this.chunks = new Map();
    this.glassChunks = new Map();
    this.initialCount = 0;
    this.initialMaxRing = ISLAND_RADIUS;
    this.material = new THREE.MeshLambertMaterial({
      map: atlas.texture,
      vertexColors: true,
    });
    this.material.map.anisotropy = 1;
    this.glassMaterial = new THREE.MeshLambertMaterial({
      map: atlas.texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.group = new THREE.Group();
    this.group.name = 'island';
    scene.add(this.group);
  }

  // ------------------------------------------------------------ voxels

  get(x, y, z) {
    return this.blocks.get(key(x, y, z)) ?? AIR;
  }

  isOre(x, y, z) {
    return this.ore.has(key(x, y, z));
  }

  solid(x, y, z) {
    return this.get(x, y, z) !== AIR;
  }

  set(x, y, z, id, isOre = false) {
    if (id === AIR) return this.remove(x, y, z);
    const k = key(x, y, z);
    this.blocks.set(k, id);
    const ore = isOre || id === 10;
    if (ore) this.ore.add(k);
    else this.ore.delete(k);
    if (id === 9) this.lanterns.add(k);
    else this.lanterns.delete(k);
    this.markDirty(x, z);
    return true;
  }

  remove(x, y, z) {
    const k = key(x, y, z);
    const had = this.blocks.delete(k);
    this.ore.delete(k);
    this.lanterns.delete(k);
    if (had) this.markDirty(x, z);
    return had;
  }

  /** Places a block without touching chunk meshes, for generation. */
  setRaw(x, y, z, id, isOre = false) {
    const k = key(x, y, z);
    this.blocks.set(k, id);
    if (isOre || id === 10) this.ore.add(k);
    if (id === 9) this.lanterns.add(k);
  }

  /** World positions of every placed lantern, for the light pool. */
  lanternPositions() {
    const out = [];
    for (const k of this.lanterns) {
      const [x, y, z] = k.split(',').map(Number);
      out.push(new THREE.Vector3(x + 0.5, y + 0.55, z + 0.5));
    }
    return out;
  }

  topAt(x, z, from = 40) {
    for (let y = from; y >= MIN_Y; y--) if (this.solid(x, y, z)) return y;
    return null;
  }

  maxRing() {
    let max = -1;
    for (const k of this.blocks.keys()) {
      const [x, , z] = k.split(',').map(Number);
      const ring = ringOf(x, z);
      if (ring > max) max = ring;
    }
    return max;
  }

  /** Every block on the island contour at `ring` (see ringOf). */
  ringBlocks(ring) {
    const out = [];
    for (const [k, id] of this.blocks) {
      const [x, y, z] = k.split(',').map(Number);
      if (ringOf(x, z) === ring) out.push({ x, y, z, id, ore: this.ore.has(k) });
    }
    return out;
  }

  /** Removes a whole ring and returns how many blocks fell. */
  dropRing(ring) {
    const blocks = this.ringBlocks(ring);
    for (const b of blocks) {
      const k = key(b.x, b.y, b.z);
      this.blocks.delete(k);
      this.ore.delete(k);
    }
    if (blocks.length > 0) this.rebuildAll();
    return blocks;
  }

  // ------------------------------------------------------------ generation

  generate(seed = this.seed) {
    this.seed = seed;
    this.blocks.clear();
    this.ore.clear();
    this.lanterns.clear();
    for (const mesh of this.chunks.values()) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
    }
    for (const mesh of this.glassChunks.values()) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunks.clear();
    this.glassChunks.clear();

    const rng = mulberry32(seed * 7919 + 13);
    const phase = rng() * Math.PI * 2;
    const R = ISLAND_RADIUS;
    const heights = new Map();

    for (let x = -R; x <= R; x++) {
      for (let z = -R; z <= R; z++) {
        const d = Math.pow(Math.abs(x) / R, 4) + Math.pow(Math.abs(z) / R, 4);
        if (d > 1) continue;
        const shape = 3.1
          + 2.5 * Math.sin(x * 0.21 + phase) * Math.cos(z * 0.18 - phase * 0.6)
          + 1.7 * Math.sin((x + z) * 0.31 + phase * 1.7)
          + 1.1 * Math.cos((x - z) * 0.27);
        const edge = Math.min(1, (1 - d) * 3.2);
        const h = Math.max(1, Math.round((2.4 + Math.max(0, shape)) * (0.18 + 0.82 * edge)));
        heights.set(`${x},${z}`, h);

        const sandy = edge < 0.4 || h <= 2;
        for (let y = MIN_Y; y <= h; y++) {
          if (y < 0) {
            const under = Math.pow(Math.abs(y) / 7.5, 2.2);
            if (d + under > 1.0) continue;
          }
          let id;
          if (y === h) id = sandy ? 6 : 1;
          else if (y >= h - 2) id = sandy ? 6 : 2;
          else id = 3;
          if (id === 3 && y < h - 2 && (y >= h - 5 || y > -3) && rng() < 0.02) id = 10;
          this.setRaw(x, y, z, id);
        }
      }
    }

    // A handful of crystal veins, each a little pocket inside the rock.
    for (let v = 0; v < 10; v++) {
      const cx = Math.floor((rng() * 2 - 1) * R * 0.72);
      const cz = Math.floor((rng() * 2 - 1) * R * 0.72);
      const top = heights.get(`${cx},${cz}`);
      if (top === undefined) continue;
      const cy = Math.floor(rng() * Math.max(1, top - 3)) + 1;
      const size = 3 + Math.floor(rng() * 4);
      for (let i = 0; i < size; i++) {
        const x = cx + Math.floor(rng() * 3) - 1;
        const y = cy + Math.floor(rng() * 3) - 1;
        const z = cz + Math.floor(rng() * 3) - 1;
        if (this.get(x, y, z) === 3) this.setRaw(x, y, z, 10);
      }
    }

    // A few crystal outcrops close to the rim, so the Sky Forge is reachable before deep mining.
    for (let c = 0; c < 5; c++) {
      const a = rng() * Math.PI * 2;
      const r = 7 + rng() * 12;
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      const top = this.topAt(x, z);
      if (top === null || top < 2) continue;
      for (let i = 0; i < 2 + Math.floor(rng() * 3); i++) {
        const ox = x + Math.floor(rng() * 2) - 1;
        const oz = z + Math.floor(rng() * 2) - 1;
        const oy = this.topAt(ox, oz);
        if (oy === null) continue;
        const base = this.get(ox, oy, oz);
        if (base === 1 || base === 2 || base === 3) this.setRaw(ox, oy, oz, 10);
      }
    }

    // Trees, kept away from the middle so the player has a clear landing.
    let trees = 0;
    for (let attempt = 0; attempt < 60 && trees < 6; attempt++) {
      const x = Math.floor((rng() * 2 - 1) * R * 0.66);
      const z = Math.floor((rng() * 2 - 1) * R * 0.66);
      if (Math.abs(x) < 5 && Math.abs(z) < 5) continue;
      const h = heights.get(`${x},${z}`);
      if (h === undefined || h < 3) continue;
      if (this.get(x, h, z) !== 1) continue;
      const trunk = 4 + Math.floor(rng() * 3);
      for (let i = 0; i < trunk; i++) this.setRaw(x, h + 1 + i, z, 4);
      const topY = h + trunk;
      for (let dy = -1; dy <= 2; dy++) {
        const radius = dy < 1 ? 2 : 1;
        for (let dx = -radius; dx <= radius; dx++) {
          for (let dz = -radius; dz <= radius; dz++) {
            if (dy === 2 && Math.abs(dx) + Math.abs(dz) > 1) continue;
            if (dx === 0 && dz === 0 && dy < 2) continue;
            if (Math.abs(dx) + Math.abs(dz) === 4 && rng() > 0.5) continue;
            if (this.get(x + dx, topY + dy, z + dz) !== AIR) continue;
            this.setRaw(x + dx, topY + dy, z + dz, 5);
          }
        }
      }
      trees++;
    }

    this.initialCount = this.blocks.size;
    this.initialMaxRing = this.maxRing();
    this.rebuildAll();
    return this.spawnPoint();
  }

  spawnPoint() {
    for (let r = 0; r < 6; r++) {
      for (let x = -r; x <= r; x++) {
        for (let z = -r; z <= r; z++) {
          const top = this.topAt(x, z);
          if (top !== null) return new THREE.Vector3(x + 0.5, top + 2.2, z + 0.5);
        }
      }
    }
    return new THREE.Vector3(0.5, 14, 0.5);
  }

  // ------------------------------------------------------------ meshing

  chunkKey(cx, cz) {
    return `${cx},${cz}`;
  }

  markDirty(x, z) {
    this.dirty = this.dirty ?? new Set();
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const fx = ((x % CHUNK) + CHUNK) % CHUNK;
    const fz = ((z % CHUNK) + CHUNK) % CHUNK;
    this.dirty.add(this.chunkKey(cx, cz));
    if (fx === 0) this.dirty.add(this.chunkKey(cx - 1, cz));
    if (fx === CHUNK - 1) this.dirty.add(this.chunkKey(cx + 1, cz));
    if (fz === 0) this.dirty.add(this.chunkKey(cx, cz - 1));
    if (fz === CHUNK - 1) this.dirty.add(this.chunkKey(cx, cz + 1));
  }

  flushDirty() {
    if (!this.dirty || this.dirty.size === 0) return;
    for (const ck of this.dirty) this.rebuildChunk(ck);
    this.dirty.clear();
  }

  rebuildAll() {
    this.dirty = new Set();
    const byChunk = new Map();
    for (const [k, id] of this.blocks) {
      const [x, y, z] = k.split(',').map(Number);
      const cx = Math.floor(x / CHUNK);
      const cz = Math.floor(z / CHUNK);
      const ck = this.chunkKey(cx, cz);
      let list = byChunk.get(ck);
      if (!list) {
        list = [];
        byChunk.set(ck, list);
      }
      list.push({ x, y, z, id, ore: this.ore.has(k) });
    }
    for (const [ck, mesh] of this.chunks) {
      if (!byChunk.has(ck)) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
        this.chunks.delete(ck);
      }
    }
    for (const [ck, mesh] of this.glassChunks) {
      if (!byChunk.has(ck)) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
        this.glassChunks.delete(ck);
      }
    }
    for (const ck of byChunk.keys()) this.rebuildChunk(ck, byChunk.get(ck));
  }

  rebuildChunk(ck, entries = null) {
    if (entries === null) {
      entries = [];
      for (const [k, id] of this.blocks) {
        const [x, y, z] = k.split(',').map(Number);
        if (this.chunkKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK)) === ck) {
          entries.push({ x, y, z, id, ore: this.ore.has(k) });
        }
      }
    }
    for (const set of [this.chunks, this.glassChunks]) {
      const old = set.get(ck);
      if (old) {
        this.group.remove(old);
        old.geometry.dispose();
        set.delete(ck);
      }
    }
    if (entries.length === 0) return;

    const solidEntries = [];
    const glassEntries = [];
    for (const b of entries) {
      if (BLOCKS[b.id]?.translucent) glassEntries.push(b);
      else solidEntries.push(b);
    }
    const solidFn = (x, y, z) => {
      const id = this.get(x, y, z);
      return id !== AIR && !BLOCKS[id]?.translucent;
    };

    if (solidEntries.length > 0) {
      const geometry = buildBlockGeometry(solidEntries, this.atlas, { solid: solidFn });
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.frustumCulled = true;
      this.group.add(mesh);
      this.chunks.set(ck, mesh);
    }
    if (glassEntries.length > 0) {
      const geometry = buildBlockGeometry(glassEntries, this.atlas, { solid: solidFn });
      const mesh = new THREE.Mesh(geometry, this.glassMaterial);
      mesh.frustumCulled = true;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.glassChunks.set(ck, mesh);
    }
  }

  dispose() {
    for (const set of [this.chunks, this.glassChunks]) {
      for (const mesh of set.values()) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
      }
      set.clear();
    }
    this.scene.remove(this.group);
    this.material.dispose();
    this.glassMaterial.dispose();
  }
}
