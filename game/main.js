// Boot and game loop for Crumble Isle. Builds the renderer, sky, lights and clouds, wires the
// world, player, crumble system, gem shards, audio and HUD together, and stages the screenshot
// scenes requested with ?shot=title|mining|crumble|gems&seed=N.
import * as THREE from 'three';
import { makeAtlas, BLOCKS, HOTBAR, CRACK_TILE } from './blocks.js';
import { World, buildBlockGeometry } from './world.js';
import { Player } from './player.js';
import { Crumble } from './crumble.js';
import { Shards, GEM_GOAL } from './shards.js';
import { SoundFX } from './audio.js';
import { HUD } from './hud.js';

const params = new URLSearchParams(window.location.search);
const SHOT = params.get('shot');
const SHOT_MODE = ['title', 'mining', 'crumble', 'gems'].includes(SHOT);
const SEED = Number.parseInt(params.get('seed') ?? '7', 10) || 7;

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(SHOT_MODE ? 1 : Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 320);
camera.rotation.order = 'YXZ';

// ---------------------------------------------------------------- sky, light, clouds

function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 256;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#2f9be0');
  grad.addColorStop(0.34, '#6cc3ef');
  grad.addColorStop(0.68, '#a9e2fa');
  grad.addColorStop(0.86, '#d8f2ff');
  grad.addColorStop(1, '#f0fbff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

scene.background = skyTexture();
scene.fog = new THREE.Fog(0xbfe7f9, 58, 165);

const hemi = new THREE.HemisphereLight(0xe6f8ff, 0x6f6a4a, 1.45);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff3cf, 1.75);
sun.position.set(42, 70, 24);
scene.add(sun);
const bounce = new THREE.DirectionalLight(0x86c8ff, 0.4);
bounce.position.set(-30, -20, -40);
scene.add(bounce);

function buildClouds() {
  const group = new THREE.Group();
  group.name = 'clouds';
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
  const bright = new THREE.MeshBasicMaterial({ color: 0xeaf7ff, transparent: true, opacity: 0.82 });
  let s = 9187;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  for (let i = 0; i < 18; i++) {
    const cloud = new THREE.Group();
    const angle = rand() * Math.PI * 2;
    const radius = 42 + rand() * 95;
    cloud.position.set(Math.cos(angle) * radius, 16 + rand() * 26, Math.sin(angle) * radius);
    const puffs = 3 + Math.floor(rand() * 4);
    for (let p = 0; p < puffs; p++) {
      const w = 4 + rand() * 8;
      const d = 3 + rand() * 6;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9 + rand() * 0.7, d), p % 2 === 0 ? white : bright);
      mesh.position.set((p - puffs / 2) * 2.6 + rand() * 2, rand() * 1.6, (rand() - 0.5) * 3);
      cloud.add(mesh);
    }
    group.add(cloud);
  }
  group.rotation.y = 0.4;
  return group;
}
const clouds = buildClouds();
scene.add(clouds);

// ---------------------------------------------------------------- game objects

const atlas = makeAtlas();
const world = new World(scene, atlas, SEED);
const player = new Player(camera, world);
scene.add(player.highlight);
const shards = new Shards(scene, atlas, SEED);
const audio = new SoundFX();
const inventory = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };

const game = {
  state: 'title',
  gems: 0,
  score: 0,
  blocksPlaced: 0,
  blocksMined: 0,
  elapsed: 0,
  selected: 0,
  time: 0,
  lowWarned: false,
  shotFrames: 0,
  shotCrack: null,
};

const hud = new HUD({
  atlas,
  onStart: () => startGame({ reset: true, lock: true }),
  onResume: () => resumeGame(),
  onAgain: () => startGame({ reset: true, lock: true }),
  onRestart: () => startGame({ reset: true, lock: true }),
});

const crumble = new Crumble(scene, world, atlas, audio, {
  onWarning: () => {
    hud.toast('The rim is cracking — mind your footing!', 'warn', 2600);
  },
  onRingFallen: (ring, count) => {
    if (game.state !== 'play' && !SHOT_MODE) return;
    shards.spawn();
    hud.toast('The rim fell away. A new gem shard drifts further out.', '', 2600);
    if (crumble.integrity() <= 32 && !game.lowWarned) {
      game.lowWarned = true;
      hud.toast('Island integrity critical!', 'warn', 3000);
    }
    if (count > 90) hud.toast('A whole shelf of rock slipped into the void.', '', 2200);
  },
  onCoreGone: () => {
    if (game.state === 'play') loseGame('core');
  },
});

