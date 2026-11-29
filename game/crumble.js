// The crumble system. On a timer (30 seconds at the start of a run, tightening once gems come in)
// the outermost remaining ring of blocks shakes, wears a glowing crack overlay and is announced on
// the HUD; after a short warning it breaks free and falls into the void. Island integrity is the
// share of the original rings still standing.
import * as THREE from 'three';
import { BLOCKS, CRACK_TILE } from './blocks.js';
import { buildBlockGeometry } from './world.js';

const START_PERIOD = 30;
const MIN_PERIOD = 12;
const WARNING = 3;
const MAX_DEBRIS = 900;

export class Crumble {
  constructor(scene, world, atlas, audio, callbacks = {}) {
    this.scene = scene;
    this.world = world;
    this.atlas = atlas;
    this.audio = audio;
    this.callbacks = callbacks;
    this.phase = 'idle';
    this.period = START_PERIOD;
    this.timer = START_PERIOD;
    this.warningLeft = 0;
    this.ring = -1;
    this.removedOriginal = 0;
    this.totalRings = 0;
    this.debris = [];
    this.debrisMesh = null;
    this.overlay = null;
    this.tickTimer = 0;
    this.glow = 0;
    this.cracked = [];
    this.crackMaterial = new THREE.MeshBasicMaterial({
      map: atlas.texture,
      transparent: true,
      opacity: 0.96,
      alphaTest: 0.04,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
  }

  reset() {
    this.phase = 'idle';
    this.period = START_PERIOD;
    this.timer = START_PERIOD;
    this.warningLeft = 0;
    this.ring = -1;
    this.removedOriginal = 0;
    this.totalRings = this.world.initialMaxRing + 1;
    this.tickTimer = 0;
    this.glow = 0;
    this.cracked = [];
    this.clearOverlay();
    this.clearDebris();
  }

  /** Shortens the interval once gems start coming in (20s down to a 12s floor). */
  setPeriod(period) {
    this.period = Math.max(MIN_PERIOD, Math.min(START_PERIOD, period));
    if (this.phase === 'idle') this.timer = Math.min(this.timer, this.period);
  }

  integrity() {
    if (this.totalRings <= 0) return 100;
    return Math.max(0, 100 * (1 - this.removedOriginal / this.totalRings));
  }

  periodFraction() {
    if (this.phase === 'warning') return this.warningLeft / WARNING;
    return this.timer / this.period;
  }

  clearOverlay() {
    if (this.overlay) {
      this.scene.remove(this.overlay);
      this.overlay.geometry.dispose();
      this.overlay = null;
    }
  }

  clearDebris() {
    if (this.debrisMesh) {
      this.scene.remove(this.debrisMesh);
      this.debrisMesh.geometry.dispose();
      this.debrisMesh.material.dispose();
      this.debrisMesh = null;
    }
    this.debris = [];
  }

  startWarning() {
    if (this.phase === 'warning') return;
    const ring = this.world.maxRing();
    if (ring < 0) {
      this.callbacks.onCoreGone?.();
      return;
    }
    this.ring = ring;
    this.phase = 'warning';
    this.warningLeft = WARNING;
    this.tickTimer = 0;

    const blocks = this.world.ringBlocks(ring);
    // The fracture spreads a little past the doomed contour, so the warning looks like the whole
    // rim is giving way rather than a tidy line.
    const spread = ring > 0 ? this.world.ringBlocks(ring - 1).filter((_, i) => i % 3 === 0) : [];
    this.cracked = blocks.concat(spread);
    if (blocks.length > 0) {
      const geometry = buildBlockGeometry(this.cracked, this.atlas, {
        allFaces: true,
        tile: CRACK_TILE,
        inflate: 0.018,
      });
      this.overlay = new THREE.Mesh(geometry, this.crackMaterial);
      this.overlay.renderOrder = 4;
      this.scene.add(this.overlay);
    }
    this.audio.rumble();
    this.callbacks.onWarning?.(ring, blocks.length);
  }

  /** Ends the warning immediately: the ring breaks loose and falls. */
  drop() {
    if (this.phase !== 'warning') return;
    const ring = this.ring;
    const blocks = this.world.dropRing(ring);
    this.clearOverlay();
    this.audio.whoosh();
    this.spawnDebris(blocks);

    if (ring <= this.world.initialMaxRing) {
      this.removedOriginal = Math.max(this.removedOriginal, this.world.initialMaxRing - ring + 1);
    }
    this.phase = 'idle';
    this.timer = this.period;
    this.callbacks.onDrop?.(blocks, ring);
    this.callbacks.onRingFallen?.(ring, blocks.length);
    if (this.integrity() <= 0 || this.world.maxRing() < 0) {
      this.callbacks.onCoreGone?.();
    }
  }

  spawnDebris(blocks) {
    this.clearDebris();
    if (blocks.length === 0) return;
    const count = Math.min(blocks.length, MAX_DEBRIS);
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    const pos = new THREE.Vector3();
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const b = blocks[i];
      const piece = {
        pos: new THREE.Vector3(b.x + 0.5, b.y + 0.5, b.z + 0.5),
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.3, -0.6 - Math.random() * 1.2, (Math.random() - 0.5) * 1.3),
        rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
        spin: new THREE.Vector3((Math.random() - 0.5) * 3.4, (Math.random() - 0.5) * 3.4, (Math.random() - 0.5) * 3.4),
        scale: 0.72 + Math.random() * 0.3,
        life: 0,
      };
      this.debris.push(piece);
      color.set(b.ore || b.id === 10 ? '#54e6d2' : (BLOCKS[b.id]?.color ?? '#8b8f92'));
      mesh.setColorAt(i, color);
      pos.copy(piece.pos);
      quat.setFromEuler(piece.rot);
      scale.setScalar(piece.scale);
      matrix.compose(pos, quat, scale);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
    this.debrisMesh = mesh;
  }

  update(dt) {
    if (this.phase === 'idle') {
      this.timer -= dt;
      if (this.timer <= 0) this.startWarning();
    } else if (this.phase === 'warning') {
      this.warningLeft -= dt;
      this.glow += dt;
      if (this.overlay) {
        this.overlay.position.set(
          (Math.random() - 0.5) * 0.075,
          (Math.random() - 0.5) * 0.075,
          (Math.random() - 0.5) * 0.075,
        );
        // The molten seams breathe brighter as the fall gets closer.
        this.crackMaterial.opacity = 0.78 + 0.22 * Math.sin(this.glow * 13);
      }
      this.tickTimer -= dt;
      if (this.tickTimer <= 0 && this.warningLeft > 0.2) {
        this.tickTimer = 0.42;
        this.audio.crackTick();
      }
      if (this.warningLeft <= 0) this.drop();
    }
    this.updateDebris(dt);
  }

  updateDebris(dt) {
    if (!this.debrisMesh || this.debris.length === 0) return;
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    let alive = 0;
    for (let i = 0; i < this.debris.length; i++) {
      const piece = this.debris[i];
      piece.life += dt;
      piece.vel.y -= 24 * dt;
      piece.pos.addScaledVector(piece.vel, dt);
      piece.rot.x += piece.spin.x * dt;
      piece.rot.y += piece.spin.y * dt;
      piece.rot.z += piece.spin.z * dt;
      if (piece.pos.y > -30 && piece.life < 9) alive++;
      else scale.setScalar(0.0001);
      quat.setFromEuler(piece.rot);
      if (piece.pos.y > -30 && piece.life < 9) scale.setScalar(piece.scale);
      matrix.compose(piece.pos, quat, scale);
      this.debrisMesh.setMatrixAt(i, matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (alive === 0) this.clearDebris();
  }
}
