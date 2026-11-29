// Void Wisps: drifting enemies that gather around the outer shards and float toward the player.
// Touching one costs a heart and throws the player back. A wisp that gets close but is escaped
// counts as dodged (for the Wisp Dodger achievement), and the nearest wisp's distance drives the
// humming drone in audio.js.
import * as THREE from 'three';

const TOUCH_DIST = 1.55;
const MAX_WISPS = 4;

function wispGlow() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(235,225,255,0.75)');
  grad.addColorStop(0.3, 'rgba(160,140,255,0.45)');
  grad.addColorStop(0.65, 'rgba(90,70,190,0.14)');
  grad.addColorStop(1, 'rgba(50,40,120,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Wisps {
  constructor(scene, particles, callbacks = {}) {
    this.scene = scene;
    this.particles = particles;
    this.callbacks = callbacks;
    this.group = new THREE.Group();
    this.group.name = 'wisps';
    scene.add(this.group);
    this.list = [];
    this.time = 0;
    this.dodged = 0;
    this.maxActive = 2;
    this.spawnTimer = 6;
    this.glowMap = wispGlow();
    this.coreGeometry = new THREE.IcosahedronGeometry(0.34, 1);
    this.moteGeometry = new THREE.IcosahedronGeometry(0.1, 0);
    this.coreMaterials = [
      new THREE.MeshLambertMaterial({ color: 0x2a2050, emissive: 0x8f7bff, emissiveIntensity: 1.6 }),
      new THREE.MeshLambertMaterial({ color: 0x20343f, emissive: 0x5fe3ff, emissiveIntensity: 1.4 }),
      new THREE.MeshLambertMaterial({ color: 0x3a2038, emissive: 0xff7ad9, emissiveIntensity: 1.4 }),
    ];
    this.moteMaterials = [
      new THREE.MeshBasicMaterial({ color: 0xd9ccff }),
      new THREE.MeshBasicMaterial({ color: 0xbdf4ff }),
      new THREE.MeshBasicMaterial({ color: 0xffc8ee }),
    ];
    this._tmp = new THREE.Vector3();
  }

  reset() {
    for (const wisp of this.list) this.group.remove(wisp.root);
    this.list = [];
    this.time = 0;
    this.dodged = 0;
    this.maxActive = 2;
    this.spawnTimer = 5;
  }

  /** Adds one wisp at a world position. Returns false when the active cap is reached. */
  spawnAt(position) {
    if (this.list.length >= MAX_WISPS) return false;
    const variant = this.list.length % this.coreMaterials.length;
    const root = new THREE.Group();
    const core = new THREE.Mesh(this.coreGeometry, this.coreMaterials[variant]);
    core.scale.set(1, 1.25, 1);
    root.add(core);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowMap,
      color: variant === 0 ? 0xb7a6ff : variant === 1 ? 0x8df3ff : 0xffa8e8,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    }));
    glow.scale.setScalar(2.6);
    root.add(glow);

    const motes = [];
    for (let i = 0; i < 3; i++) {
      const mote = new THREE.Mesh(this.moteGeometry, this.moteMaterials[variant]);
      root.add(mote);
      motes.push({ mesh: mote, phase: (i / 3) * Math.PI * 2 });
    }

    root.position.copy(position);
    this.group.add(root);
    this.list.push({
      root,
      core,
      glow,
      motes,
      variant,
      phase: Math.random() * Math.PI * 2,
      cooldown: 0,
      armed: false,
      speed: 1.7 + Math.random() * 0.7,
      spawn: position.clone(),
      trail: 0,
    });
    return true;
  }

  /** Called every frame with the player's eye position; `active` gates spawning/chasing. */
  update(dt, eye, { active = true, spawnPoints = null, playerPos = null } = {}) {
    this.time += dt;
    if (active && spawnPoints) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.list.length < this.maxActive) {
        const candidates = spawnPoints.filter(Boolean);
        if (candidates.length > 0) {
          const point = candidates[Math.floor(Math.random() * candidates.length)];
          this.spawnAt(point);
        }
        this.spawnTimer = 7 + Math.random() * 5;
      }
    }

    let nearest = Infinity;
    const target = playerPos ?? eye;
    for (const wisp of this.list) {
      const pos = wisp.root.position;
      wisp.phase += dt;
      if (wisp.cooldown > 0) wisp.cooldown -= dt;

      this._tmp.set(target.x, target.y - 0.25, target.z).sub(pos);
      const dist = this._tmp.length();
      nearest = Math.min(nearest, dist);

      if (active && dist < 34 && dist > 0.001) {
        this._tmp.multiplyScalar(1 / dist);
        const wobble = Math.sin(this.time * 1.7 + wisp.phase) * 0.5;
        const speed = wisp.cooldown > 0 ? -wisp.speed * 1.8 : wisp.speed;
        pos.x += (this._tmp.x * speed + Math.cos(this.time * 1.3 + wisp.phase) * wobble * 0.25) * dt;
        pos.z += (this._tmp.z * speed + Math.sin(this.time * 1.1 + wisp.phase) * wobble * 0.25) * dt;
        pos.y += Math.sin(this.time * 1.4 + wisp.phase) * 0.35 * dt + (target.y - pos.y) * dt * 0.55;
      } else {
        pos.x += Math.sin(this.time * 0.6 + wisp.phase) * 0.24 * dt;
        pos.z += Math.cos(this.time * 0.5 + wisp.phase) * 0.24 * dt;
        pos.y += Math.sin(this.time * 0.9 + wisp.phase) * 0.18 * dt;
      }

      const pulse = 1 + Math.sin(this.time * 4 + wisp.phase) * 0.12;
      wisp.core.scale.set(pulse, 1.25 * pulse, pulse);
      wisp.core.rotation.y += dt * 1.9;
      wisp.core.rotation.x += dt * 1.1;
      wisp.glow.scale.setScalar(2.6 * (0.94 + 0.1 * pulse));
      for (const mote of wisp.motes) {
        const a = this.time * 2.2 + mote.phase;
        mote.mesh.position.set(Math.cos(a) * 0.55, Math.sin(a * 1.7) * 0.32, Math.sin(a) * 0.55);
      }

      // A soft trail of void motes behind each wisp.
      if (active && Math.random() < dt * 6 && this.particles) {
        this.particles.emit(pos, {
          colors: wisp.variant === 1 ? ['#8df3ff', '#d8fbff'] : ['#b7a6ff', '#e5ddff'],
          speed: [0.05, 0.4],
          life: [0.4, 1.0],
          size: [0.06, 0.16],
          up: 0.4,
          gravity: 0.5,
          drag: 2,
          radius: 0.25,
          fade: 0.7,
        });
      }

      if (active && dist < TOUCH_DIST && wisp.cooldown <= 0) {
        wisp.cooldown = 3.2;
        if (this.particles) {
          this.particles.burst(pos, {
            colors: ['#c9b8ff', '#ffffff', '#7a63c0'],
            count: 24,
            speed: [1.2, 4],
            life: [0.4, 0.9],
            size: [0.1, 0.26],
            up: 0.8,
            gravity: -3,
          });
        }
        this.callbacks.onTouch?.(wisp);
        // Recoil the wisp away so the hit reads clearly.
        const away = this._tmp.multiplyScalar(-1);
        wisp.root.position.addScaledVector(away, 1.4);
      }

      if (active) {
        if (!wisp.armed && dist < 4.8) wisp.armed = true;
        else if (wisp.armed && dist > 8.5) {
          wisp.armed = false;
          this.dodged++;
          this.callbacks.onDodge?.(this.dodged);
        }
      }
    }

    return nearest;
  }

  /** Nearest wisp distance, or Infinity when none exist. */
  nearestDistance(eye) {
    let best = Infinity;
    for (const wisp of this.list) best = Math.min(best, wisp.root.position.distanceTo(eye));
    return best;
  }

  setVisible(visible) {
    this.group.visible = visible;
  }

  clear() {
    for (const wisp of this.list) this.group.remove(wisp.root);
    this.list = [];
  }

  dispose() {
    this.scene.remove(this.group);
  }
}