function scoreNow() {
  return game.gems * 100 + game.blocksPlaced * 5;
}

function timeText(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function resetInventory() {
  for (const id of HOTBAR) inventory[id] = 0;
  game.selected = 0;
}

function resetWorld() {
  const spawn = world.generate(SEED);
  player.spawn(spawn);
  player.enabled = false;
  shards.reset();
  crumble.reset();
  game.gems = 0;
  game.score = 0;
  game.blocksPlaced = 0;
  game.blocksMined = 0;
  game.elapsed = 0;
  game.lowWarned = false;
  resetInventory();
  hud.buildHotbar(inventory, game.selected);
}

function requestLock() {
  if (SHOT_MODE) return;
  const el = renderer.domElement;
  if (el.requestPointerLock) {
    try {
      const maybe = el.requestPointerLock();
      if (maybe && typeof maybe.catch === 'function') maybe.catch(() => {});
    } catch {
      /* pointer lock is a nicety; the game still runs without it */
    }
  }
}

function startGame({ reset = true, lock = true } = {}) {
  if (reset) resetWorld();
  game.state = 'play';
  player.enabled = true;
  hud.hideAllScreens();
  hud.showHud(true);
  hud.setCrumble(1, false, 20);
  audio.ensure();
  audio.startMusic();
  if (lock) requestLock();
  if (!SHOT_MODE) hud.toast('Mine blocks with left click, build with right click.', '', 3200);
}

function pauseGame() {
  if (game.state !== 'play') return;
  game.state = 'paused';
  player.enabled = false;
  player.keys.clear();
  hud.showPause();
  if (document.pointerLockElement) document.exitPointerLock();
  audio.stopMusic();
}

function resumeGame() {
  if (game.state !== 'paused') return;
  game.state = 'play';
  player.enabled = true;
  hud.hidePause();
  audio.ensure();
  audio.startMusic();
  requestLock();
}

function winGame() {
  if (game.state !== 'play') return;
  game.state = 'win';
  player.enabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  audio.stopMusic();
  audio.win();
  game.score = scoreNow();
  hud.showWin({
    gems: game.gems,
    score: game.score,
    time: timeText(game.elapsed),
    placed: game.blocksPlaced,
  });
}

function loseGame(reason) {
  if (game.state !== 'play') return;
  game.state = 'lose';
  player.enabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  audio.stopMusic();
  audio.lose();
  game.score = scoreNow();
  const fell = reason === 'fell';
  hud.showLose({
    kicker: fell ? 'THE VOID TAKES ITS DUE' : 'THE ISLE IS GONE',
    title: fell ? 'LOST TO THE VOID' : 'THE CORE CRUMBLED',
    line: fell ? 'You stepped past the last block and the sky swallowed you.' : 'The final ring of rock broke away beneath your feet.',
    score: game.score,
    gems: game.gems,
    time: timeText(game.elapsed),
  });
}

// ---------------------------------------------------------------- interaction

const held = { left: false, right: false };
let actionCooldown = 0;

function inPlay() {
  return game.state === 'play' && (SHOT_MODE || document.pointerLockElement === renderer.domElement);
}

function doMine() {
  const hit = player.pick();
  if (!hit.hit) return;
  const id = world.get(hit.x, hit.y, hit.z);
  if (id === 0) return;
  world.remove(hit.x, hit.y, hit.z);
  world.flushDirty();
  inventory[id] = (inventory[id] ?? 0) + 1;
  game.blocksMined++;
  audio.mine();
  hud.updateHotbar(inventory, game.selected);
}

function doPlace() {
  const hit = player.pick();
  if (!hit.hit) return;
  const id = HOTBAR[game.selected];
  if ((inventory[id] ?? 0) <= 0) {
    hud.toast(`No ${BLOCKS[id].name} left — mine some first.`, '', 1300);
    return;
  }
  const px = hit.x + hit.nx;
  const py = hit.y + hit.ny;
  const pz = hit.z + hit.nz;
  if (world.solid(px, py, pz)) return;
  if (player.overlapsBody(px, py, pz)) return;
  world.set(px, py, pz, id);
  world.flushDirty();
  inventory[id]--;
  game.blocksPlaced++;
  audio.place();
  hud.updateHotbar(inventory, game.selected);
  hud.setStats({ gems: game.gems, goal: GEM_GOAL, score: scoreNow(), integrity: crumble.integrity() });
}

renderer.domElement.addEventListener('mousedown', (event) => {
  if (game.state !== 'play' || SHOT_MODE) return;
  if (document.pointerLockElement !== renderer.domElement) {
    requestLock();
    return;
  }
  if (event.button === 0) {
    held.left = true;
    actionCooldown = 0;
    doMine();
  } else if (event.button === 2) {
    held.right = true;
    actionCooldown = 0;
    doPlace();
  }
});

window.addEventListener('mouseup', (event) => {
  if (event.button === 0) held.left = false;
  if (event.button === 2) held.right = false;
});
window.addEventListener('contextmenu', (event) => event.preventDefault());

document.addEventListener('mousemove', (event) => {
  if (game.state === 'play' && !SHOT_MODE && document.pointerLockElement === renderer.domElement) {
    player.look(event.movementX, event.movementY);
  }
});

document.addEventListener('pointerlockchange', () => {
  if (SHOT_MODE) return;
  if (!document.pointerLockElement && game.state === 'play') pauseGame();
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyP') {
    if (game.state === 'play') pauseGame();
    else if (game.state === 'paused') resumeGame();
    return;
  }
  if (event.code === 'Escape' && game.state === 'paused') {
    resumeGame();
    return;
  }
  if (game.state !== 'play') return;
  if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown'].includes(event.code)) event.preventDefault();
  player.setKey(event.code, true);
  if (event.code.startsWith('Digit')) {
    const slot = Number.parseInt(event.code.slice(5), 10) - 1;
    if (slot >= 0 && slot < HOTBAR.length) {
      game.selected = slot;
      hud.updateHotbar(inventory, game.selected);
    }
  }
});

