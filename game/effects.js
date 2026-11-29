// A pooled particle field for every effect in the game: ring-collapse dust, gem sparkles, the
// storm gust, wisp trails and forge smoke. One Points object with per-particle size, colour and
// alpha keeps it to a single draw call; quality settings scale how many particles are emitted.
import * as THREE from 'three';

const MAX = 1500;

const VERTEX = `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (260.0 / max(0.2, -mv.z));
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.05, d) * vAlpha;
  gl_FragColor = vec4(vColor, a);
}
`;

const TMP_COLOR = new THREE.Color();

export class Particles {
  constructor(scene) {
    this.scene = scene;
    this.quality = 1;
    this.cursor = 0;
    this.active = 0;

    this.positions = new Float32Array(MAX * 3);
    this.colors = new Float32Array(MAX * 3);
    this.sizes = new Float32Array(MAX);
    this.alphas = new Float32Array(MAX);
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.maxLife = new Float32Array(MAX);
    this.gravity = new Float32Array(MAX);
    this.drag = new Float32Array(MAX);
    this.baseSize = new Float32Array(MAX);
    this.fade = new Float32Array(MAX);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geometry.setDrawRange(0, MAX);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
    this.geometry = geometry;
  }

  setQuality(quality) {
    this.quality = Math.max(0.2, Math.min(1.8, quality));
  }

  /**
   * Emits a burst. `colors` is a list of css/triplet colours; `speed` and `life` are ranges.
   * `spread` shapes the initial velocity, `up` biases it upward, `size` is the point size.
   */
  burst(origin, opts = {}) {
    const {
      count = 20,
      colors = ['#ffffff'],
      speed = [0.6, 2.4],
      life = [0.5, 1.2],
      size = [0.1, 0.24],
      spread = 1,
      up = 0.6,
      gravity = -4,
      drag = 1.2,
      radius = 0.3,
      fade = 1,
    } = opts;
    const n = Math.max(1, Math.round(count * this.quality));
    for (let i = 0; i < n; i++) this.emit(origin, { colors, speed, life, size, spread, up, gravity, drag, radius, fade });
  }

  emit(origin, opts = {}) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    const i3 = i * 3;
    const {
      colors = ['#ffffff'],
      speed = [0.6, 2.4],
      life = [0.5, 1.2],
      size = [0.1, 0.24],
      spread = 1,
      up = 0.6,
      gravity = -4,
      drag = 1.2,
      radius = 0.3,
      fade = 1,
    } = opts;

    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * radius;
    this.positions[i3] = origin.x + Math.cos(a) * r;
    this.positions[i3 + 1] = origin.y + (Math.random() - 0.5) * radius;
    this.positions[i3 + 2] = origin.z + Math.sin(a) * r;

    const ang = Math.random() * Math.PI * 2;
    const sp = speed[0] + Math.random() * (speed[1] - speed[0]);
    this.vel[i3] = Math.cos(ang) * sp * spread;
    this.vel[i3 + 1] = (Math.random() - 0.25) * sp * up;
    this.vel[i3 + 2] = Math.sin(ang) * sp * spread;

    const chosen = colors[Math.floor(Math.random() * colors.length)];
    TMP_COLOR.set(chosen);
    this.colors[i3] = TMP_COLOR.r;
    this.colors[i3 + 1] = TMP_COLOR.g;
    this.colors[i3 + 2] = TMP_COLOR.b;

    const s = size[0] + Math.random() * (size[1] - size[0]);
    this.baseSize[i] = s;
    this.sizes[i] = s;
    this.life[i] = life[0] + Math.random() * (life[1] - life[0]);
    this.maxLife[i] = this.life[i];
    this.gravity[i] = gravity;
    this.drag[i] = drag;
    this.fade[i] = fade;
    this.alphas[i] = 1;
    this.active = Math.min(MAX, this.active + 1);
  }

  /** A puff of dust sampled from a set of blocks, used when a ring collapses. */
  collapse(blocks, palette) {
    if (!blocks || blocks.length === 0) return;
    const stride = Math.max(1, Math.floor(blocks.length / 46));
    let n = 0;
    for (let i = 0; i < blocks.length; i += stride) {
      const b = blocks[i];
      this.burst(
        { x: b.x + 0.5, y: b.y + 0.5, z: b.z + 0.5 },
        {
          count: 5,
          colors: palette,
          speed: [0.4, 2.2],
          life: [0.8, 2.0],
          size: [0.18, 0.46],
          up: 0.55,
          gravity: -1.6,
          drag: 0.7,
          radius: 0.55,
        },
      );
      n++;
      if (n > 60) break;
    }
  }

  update(dt) {
    if (this.active <= 0) return;
    let alive = 0;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) {
        this.alphas[i] = 0;
        continue;
      }
      const drag = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= drag;
      this.vel[i3 + 2] *= drag;
      this.vel[i3 + 1] = this.vel[i3 + 1] * drag + this.gravity[i] * dt;
      this.positions[i3] += this.vel[i3] * dt;
      this.positions[i3 + 1] += this.vel[i3 + 1] * dt;
      this.positions[i3 + 2] += this.vel[i3 + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alphas[i] = Math.min(1, Math.pow(t, 0.65) * 1.4) * this.fade[i];
      this.sizes[i] = this.baseSize[i] * (0.6 + t * 0.7);
      alive++;
    }
    this.active = alive;
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.alphas.fill(0);
    this.active = 0;
    this.geometry.attributes.aAlpha.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.points);
    this.geometry.dispose();
    this.material.dispose();
  }
}
