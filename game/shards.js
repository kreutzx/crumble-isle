// Sky Gem shards: small rock clusters that drift beyond the island's rim, each holding one gem.
// As the island crumbles, new shards appear further out, so the player has to keep building.
import * as THREE from 'three';
import { mulberry32 } from './blocks.js';

const TOTAL_GEMS = 8;
const INITIAL_SHARDS = 3;

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(235,255,250,0.55)');
  grad.addColorStop(0.25, 'rgba(140,250,228,0.4)');
  grad.addColorStop(0.6, 'rgba(70,210,192,0.12)');
  grad.addColorStop(1, 'rgba(50,170,170,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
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

    const rockTex = new THREE.CanvasTexture(atlas.icons[3]);
    rockTex.magFilter = THREE.NearestFilter;
    rockTex.minFilter = THREE.NearestFilter;
    rockTex.generateMipmaps = false;
    rockTex.colorSpace = THREE.SRGBColorSpace;
    this.rockMaterial = new THREE.MeshLambertMaterial({ map: rockTex, color: 0xd9ccef });
    this.rockMaterialDark = new THREE.MeshLambertMaterial({ map: rockTex, color: 0xb4a6d6 });
    this.crystalMaterial = new THREE.MeshLambertMaterial({ color: 0x9dfbe6, emissive: 0x2cb6a4 });
    this.gemMaterial = new THREE.MeshLambertMaterial({ color: 0x8dffe8, emissive: 0x30c9b2 });
    this.glowMap = glowTexture();
    this.gemGeometry = new THREE.OctahedronGeometry(0.52, 0);
    this.crystalGeometry = new THREE.OctahedronGeometry(0.3, 0);
    this._tmp = new THREE.Vector3();
  }

  clear() {
    for (const shard of this.list) this.group.remove(shard.root);
    this.list = [];
  }

  reset() {
    this.clear();
    this.gemsCollected = 0;
    this.spawned = 0;
    this.rng = mulberry32(this.seed * 131 + 77);
    for (let i = 0; i < INITIAL_SHARDS; i++) this.spawn(30 + i * 2.2);
  }

  buildShard() {
    const root = new THREE.Group();
    const rocks = 3 + Math.floor(this.rng() * 2);
    for (let i = 0; i < rocks; i++) {
      const size = 0.55 + this.rng() * 0.75;
      const geo = new THREE.BoxGeometry(size, size * (0.7 + this.rng() * 0.45), size);
      const mesh = new THREE.Mesh(geo, i % 2 === 0 ? this.rockMaterial : this.rockMaterialDark);
      mesh.position.set((this.rng() - 0.5) * 1.6, (this.rng() - 0.5) * 0.6, (this.rng() - 0.5) * 1.6);
      mesh.rotation.set(this.rng() * 0.7, this.rng() * Math.PI, this.rng() * 0.7);
      root.add(mesh);
    }
    for (let i = 0; i < 2; i++) {
      const crystal = new THREE.Mesh(this.crystalGeometry, this.crystalMaterial);
      crystal.position.set((this.rng() - 0.5) * 1.3, 0.5 + this.rng() * 0.45, (this.rng() - 0.5) * 1.3);
      crystal.scale.setScalar(0.55 + this.rng() * 0.4);
      root.add(crystal);
    }

    const gem = new THREE.Mesh(this.gemGeometry, this.gemMaterial);
    gem.position.set(0, 1.55, 0);
    root.add(gem);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowMap,
      color: 0x7dffe4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.8,
    }));
    glow.position.copy(gem.position);
    glow.scale.setScalar(2.1);
    root.add(glow);

    return { root, gem, glow };
  }

  /** Adds one shard further out than the last. */
  spawn(radius, forcedAngle = null, forcedY = null) {
    if (this.spawned >= TOTAL_GEMS) return null;
    const rng = this.rng;
    const angle = forcedAngle ?? (rng() * Math.PI * 2 + this.spawned * 0.7);
    const dist = radius ?? (30 + this.spawned * 1.9);
    const y = forcedY ?? (2.6 + rng() * 3.6);
    const built = this.buildShard();
    built.root.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
    built.root.rotation.y = rng() * Math.PI * 2;
    built.anchor = built.root.position.clone();
    built.phase = rng() * Math.PI * 2;
    built.collected = false;
    built.dist = dist;
    this.group.add(built.root);
    this.list.push(built);
    this.spawned++;
    return built;
  }

  /** The world-space position of a shard's gem, including its drift. */
  gemPosition(shard) {
    return this._tmp.copy(shard.gem.position).add(shard.root.position);
  }

  update(dt) {
    this.time += dt;
    for (const shard of this.list) {
      if (shard.collected) continue;
      const bob = Math.sin(this.time * 0.9 + shard.phase) * 0.45;
      shard.root.position.y = shard.anchor.y + bob;
      shard.root.rotation.y += dt * 0.16;
      shard.gem.rotation.y += dt * 1.3;
      shard.gem.rotation.x = Math.sin(this.time * 0.7 + shard.phase) * 0.2;
      const pulse = 0.9 + Math.sin(this.time * 2.4 + shard.phase) * 0.12;
      shard.glow.scale.setScalar(2.1 * pulse);
    }
  }

  /** Collects every gem within reach of the eye and returns how many were picked up. */
  collect(eye) {
    let picked = 0;
    this._tmp = this._tmp ?? new THREE.Vector3();
    for (const shard of this.list) {
      if (shard.collected) continue;
      const pos = this.gemPosition(shard);
      if (pos.distanceTo(eye) <= 3.1) {
        shard.collected = true;
        shard.gem.visible = false;
        shard.glow.visible = false;
        shard.root.scale.setScalar(0.7);
        this.gemsCollected++;
        picked++;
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