window.addEventListener('keyup', (event) => {
  player.setKey(event.code, false);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------- screenshot scenes

function lookAtPoint(x, y, z) {
  const eyeY = player.pos.y + 1.62;
  const dx = x - player.pos.x;
  const dy = y - eyeY;
  const dz = z - player.pos.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  player.yaw = Math.atan2(-dx, -dz);
  player.pitch = Math.asin(Math.max(-1, Math.min(1, dy / len)));
  player.update(0);
}

function standAt(x, z) {
  const top = world.topAt(x, z);
  player.pos.set(x + 0.5, (top ?? 10) + 1.002, z + 0.5);
  player.vel.set(0, 0, 0);
}

/** Finds grass ground with a few blocks of clear air above it, away from tree canopies. */
function findOpenSpot() {
  let best = null;
  for (let x = -14; x <= 14; x++) {
    for (let z = -14; z <= 14; z++) {
      if (Math.abs(x) < 2 && Math.abs(z) < 2) continue;
      const top = world.topAt(x, z);
      if (top === null || top < 3) continue;
      const id = world.get(x, top, z);
      if (id !== 1 && id !== 6) continue;
      let clear = true;
      for (let dy = 1; dy <= 5; dy++) if (world.solid(x, top + dy, z)) clear = false;
      if (!clear) continue;
      if (best === null || top > best.top) best = { x, z, top };
    }
  }
  return best ?? { x: 0, z: 0, top: world.topAt(0, 0) ?? 5 };
}

function stageMining() {
  startGame({ reset: true, lock: false });
  const spot = findOpenSpot();
  standAt(spot.x, spot.z);
  const offsets = [[-3, -1], [3, 1], [-1, 3], [1, -3], [-3, -2], [3, 2], [-2, -2]];
  let target = { x: spot.x - 2, y: spot.top, z: spot.z - 2 };
  for (const [dx, dz] of offsets) {
    const tx = spot.x + dx;
    const tz = spot.z + dz;
    const ty = world.topAt(tx, tz);
    if (ty === null) continue;
    if (Math.abs(ty - spot.top) > 1) continue;
    target = { x: tx, y: ty, z: tz };
    break;
  }
  lookAtPoint(target.x + 0.5, target.y + 0.55, target.z + 0.5);

  // A handful of chips frozen mid-air make the block read as being mined right now.
  const chips = new THREE.Group();
  const turfMat = new THREE.MeshLambertMaterial({ color: 0x77c952 });
  const loamMat = new THREE.MeshLambertMaterial({ color: 0x8a5a35 });
  for (let i = 0; i < 7; i++) {
    const size = 0.07 + Math.random() * 0.1;
    const chip = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), i % 3 === 0 ? loamMat : turfMat);
    chip.position.set(
      target.x + 0.5 + (Math.random() - 0.5) * 1.5,
      target.y + 1.0 + Math.random() * 0.7,
      target.z + 0.5 + (Math.random() - 0.5) * 1.5,
    );
    chip.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    chips.add(chip);
  }
  scene.add(chips);
  game.shotChips = chips;
  player.pick();
  const blocks = [{ x: target.x, y: target.y, z: target.z, id: world.get(target.x, target.y, target.z), ore: false }];
  const mesh = new THREE.Mesh(
    buildBlockGeometry(blocks, atlas, { allFaces: true, tile: CRACK_TILE, inflate: 0.012 }),
    crumble.crackMaterial,
  );
  mesh.renderOrder = 4;
  scene.add(mesh);
  game.shotCrack = mesh;
  Object.assign(inventory, { 1: 12, 2: 9, 3: 21, 4: 4, 5: 6, 6: 7 });
  game.gems = 2;
  game.blocksPlaced = 9;
  game.selected = 2;
  crumble.timer = 11.5;
  hud.buildHotbar(inventory, game.selected);
  hud.setStats({ gems: game.gems, goal: GEM_GOAL, score: scoreNow(), integrity: crumble.integrity() });
}

