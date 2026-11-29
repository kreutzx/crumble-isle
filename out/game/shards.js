// Sky Gem shards: small rock clusters that drift beyond the island's rim, each holding one gem.
// Shards come in three themed variants (frost, ember, crystal) with their own procedural block
// palettes. As the island crumbles, new shards appear further out, so the player has to keep
// building. A purchased gem magnet lets close gems drift toward the player.
import * as THREE from 'three';
import { SHARD_THEMES, mulberry32 } from './blocks.js';

const TOTAL_GEMS = 8;
const INITIAL_SHARDS = 3;

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.62)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.36)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function tileTexture(atlas, index) {
  const tex = new THREE.CanvasTexture(atlas.icons[index]);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Shards {
  constructor(scene, atlas, seed = 7) {
    this.scene = scene;
    this.seed = seed;
    this.rng = mulberry32(seed * 131 + 77);
    this.group = new THREE.Group();
    this.group.name = 'shards';
    scene.add(this.group);
    this.list = [];
    this.gemsCollected = 0;
    this.spawned = 0;
    this.time = 0;

    this.glowMap = glowTexture();
    this.gemGeometry = new THREE.OctahedronGeometry(0.52, 0);
    this.crystalGeometry = new THREE.OctahedronGeometry(0.3, 0);
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();

    // One material set per visual theme, built from the themed atlas tiles.
    this.themes = SHARD_THEMES.map((theme) => {
      const mats = theme.rockTiles.map((tile) => new THREE.MeshLambertMaterial({
        map: tileTexture(atlas, tile),
        color: theme.tint,
      }));
      return {
        ...theme,
        rockMaterials: mats,
        crystalMaterial: new THREE.MeshLambertMaterial({
          color: theme.crystal,
          emissive: new THREE.Color(theme.crystal).multiplyScalar(0.5),
          emissiveIntensity: 1.1,
        }),
        gemMaterial: new THREE.MeshLambertMaterial({
          color: theme.gem,
          emissive: new THREE.Color(theme.gem).multiplyScalar(0.32),
          emissiveIntensity: 1.3,
        }),
      };
    });
  }

  clear() {
    for (const shard of this.list) this.group.remove(shard.root);
    this.list = [];
  }

  /**
   * Rebuilds the starting shards. `firstGem` ({ radius, angle, y }) puts the opening gem within a
   * short walk of the core so the first minute has a win in it; the rest drift further out.
   */
  reset(firstGem = null) {
    this.clear();
    this.gemsCollected = 0;
    this.spawned = 0;
    this.time = 0;
    this.rng = mulberry32(this.seed * 131 + 77);
    for (let i = 0; i < INITIAL_SHARDS; i++) {
      if (i === 0 && firstGem) this.spawn(firstGem.radius, firstGem.angle, firstGem.y, 0);
      else this.spawn(30 + i * 2.2);
    }
  }

  buildShard(themeIndex) {
    const theme = this.themes[themeIndex % this.themes.length];
    const root = new THREE.Group();
    root.userData.theme = theme.key;
    const rocks = 3 + Math.floor(this.rng() * 2);
    for (let i = 0; i < rocks; i++) {
      const size = 0.55 + this.rng() * 0.75;
      const geo = new THREE.BoxGeometry(size, size * (0.7 + this.rng() * 0.45), size);
      const mat = theme.rockMaterials[i % theme.rockMaterials.length];
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((this.rng() - 0.5) * 1.6, (this.rng() - 0.5) * 0.6, (this.rng() - 0.5) * 1.6);
      mesh.rotation.set(this.rng() * 0.7, this.rng() * Math.PI, this.rng() * 0.7);
      root.add(mesh);
    }
    for (let i = 0; i < 2; i++) {
      const crystal = new THREE.Mesh(this.crystalGeometry, theme.crystalMaterial);
      crystal.position.set((this.rng() - 0.5) * 1.3, 0.5 + this.rng() * 0.45, (this.rng() - 0.5) * 1.3);
      crystal.scale.setScalar(0.55 + this.rng() * 0.4);
      crystal.rotation.y = this.rng() * Math.PI;
      root.add(crystal);
    }

    const gem = new THREE.Mesh(this.gemGeometry, theme.gemMaterial);
    gem.position.set(0, 1.55, 0);
    root.add(gem);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowMap,
      color: theme.glow,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.85,
    }));
    glow.position.copy(gem.position);
    glow.scale.setScalar(2.2);
    root.add(glow);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowMap,
      color: theme.accent,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.4,
    }));
    halo.position.copy(gem.position);
    halo.scale.setScalar(3.9);
    root.add(halo);

    return { root, gem, glow, halo, theme, gemBase: gem.position.clone(), offset: new THREE.Vector3() };
  }

  /** Adds one shard further out than the last. */
  spawn(radius, forcedAngle = null, forcedY = null, themeIndex = null) {
    if (this.spawned >= TOTAL_GEMS) return null;
    const rng = this.rng;
    const theme = themeIndex ?? this.spawned % this.themes.length;
    const angle = forcedAngle ?? (rng() * Math.PI * 2 + this.spawned * 0.7);
    const dist = radius ?? (30 + this.spawned * 1.9);
    const y = forcedY ?? (2.6 + rng() * 3.6);
    const built = this.buildShard(theme);
    built.root.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
    built.root.rotation.y = rng() * Math.PI * 2;
    built.anchor = built.root.position.clone();
    built.phase = rng() * Math.PI * 2;
    built.collected = false;
    built.dist = dist;
    built.themeIndex = theme;
    this.group.add(built.root);
    this.list.push(built);
    this.spawned++;
    return built;
  }

  /** The world-space position of a shard's gem, including its magnet drift. */
  gemPosition(shard) {
    shard.root.updateMatrixWorld(true);
    return this._tmp.copy(shard.gemBase).add(shard.offset).applyMatrix4(shard.root.matrixWorld);
  }

  /** The closest uncollected gem to a point, or null. */
  nearestGem(eye) {
    let best = null;
    let bestDist = Infinity;
    for (const shard of this.list) {
      if (shard.collected) continue;
      const pos = this.gemPosition(shard);
      const d = pos.distanceTo(eye);
      if (d < bestDist) {
        bestDist = d;
        best = shard;
      }
    }
    return best ? { shard: best, pos: this.gemPosition(best).clone(), dist: bestDist } : null;
  }

  update(dt, opts = {}) {
    this.time += dt;
    const { eye = null, magnet = false } = opts;
    for (const shard of this.list) {
      if (shard.collected) continue;
      const bob = Math.sin(this.time * 0.9 + shard.phase) * 0.45;
      shard.root.position.y = shard.anchor.y + bob;
      shard.root.rotation.y += dt * 0.16;
      shard.gem.rotation.y += dt * 1.3;
      shard.gem.rotation.x = Math.sin(this.time * 0.7 + shard.phase) * 0.2;
      const pulse = 0.9 + Math.sin(this.time * 2.4 + shard.phase) * 0.12;
      shard.glow.scale.setScalar(2.2 * pulse);
      shard.halo.scale.setScalar(3.9 * (1.04 - 0.05 * pulse));

      // Gem magnet: close gems drift toward the player, then settle back when out of reach.
      const target = this._tmp2.set(0, 0, 0);
      if (magnet && eye) {
        shard.root.updateMatrixWorld(true);
        const worldGem = this._tmp.copy(shard.gemBase).add(shard.offset).applyMatrix4(shard.root.matrixWorld);
        const dist = worldGem.distanceTo(eye);
        if (dist < 8) {
          const localEye = shard.root.worldToLocal(eye.clone());
          const dx = localEye.x - shard.gemBase.x;
          const dy = localEye.y - shard.gemBase.y;
          const dz = localEye.z - shard.gemBase.z;
          const len = Math.hypot(dx, dy, dz) || 1;
          const reach = Math.min(2.6, dist * 0.42);
          target.set((dx / len) * reach, (dy / len) * reach, (dz / len) * reach);
        }
      }
      shard.offset.lerp(target, Math.min(1, dt * 3.4));
      shard.gem.position.copy(shard.gemBase).add(shard.offset);
      shard.glow.position.copy(shard.gem.position);
      shard.halo.position.copy(shard.gem.position);
    }
  }

  /**
   * Collects every gem within reach of the eye and returns the world positions of the gems picked
   * up, so the caller can play sparkles where they were.
   */
  collect(eye) {
    const picked = [];
    for (const shard of this.list) {
      if (shard.collected) continue;
      const pos = this.gemPosition(shard).clone();
      if (pos.distanceTo(eye) <= 3.1) {
        shard.collected = true;
        shard.gem.visible = false;
        shard.glow.visible = false;
        shard.halo.visible = false;
        shard.root.scale.setScalar(0.7);
        this.gemsCollected++;
        picked.push(pos);
      }
    }
    return picked;
  }

  remainingGems() {
    return TOTAL_GEMS - this.gemsCollected;
  }

  dispose() {
    this.scene.remove(this.group);
  }
}

export const GEM_GOAL = TOTAL_GEMS;
