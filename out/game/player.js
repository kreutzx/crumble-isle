// First person: pointer-lock mouse look, WASD movement with gravity and jumping, swept AABB
// collision against the voxel map, and a DDA raycast that picks the block under the crosshair.
import * as THREE from 'three';

const HALF = 0.3;
const HEIGHT = 1.8;
const EYE = 1.62;
const GRAVITY = 28;
const JUMP = 8.6;
const SPEED = 6.0;
const REACH = 6.5;

export class Player {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.pos = new THREE.Vector3(0.5, 16, 0.5);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = -0.12;
    this.onGround = false;
    this.enabled = false;
    this.keys = new Set();
    this.bob = 0;
    this.fell = false;
    this.health = 3;
    this.maxHealth = 3;
    this.sensitivity = 0.0023;
    this.glideUnlocked = false;
    this.gliding = false;
    this.invuln = 0;
    this.wind = new THREE.Vector3();
    this.shake = 0;

    this.ray = { hit: false, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
    this.dir = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();

    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
      new THREE.LineBasicMaterial({ color: 0x102028, transparent: true, opacity: 0.75, depthTest: true }),
    );
    this.highlight.visible = false;
    this.highlight.renderOrder = 5;
  }

  spawn(point) {
    this.pos.copy(point);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = -0.12;
    this.onGround = false;
    this.fell = false;
    this.gliding = false;
    this.invuln = 0;
    this.health = this.maxHealth;
    this.wind.set(0, 0, 0);
    this.shake = 0;
  }

  /** Puts the player back on their feet after a fall, without resetting the run. */
  respawn(point) {
    this.pos.copy(point);
    this.vel.set(0, 0, 0);
    this.fell = false;
    this.onGround = false;
    this.gliding = false;
    this.invuln = 1.6;
  }

  look(dx, dy, sensitivity = this.sensitivity) {
    this.yaw -= dx * sensitivity;
    this.pitch -= dy * sensitivity;
    const limit = Math.PI / 2 - 0.02;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
  }

  /** Knocks the player away from a danger point and briefly protects them. */
  hurt(from, force = 8) {
    const dx = this.pos.x - from.x;
    const dz = this.pos.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    this.vel.x += (dx / len) * force;
    this.vel.z += (dz / len) * force;
    this.vel.y = Math.max(this.vel.y, 4.6);
    this.invuln = 1.4;
    this.onGround = false;
  }

  setKey(code, down) {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  collides(px, py, pz) {
    const minX = Math.floor(px - HALF);
    const maxX = Math.floor(px + HALF);
    const minY = Math.floor(py + 0.001);
    const maxY = Math.floor(py + HEIGHT - 0.001);
    const minZ = Math.floor(pz - HALF);
    const maxZ = Math.floor(pz + HALF);
    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (this.world.solid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  /** Moves along one axis in small steps, stopping at the first solid block. */
  stepAxis(axis, amount) {
    if (amount === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(amount) / 0.06));
    const inc = amount / steps;
    for (let i = 0; i < steps; i++) {
      this.pos[axis] += inc;
      if (this.collides(this.pos.x, this.pos.y, this.pos.z)) {
        this.pos[axis] -= inc;
        if (axis === 'y') {
          if (inc < 0) this.onGround = true;
          this.vel.y = 0;
        } else {
          this.vel[axis] = 0;
        }
        return;
      }
    }
  }

  update(dt) {
    const keys = this.keys;
    const forwardInput = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const sideInput = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);

    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const wish = new THREE.Vector3()
      .addScaledVector(this.forward, forwardInput)
      .addScaledVector(this.right, sideInput);
    if (wish.lengthSq() > 0) wish.normalize();

    const targetX = wish.x * SPEED;
    const targetZ = wish.z * SPEED;
    const blend = Math.min(1, dt * (this.onGround ? 16 : 5));
    this.vel.x += (targetX - this.vel.x) * blend;
    this.vel.z += (targetZ - this.vel.z) * blend;

    if (this.wind.lengthSq() > 0.01) {
      this.vel.x += this.wind.x * dt;
      this.vel.z += this.wind.z * dt;
      this.wind.multiplyScalar(Math.max(0, 1 - dt * 0.9));
    }

    this.vel.y -= GRAVITY * dt;
    this.vel.y = Math.max(-32, this.vel.y);

    if (keys.has('Space') && this.onGround) {
      this.vel.y = JUMP;
      this.onGround = false;
    }

    // Glide cloak: holding jump while falling slows the descent to a gentle drift.
    this.gliding = false;
    if (this.glideUnlocked && keys.has('Space') && !this.onGround && this.vel.y < -1.2) {
      this.vel.y = Math.max(this.vel.y, -2.5);
      this.gliding = true;
    }

    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);

    this.onGround = false;
    this.stepAxis('x', this.vel.x * dt);
    this.stepAxis('z', this.vel.z * dt);
    this.stepAxis('y', this.vel.y * dt);

    // A little head bob while walking, so the island feels hand-built rather than rigid.
    const speed = Math.hypot(this.vel.x, this.vel.z);
    this.bob += dt * speed * 1.7;
    const bobY = this.onGround ? Math.sin(this.bob) * 0.035 * Math.min(1, speed / SPEED) : 0;

    this.camera.position.set(this.pos.x, this.pos.y + EYE + bobY, this.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    if (this.pos.y < -34) this.fell = true;
  }

  /** DDA through the voxel grid; returns the first solid block and the normal of the face entered. */
  pick() {
    this.camera.getWorldDirection(this.dir);
    const origin = this.camera.position;
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    if (this.world.solid(x, y, z)) {
      this.ray = { hit: true, x, y, z, nx: 0, ny: 0, nz: 0 };
      return this.ray;
    }

    const stepX = this.dir.x > 0 ? 1 : -1;
    const stepY = this.dir.y > 0 ? 1 : -1;
    const stepZ = this.dir.z > 0 ? 1 : -1;

    const tDeltaX = this.dir.x === 0 ? Infinity : Math.abs(1 / this.dir.x);
    const tDeltaY = this.dir.y === 0 ? Infinity : Math.abs(1 / this.dir.y);
    const tDeltaZ = this.dir.z === 0 ? Infinity : Math.abs(1 / this.dir.z);

    let tMaxX = this.dir.x === 0
      ? Infinity
      : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * tDeltaX;
    let tMaxY = this.dir.y === 0
      ? Infinity
      : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * tDeltaY;
    let tMaxZ = this.dir.z === 0
      ? Infinity
      : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * tDeltaZ;

    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let i = 0; i < 64; i++) {
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        if (tMaxX > REACH) break;
        x += stepX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        if (tMaxY > REACH) break;
        y += stepY;
        tMaxY += tDeltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        if (tMaxZ > REACH) break;
        z += stepZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (this.world.solid(x, y, z)) {
        this.ray = { hit: true, x, y, z, nx, ny, nz };
        this.highlight.position.set(x + 0.5, y + 0.5, z + 0.5);
        this.highlight.visible = true;
        return this.ray;
      }
    }
    this.ray = { hit: false, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
    this.highlight.visible = false;
    return this.ray;
  }

  /** Whether a candidate block would overlap the player's own body. */
  overlapsBody(x, y, z) {
    return (
      x + 1 > this.pos.x - HALF && x < this.pos.x + HALF
      && y + 1 > this.pos.y + 0.001 && y < this.pos.y + HEIGHT
      && z + 1 > this.pos.z - HALF && z < this.pos.z + HALF
    );
  }
}