function stageCrumble() {
  startGame({ reset: true, lock: false });
  crumble.timer = 0;
  crumble.startWarning();
  const cracked = crumble.cracked ?? [];
  let target = null;
  let best = Infinity;
  for (const b of cracked) {
    if (b.x <= 0) continue;
    const d = Math.abs(b.z) * 2 + (24 - b.x);
    if (d < best) {
      best = d;
      target = b;
    }
  }
  if (target) {
    // Hover just off the rim so the cracked edge faces the camera with the island behind it.
    player.pos.set(target.x + 9.0, target.y + 6.5, target.z + 9.0);
    lookAtPoint(target.x + 0.5, target.y + 0.35, target.z + 0.5);
  } else {
    player.pos.set(24, 5, 8);
    lookAtPoint(22, 2, 2);
  }
  Object.assign(inventory, { 1: 6, 2: 14, 3: 26, 4: 3, 5: 2, 6: 9 });
  game.gems = 2;
  game.blocksPlaced = 18;
  game.elapsed = 47;
  game.selected = 2;
  crumble.warningLeft = 2.4;
  hud.buildHotbar(inventory, game.selected);
  hud.setStats({ gems: game.gems, goal: GEM_GOAL, score: scoreNow(), integrity: crumble.integrity() });
  hud.setCrumble(crumble.periodFraction(), true, crumble.warningLeft);
  hud.toast('The rim is cracking — mind your footing!', 'warn', 5000);
}

function stageGems() {
  startGame({ reset: true, lock: false });
  const z = 0;
  const edgeTop = world.topAt(22, z);
  const baseY = Math.max(1, (edgeTop ?? 2) - 1);
  for (let x = 22; x <= 34; x++) {
    world.set(x, baseY, z, x % 6 === 0 ? 4 : 3);
    world.set(x, baseY, z + 1, x % 5 === 0 ? 2 : 3);
  }
  world.flushDirty();
  shards.clear();
  shards.spawned = 0;
  shards.spawn(35, 0, baseY + 2.2);
  shards.spawn(45, 0.55, baseY + 4.6);
  shards.spawned = 3;
  shards.list[0].root.scale.setScalar(1.35);
  shards.list.forEach((shard) => {
    shard.root.updateMatrixWorld(true);
  });
  player.pos.set(26.5, baseY + 1.002, 0.5);
  player.vel.set(0, 0, 0);
  const gem = shards.gemPosition(shards.list[0]);
  lookAtPoint(gem.x, gem.y - 0.05, gem.z);
  Object.assign(inventory, { 1: 4, 2: 7, 3: 18, 4: 2, 5: 1, 6: 3 });
  game.gems = 3;
  game.blocksPlaced = 26;
  game.elapsed = 63;
  game.selected = 2;
  crumble.timer = 7.5;
  hud.buildHotbar(inventory, game.selected);
  hud.setStats({ gems: game.gems, goal: GEM_GOAL, score: scoreNow(), integrity: crumble.integrity() });
  hud.setCrumble(crumble.periodFraction(), false, crumble.timer);
}

function stageShot() {
  if (SHOT === 'title') {
    hud.showTitle();
    hud.ready();
  } else if (SHOT === 'mining') {
    stageMining();
  } else if (SHOT === 'crumble') {
    stageCrumble();
  } else if (SHOT === 'gems') {
    stageGems();
  }
  hud.ready();
}

// ---------------------------------------------------------------- boot and loop

resetWorld();
hud.showTitle();
if (SHOT_MODE) stageShot();

// A small development hook, only present with ?debug=1, used to exercise mining, building,
// the crumble and the win/lose paths from a browser test harness.
if (params.get('debug') === '1') {
  window.__isle = {
    game, world, player, crumble, shards, inventory, hud, audio,
    startGame, pauseGame, resumeGame, winGame, loseGame, doMine, doPlace, scoreNow,
  };
}

const clock = new THREE.Clock();
let titleTime = 0;
let framesRendered = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  game.time += dt;
  titleTime += dt;

  clouds.rotation.y += dt * 0.008;
  shards.update(dt);

  if (game.state === 'title') {
    const radius = 47;
    camera.position.set(Math.cos(titleTime * 0.075) * radius, 27 + Math.sin(titleTime * 0.16) * 3.2, Math.sin(titleTime * 0.075) * radius);
    camera.lookAt(0, 3.5, 0);
  } else if (game.state === 'play' || game.state === 'paused' || game.state === 'win' || game.state === 'lose') {
    if (game.state === 'play' && player.enabled) {
      world.flushDirty();

      if (game.shotCrack) {
        game.shotCrack.position.set((Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.05);
      }

      if (!SHOT_MODE) {
        game.elapsed += dt;
        player.update(dt);
        crumble.update(dt);

        if (actionCooldown > 0) actionCooldown -= dt;
        if (inPlay() && actionCooldown <= 0 && (held.left || held.right)) {
          if (held.left) doMine();
          else doPlace();
          actionCooldown = held.left ? 0.17 : 0.22;
        }

        const eye = camera.position;
        const picked = shards.collect(eye);
        if (picked > 0) {
          game.gems += picked;
          audio.gem();
          hud.toast(`Sky Gem collected! ${game.gems} / ${GEM_GOAL}`, 'gem', 2400);
          if (game.gems >= GEM_GOAL) winGame();
        }
        if (player.fell) loseGame('fell');
        player.pick();
      }

      hud.setStats({
        gems: game.gems,
        goal: GEM_GOAL,
        score: scoreNow(),
        integrity: crumble.integrity(),
      });
      hud.setCrumble(crumble.periodFraction(), crumble.phase === 'warning', crumble.phase === 'warning' ? crumble.warningLeft : crumble.timer);
      hud.setVoidWarning(player.pos.y < 1.5 && player.vel.y < -6);
      hud.updateHotbar(inventory, game.selected);
    } else if (game.state === 'paused') {
      // Freeze the island exactly where the player left it.
    }
  }

  renderer.render(scene, camera);
  framesRendered++;
  if (framesRendered === 2) hud.ready();
  if (SHOT_MODE && framesRendered >= 6 && !window.__shotReady) {
    window.__shotReady = true;
  }
  if (!SHOT_MODE && framesRendered === 2) hud.ready();
}

animate();
