// Boot and game loop for Crumble Isle. Builds the renderer, sky, lights, clouds and Sky Forge,
// wires the world, player, crumble system, gem shards, void wisps, particles, audio and HUD
// together, and stages the screenshot scenes requested with ?shot=title|bridge|gem|forge&seed=N.
import * as THREE from 'three';
import { makeAtlas, BLOCKS, HOTBAR, CRACK_TILE, FORGE_TILE } from './blocks.js';
import { World, buildBlockGeometry } from './world.js';
import { Player } from './player.js';
import { Crumble } from './crumble.js';
import { Shards, GEM_GOAL } from './shards.js';
import { SoundFX } from './audio.js';
import { HUD } from './hud.js';
import { Particles } from './effects.js';
import { Wisps } from './wisps.js';

const params = new URLSearchParams(window.location.search);
const SHOT = params.get('shot');
const SHOT_MODE = ['title', 'bridge', 'gem', 'forge'].includes(SHOT);
const SEED = Number.parseInt(params.get('seed') ?? '7', 10) || 7;

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(SHOT_MODE ? 1 : Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 340);
camera.rotation.order = 'YXZ';

// ---------------------------------------------------------------- settings, bests

const SETTINGS_KEY = 'crumble-isle-settings-v1';
const BEST_KEY = 'crumble-isle-best-v1';
const QUALITY = { low: 0.42, medium: 1, high: 1.75 };

function loadStored(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return { ...fallback, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return fallback;
  }
}

function saveStored(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode or storage full: the game still runs, bests just do not stick */
  }
}

let settings = loadStored(SETTINGS_KEY, { sensitivity: 1, volume: 0.75, quality: 'medium' });
const best = loadStored(BEST_KEY, { score: 0, time: 0 });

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
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

scene.background = new THREE.Color(0xbfe7f9);
scene.fog = new THREE.Fog(0xbfe7f9, 62, 178);

const skyMaterial = new THREE.MeshBasicMaterial({
  map: skyTexture(),
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(250, 32, 20), skyMaterial);
skyDome.frustumCulled = false;
skyDome.renderOrder = -10;
scene.add(skyDome);

const hemi = new THREE.HemisphereLight(0xe6f8ff, 0x6f6a4a, 1.42);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff3cf, 1.72);
sun.position.set(42, 70, 24);
scene.add(sun);
const bounce = new THREE.DirectionalLight(0x86c8ff, 0.4);
bounce.position.set(-30, -20, -40);
scene.add(bounce);

function buildClouds() {
  const group = new THREE.Group();
  group.name = 'clouds';
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
  const bright = new THREE.MeshBasicMaterial({ color: 0xeaf7ff, transparent: true, opacity: 0.8 });
  let s = 9187;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const cloudsList = [];
  for (let i = 0; i < 26; i++) {
    const cloud = new THREE.Group();
    const angle = rand() * Math.PI * 2;
    const radius = 52 + rand() * 120;
    cloud.position.set(Math.cos(angle) * radius, 14 + rand() * 32, Math.sin(angle) * radius);
    const puffs = 3 + Math.floor(rand() * 4);
    for (let p = 0; p < puffs; p++) {
      const w = 4 + rand() * 10;
      const d = 3 + rand() * 7;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9 + rand() * 0.7, d), p % 2 === 0 ? white : bright);
      mesh.position.set((p - puffs / 2) * 2.8 + rand() * 2, rand() * 1.6, (rand() - 0.5) * 3);
      cloud.add(mesh);
    }
    cloud.userData.baseY = cloud.position.y;
    cloud.userData.phase = rand() * Math.PI * 2;
    group.add(cloud);
    cloudsList.push(cloud);
  }
  group.userData.list = cloudsList;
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
const particles = new Particles(scene);
const inventory = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };

if (window.localStorage) {
  player.sensitivity = 0.0023 * settings.sensitivity;
  audio.setVolume(settings.volume);
  particles.setQuality(QUALITY[settings.quality] ?? 1);
}

const game = {
  state: 'title',
  gems: 0,
  score: 0,
  shards: 0,
  shardsEarned: 0,
  blocksPlaced: 0,
  blocksMined: 0,
  elapsed: 0,
  selected: 0,
  time: 0,
  hearts: 3,
  maxHearts: 3,
  lowWarned: false,
  wispDodges: 0,
  achievements: new Set(),
  upgrades: { pickaxe: false, glide: false, magnet: false },
  storm: { phase: 'idle', left: 88, total: 0, dir: new THREE.Vector3(1, 0, 0), warned: false },
  shake: 0,
  nearForge: false,
  shotFrames: 0,
  shotCrack: null,
  best: { score: best.score || 0, time: best.time || 0 },
  newBestScore: false,
  newBestTime: false,
};

const ACHIEVEMENTS = [
  { id: 'first-gem', name: 'First Gem', desc: 'Collect a Sky Gem', icon: '◆' },
  { id: 'bridge-builder', name: 'Bridge Builder', desc: 'Place 50 blocks', icon: '▦' },
  { id: 'survivor', name: 'Survivor', desc: 'Last 5 minutes', icon: '⏱' },
  { id: 'wisp-dodger', name: 'Wisp Dodger', desc: 'Dodge 10 wisps', icon: '✦' },
  { id: 'rich', name: 'Rich', desc: 'Hold 25 crystal shards', icon: '◈' },
];

const UPGRADES = [
  {
    id: 'pickaxe',
    name: 'Tempered Pickaxe',
    icon: '⛏',
    desc: 'Mine twice as fast, so you can carve a bridge before the next rumble.',
    cost: 12,
  },
  {
    id: 'glide',
    name: 'Glide Cloak',
    icon: '⌁',
    desc: 'Hold jump while falling to glide gently over the void.',
    cost: 16,
  },
  {
    id: 'magnet',
    name: 'Gem Magnet',
    icon: '◎',
    desc: 'Sky Gems drift toward you when you get close, so fewer jumps are needed.',
    cost: 18,
  },
];

const hud = new HUD({
  onStart: () => startGame({ reset: true, lock: true }),
  onResume: () => resumeGame(),
  onAgain: () => startGame({ reset: true, lock: true }),
  onRestart: () => startGame({ reset: true, lock: true }),
  onQuit: () => quitToTitle(),
  onOpenMenu: (which) => {
    if (which === 'help' && game.state === 'play') pauseGame();
    if (which === 'settings' && game.state === 'play') pauseGame();
  },
  onCloseMenu: () => {},
  onCloseForge: () => closeForge(),
  onBuyUpgrade: (id) => buyUpgrade(id),
  onSettingsChange: (next) => {
    settings = { ...settings, ...next };
    saveStored(SETTINGS_KEY, settings);
    applySettings(false);
  },
});

const crumble = new Crumble(scene, world, atlas, audio, {
  onWarning: () => {
    hud.toast('The rim is cracking — mind your footing!', 'warn', 2600);
  },
  onDrop: (blocks) => {
    addShake(1);
    particles.collapse(blocks, ['#d8cfc2', '#a89c8a', '#9fd4ff']);
  },
  onRingFallen: (ring, count) => {
    if (game.state !== 'play' && !SHOT_MODE) return;
    shards.spawn();
    wisps.maxActive = Math.min(4, 2 + Math.floor(game.gems / 2));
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

const wisps = new Wisps(scene, particles, {
  onTouch: (wisp) => {
    if (game.state !== 'play' || player.invuln > 0) return;
    game.hearts = Math.max(0, game.hearts - 1);
    player.hurt(wisp?.root.position ?? player.pos, 9);
    addShake(0.85);
    audio.heart();
    hud.setHearts(game.hearts);
    hud.toast('A void wisp knocked the wind out of you!', 'warn', 2200);
    if (game.hearts <= 0) loseGame('wisp');
  },
  onDodge: (count) => {
    if (count === 10) hud.toast('Ten wisps dodged — they are getting personal.', '', 2200);
    checkAchievements();
  },
});

// ---------------------------------------------------------------- the Sky Forge prop

function iconTexture(tile) {
  const tex = new THREE.CanvasTexture(atlas.icons[tile]);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const forgeGroup = new THREE.Group();
forgeGroup.name = 'sky-forge';
const forgeMetal = new THREE.MeshLambertMaterial({ map: iconTexture(FORGE_TILE), color: 0xcdbb9a });
const forgeDark = new THREE.MeshLambertMaterial({ map: iconTexture(FORGE_TILE), color: 0x7d6c53 });
const forgeCrystalMat = new THREE.MeshLambertMaterial({
  color: 0xffe29a,
  emissive: 0xffb347,
  emissiveIntensity: 1.5,
});
const forgeRingMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9 });
const forgeSpriteMap = (() => {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,246,210,0.85)');
  grad.addColorStop(0.3, 'rgba(255,209,102,0.5)');
  grad.addColorStop(0.7, 'rgba(255,150,50,0.12)');
  grad.addColorStop(1, 'rgba(255,120,20,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
})();

let forgeCrystal = null;
let forgeRing = null;
let forgeGlow = null;
let forgeLight = null;
const forgePos = new THREE.Vector3(0.5, 8, 0.5);

function buildForgeProp() {
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.34, 2.6), forgeDark);
  base.position.y = 0.17;
  const step = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 1.9), forgeMetal);
  step.position.y = 0.48;
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.25, 0.78), forgeMetal);
  pillar.position.y = 1.18;
  const anvil = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.26, 0.72), forgeDark);
  anvil.position.set(0, 1.9, 0);
  const horn = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.44), forgeMetal);
  horn.position.set(0.86, 1.86, 0);
  forgeGroup.add(base, step, pillar, anvil, horn);

  forgeCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), forgeCrystalMat);
  forgeCrystal.position.set(0, 2.85, 0);
  forgeGroup.add(forgeCrystal);

  forgeRing = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.045, 6, 28), forgeRingMat);
  forgeRing.position.set(0, 2.85, 0);
  forgeRing.rotation.x = Math.PI / 2;
  forgeGroup.add(forgeRing);

  forgeGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: forgeSpriteMap,
    color: 0xffd166,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  }));
  forgeGlow.position.set(0, 2.85, 0);
  forgeGlow.scale.setScalar(3.4);
  forgeGroup.add(forgeGlow);

  forgeLight = new THREE.PointLight(0xffc46b, 2.2, 13, 2);
  forgeLight.position.set(0, 2.6, 0);
  forgeGroup.add(forgeLight);

  scene.add(forgeGroup);
}
buildForgeProp();

function placeForge() {
  const top = world.topAt(0, 0);
  const y = (top ?? 6) + 1;
  forgeGroup.position.set(0.5, y, 0.5);
  forgePos.set(0.5, y + 1, 0.5);
}

// ---------------------------------------------------------------- lantern light pool

const lanternLights = [];
function updateLanternLights() {
  const positions = world.lanternPositions().slice(0, 10);
  while (lanternLights.length < positions.length) {
    const light = new THREE.PointLight(0xffcf82, 1.7, 9, 2);
    scene.add(light);
    lanternLights.push(light);
  }
  for (let i = 0; i < lanternLights.length; i++) {
    const light = lanternLights[i];
    if (i < positions.length) {
      light.position.copy(positions[i]);
      light.visible = true;
    } else {
      light.visible = false;
    }
  }
}

// ---------------------------------------------------------------- scoring and time

function scoreNow() {
  return game.gems * 100 + game.blocksPlaced * 5 + game.shardsEarned * 2;
}

function timeText(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function applySettings(sync = true) {
  player.sensitivity = 0.0023 * settings.sensitivity;
  audio.setVolume(settings.volume);
  particles.setQuality(QUALITY[settings.quality] ?? 1);
  if (sync) hud.syncSettings(settings);
}

function runStats() {
  return {
    gems: game.gems,
    placed: game.blocksPlaced,
    shards: game.shards,
    shardsEarned: game.shardsEarned,
    time: timeText(game.elapsed),
    score: scoreNow(),
  };
}

function achievementList() {
  return ACHIEVEMENTS.map((a) => ({ ...a, unlocked: game.achievements.has(a.id) }));
}

function unlockAchievement(id) {
  if (game.achievements.has(id)) return;
  game.achievements.add(id);
  const ach = ACHIEVEMENTS.find((a) => a.id === id);
  if (!ach) return;
  hud.setAchievements(achievementList());
  hud.toast(`ACHIEVEMENT · ${ach.name}`, 'ach', 3200);
  audio.achievement();
  if (game.state === 'play') addShake(0.18);
}

function checkAchievements() {
  if (game.state !== 'play') return;
  if (game.gems >= 1) unlockAchievement('first-gem');
  if (game.blocksPlaced >= 50) unlockAchievement('bridge-builder');
  if (game.elapsed >= 300) unlockAchievement('survivor');
  if (game.wispDodges >= 10) unlockAchievement('wisp-dodger');
  if (game.shards >= 25) unlockAchievement('rich');
}

function forgeState() {
  return UPGRADES.map((u) => ({ ...u, owned: !!game.upgrades[u.id] }));
}

function buyUpgrade(id) {
  const upgrade = UPGRADES.find((u) => u.id === id);
  if (!upgrade || game.upgrades[id]) return;
  if (game.shards < upgrade.cost) {
    hud.toast('Not enough crystal shards yet.', 'warn', 1600);
    return;
  }
  game.shards -= upgrade.cost;
  game.upgrades[id] = true;
  if (id === 'glide') player.glideUnlocked = true;
  audio.forge();
  hud.setShards(game.shards);
  hud.updateForge(forgeState(), game.shards);
  hud.toast(`${upgrade.name} forged!`, 'forge', 2400);
  particles.burst(
    { x: forgePos.x, y: forgePos.y + 1.8, z: forgePos.z },
    {
      colors: ['#ffd166', '#fff3cd', '#b9a6ff'],
      count: 40,
      speed: [1.2, 4.2],
      life: [0.6, 1.5],
      size: [0.08, 0.24],
      up: 1.2,
      gravity: -2,
      radius: 0.5,
    },
  );
  checkAchievements();
}

// ---------------------------------------------------------------- run lifecycle

function resetInventory() {
  for (const id of HOTBAR) inventory[id] = 0;
  inventory[7] = 16;
  inventory[8] = 8;
  inventory[9] = 3;
  game.selected = 0;
}

function safeSpawn() {
  for (let r = 3; r <= 8; r++) {
    for (let x = -r; x <= r; x++) {
      for (let z = -r; z <= r; z++) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== r) continue;
        const top = world.topAt(x, z);
        if (top === null || top < 2) continue;
        let clear = true;
        for (let dy = 1; dy <= 3; dy++) if (world.solid(x, top + dy, z)) clear = false;
        if (clear) return new THREE.Vector3(x + 0.5, top + 1.05, z + 0.5);
      }
    }
  }
  return world.spawnPoint();
}

let respawnPoint = new THREE.Vector3(3.5, 12, 3.5);

function resetWorld() {
  world.generate(SEED);
  placeForge();
  respawnPoint = safeSpawn();
  player.spawn(respawnPoint);
  player.enabled = false;
  player.glideUnlocked = false;
  shards.reset();
  crumble.reset();
  wisps.reset();
  particles.clear();
  updateLanternLights();
  game.gems = 0;
  game.score = 0;
  game.shards = 0;
  game.shardsEarned = 0;
  game.blocksPlaced = 0;
  game.blocksMined = 0;
  game.elapsed = 0;
  game.hearts = game.maxHearts;
  game.lowWarned = false;
  game.wispDodges = 0;
  game.achievements.clear();
  game.upgrades = { pickaxe: false, glide: false, magnet: false };
  game.storm = { phase: 'idle', left: 88, total: 0, dir: new THREE.Vector3(1, 0, 0), warned: false };
  game.shake = 0;
  game.nearForge = false;
  resetInventory();
  hud.buildHearts(game.maxHearts);
  hud.setHearts(game.hearts);
  hud.setShards(0);
  hud.setAchievements(achievementList());
  hud.setStorm(null);
  hud.setForgePrompt(false);
  hud.setGliding(false);
  hud.buildHotbar(atlas, inventory, game.selected);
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
  hud.hideSettings();
  hud.hideHelp();
  hud.hideForge();
  game.state = 'play';
  player.enabled = true;
  hud.hideAllScreens();
  hud.showHud(true);
  hud.setCrumble(1, false, 20);
  applySettings(false);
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
  hud.setGliding(false);
  hud.setStorm(null);
  hud.setForgePrompt(false, 0);
  hud.showPause(runStats());
  if (document.pointerLockElement) document.exitPointerLock();
  audio.stopMusic();
}

function resumeGame() {
  if (game.state !== 'paused') return;
  if (hud.settingsVisible || hud.helpVisible) return;
  game.state = 'play';
  player.enabled = true;
  hud.hidePause();
  audio.ensure();
  audio.startMusic();
  requestLock();
}

function quitToTitle() {
  hud.hideSettings();
  hud.hideHelp();
  hud.hideForge();
  hud.hidePause();
  if (document.pointerLockElement) document.exitPointerLock();
  audio.stopMusic();
  resetWorld();
  game.state = 'title';
  player.enabled = false;
  hud.showTitle();
  hud.setBest({ score: game.best.score, time: game.best.time ? timeText(game.best.time) : '' });
}

function finalizeBest(isWin) {
  const score = scoreNow();
  game.newBestScore = score > game.best.score;
  if (game.newBestScore) game.best.score = score;
  game.newBestTime = false;
  if (isWin && (game.best.time === 0 || game.elapsed < game.best.time)) {
    game.best.time = Math.max(1, Math.round(game.elapsed));
    game.newBestTime = true;
  }
  saveStored(BEST_KEY, game.best);
  hud.setBest({ score: game.best.score, time: game.best.time ? timeText(game.best.time) : '' });
  return game.newBestScore || game.newBestTime;
}

function winGame() {
  if (game.state !== 'play') return;
  game.state = 'win';
  player.enabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  audio.stopMusic();
  audio.win();
  const newBest = finalizeBest(true);
  hud.showWin({ ...runStats(), newBest });
}

function loseGame(reason) {
  if (game.state !== 'play') return;
  game.state = 'lose';
  player.enabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  audio.stopMusic();
  audio.lose();
  addShake(0.9);
  const newBest = finalizeBest(false);
  const copy = {
    void: {
      kicker: 'THE VOID TAKES ITS DUE',
      title: 'LOST TO THE VOID',
      line: 'Your last heart slipped into the endless sky.',
    },
    wisp: {
      kicker: 'THE WISPS CLOSE IN',
      title: 'YOUR LIGHT WENT OUT',
      line: 'The void wisps drained the last of your hearts.',
    },
    core: {
      kicker: 'THE ISLE IS GONE',
      title: 'THE CORE CRUMBLED',
      line: 'The final ring of rock broke away beneath your feet.',
    },
  }[reason] ?? {
    kicker: 'THE ISLE IS GONE',
    title: 'LOST TO THE VOID',
    line: 'The last rock slipped out from under you.',
  };
  hud.showLose({ ...copy, ...runStats(), newBest });
}

// ---------------------------------------------------------------- forge / pause menu

function openForge() {
  if (game.state !== 'play' || !game.nearForge) return;
  game.state = 'forge';
  player.enabled = false;
  player.keys.clear();
  hud.setForgePrompt(false, 0);
  hud.setGliding(false);
  hud.showForge(forgeState(), game.shards);
  if (document.pointerLockElement) document.exitPointerLock();
}

function closeForge() {
  if (game.state !== 'forge') return;
  hud.hideForge();
  game.state = 'play';
  player.enabled = true;
  audio.ensure();
  requestLock();
}

function addShake(amount) {
  game.shake = Math.max(game.shake, amount);
}

// ---------------------------------------------------------------- interaction

const held = { left: false, right: false };
let actionCooldown = 0;

function inPlay() {
  return game.state === 'play' && (SHOT_MODE || document.pointerLockElement === renderer.domElement);
}

function refreshMiningView() {
  world.flushDirty();
  updateLanternLights();
  hud.updateHotbar(inventory, game.selected);
  hud.setShards(game.shards);
}

function doMine() {
  const hit = player.pick();
  if (!hit.hit) return;
  const id = world.get(hit.x, hit.y, hit.z);
  if (id === 0) return;
  world.remove(hit.x, hit.y, hit.z);
  if (id === 10) {
    game.shards += 3;
    game.shardsEarned += 3;
    particles.burst(
      { x: hit.x + 0.5, y: hit.y + 0.5, z: hit.z + 0.5 },
      {
        colors: ['#7df6e1', '#b8fff2', '#3fd3c4', '#ffffff'],
        count: 22,
        speed: [0.8, 3.4],
        life: [0.35, 0.9],
        size: [0.09, 0.22],
        up: 0.9,
        gravity: -3,
      },
    );
  } else {
    inventory[id] = (inventory[id] ?? 0) + 1;
  }
  game.blocksMined++;
  audio.mine();
  refreshMiningView();
  checkAchievements();
  if (game.shards >= 25) hud.setShards(game.shards);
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
  inventory[id]--;
  game.blocksPlaced++;
  audio.place();
  refreshMiningView();
  checkAchievements();
  hud.setStats({ gems: game.gems, goal: GEM_GOAL, score: scoreNow(), integrity: crumble.integrity(), shards: game.shards });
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

window.addEventListener('wheel', (event) => {
  if (game.state !== 'play' || SHOT_MODE) return;
  const dir = Math.sign(event.deltaY);
  if (!dir) return;
  game.selected = (game.selected + dir + HOTBAR.length) % HOTBAR.length;
  hud.updateHotbar(inventory, game.selected);
}, { passive: true });

window.addEventListener('keydown', (event) => {
  // Overlays take priority over the simulation.
  if (hud.forgeOpen) {
    if (event.code === 'Escape' || event.code === 'KeyE') {
      event.preventDefault();
      closeForge();
    }
    return;
  }
  if (hud.settingsVisible) {
    if (event.code === 'Escape') {
      event.preventDefault();
      hud.hideSettings();
    }
    return;
  }
  if (hud.helpVisible) {
    if (event.code === 'Escape' || event.code === 'KeyH') {
      event.preventDefault();
      hud.hideHelp();
    }
    return;
  }
  if (event.code === 'KeyP' || (event.code === 'Escape' && game.state === 'paused')) {
    if (game.state === 'play') pauseGame();
    else if (game.state === 'paused') resumeGame();
    return;
  }
  if (event.code === 'KeyH') {
    if (game.state === 'play') pauseGame();
    hud.showHelp();
    return;
  }
  if (game.state !== 'play') return;
  if (event.code === 'KeyE') {
    openForge();
    return;
  }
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

// ---------------------------------------------------------------- storm gusts

function updateStorm(dt) {
  const storm = game.storm;
  if (storm.phase === 'idle') {
    storm.left -= dt;
    if (storm.left <= 3.5) {
      storm.phase = 'warning';
      storm.left = 3.5;
      storm.total = 3.5;
      const angle = Math.random() * Math.PI * 2;
      storm.dir.set(Math.cos(angle), 0, Math.sin(angle));
      audio.storm();
      hud.toast('STORM BREWING — brace yourself!', 'warn', 2600);
    }
    return;
  }

  if (storm.phase === 'warning') {
    storm.left -= dt;
    // Streaks of dust racing ahead of the gust.
    for (let i = 0; i < 3; i++) {
      const p = player.pos;
      particles.emit(
        { x: p.x + (Math.random() - 0.5) * 9, y: p.y + 0.4 + Math.random() * 3.4, z: p.z + (Math.random() - 0.5) * 9 },
        {
          colors: ['#e8f6ff', '#bfe1f7', '#ffffff'],
          speed: [1.4, 3.2],
          life: [0.5, 1.1],
          size: [0.05, 0.14],
          up: 0.2,
          gravity: -0.4,
          drag: 0.5,
          radius: 0.2,
          fade: 0.8,
        },
      );
    }
    if (storm.left <= 0) {
      storm.phase = 'active';
      storm.left = 3;
      storm.total = 3;
    }
    return;
  }

  // Active gust: push the player sideways and fill the air with wind streaks.
  storm.left -= dt;
  player.wind.x += storm.dir.x * 26 * dt;
  player.wind.z += storm.dir.z * 26 * dt;
  player.wind.x = Math.max(-10, Math.min(10, player.wind.x));
  player.wind.z = Math.max(-10, Math.min(10, player.wind.z));
  for (let i = 0; i < 4; i++) {
    const p = player.pos;
    particles.emit(
      { x: p.x - storm.dir.x * 6 + (Math.random() - 0.5) * 7, y: p.y + Math.random() * 3.2, z: p.z - storm.dir.z * 6 + (Math.random() - 0.5) * 7 },
      {
        colors: ['#f2fbff', '#cbe8ff', '#ffffff'],
        speed: [2.5, 5],
        life: [0.4, 0.9],
        size: [0.05, 0.15],
        up: 0.12,
        gravity: -0.2,
        drag: 0.2,
        radius: 0.2,
        fade: 0.85,
      },
    );
  }
  if (storm.left <= 0) {
    storm.phase = 'idle';
    storm.left = 84 + Math.random() * 18;
    storm.warned = false;
    hud.toast('The gust passes. The isle exhales.', '', 1800);
  }
}

function stormHudState() {
  const storm = game.storm;
  if (storm.phase === 'idle') return null;
  return { phase: storm.phase, left: storm.left, total: storm.total || 3 };
}

// ---------------------------------------------------------------- gem collection / falls

function handleGemCollect() {
  const picked = shards.collect(camera.position);
  if (picked.length === 0) return;
  game.gems += picked.length;
  for (const pos of picked) {
    particles.burst(pos, {
      colors: ['#b8fff2', '#7df6e1', '#ffffff', '#ffd166'],
      count: 44,
      speed: [1.2, 4.4],
      life: [0.5, 1.4],
      size: [0.1, 0.28],
      up: 1,
      gravity: -2.4,
      radius: 0.35,
    });
  }
  audio.gem();
  addShake(0.22);
  hud.toast(`Sky Gem collected! ${game.gems} / ${GEM_GOAL}`, 'gem', 2400);
  // Every second gem shortens the rumble interval, 20s down to the 12s floor.
  crumble.setPeriod(20 - Math.floor(game.gems / 2) * 2);
  wisps.maxActive = Math.min(4, 2 + Math.floor(game.gems / 2));
  unlockAchievement('first-gem');
  if (game.gems >= 1) checkAchievements();
  if (game.gems >= GEM_GOAL) winGame();
}

function handleVoidFall() {
  if (!player.fell) return;
  player.fell = false;
  game.hearts = Math.max(0, game.hearts - 1);
  addShake(0.75);
  audio.heart();
  hud.setHearts(game.hearts);
  if (game.hearts <= 0) {
    loseGame('void');
    return;
  }
  respawnPoint = safeSpawn();
  player.respawn(respawnPoint);
  hud.toast('The void spat you back to the core — one heart lighter.', 'warn', 2800);
}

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

function setShotStats({ gems, placed, shards, elapsed, hearts, integrity }) {
  game.gems = gems;
  game.blocksPlaced = placed;
  game.shards = shards;
  game.shardsEarned = shards;
  game.elapsed = elapsed;
  game.hearts = hearts;
  hud.setHearts(hearts);
  hud.setShards(shards);
  hud.setStats({ gems, goal: GEM_GOAL, score: scoreNow(), integrity, shards });
}

function findEdgeX(z = 0) {
  for (let x = 27; x >= 16; x--) {
    if (world.topAt(x, z) !== null) return x;
  }
  return 22;
}

function spawnShotShard(x, z, rootY, theme) {
  shards.clear();
  shards.spawned = 0;
  shards.gemsCollected = 0;
  const dist = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  return shards.spawn(dist, angle, rootY, theme);
}

function stageBridge() {
  startGame({ reset: true, lock: false });
  const edgeX = findEdgeX(0);
  const baseY = world.topAt(edgeX, 0) ?? 3;

  // Crack the island's own outermost ring BEFORE the bridge exists, otherwise the new planks
  // become the "outermost ring" and the rim never gets its fracture overlay.
  crumble.timer = 0;
  crumble.startWarning();
  crumble.warningLeft = 8;

  // Main bridge out from the rim, then an L-shaped branch toward a frost shard.
  for (let x = edgeX; x <= edgeX + 8; x++) {
    world.setRaw(x, baseY, 0, 7);
    world.setRaw(x, baseY, 1, 7);
  }
  for (let z = 2; z <= 10; z++) {
    world.setRaw(edgeX + 7, baseY, z, 7);
    world.setRaw(edgeX + 8, baseY, z, 7);
  }
  world.rebuildAll();
  updateLanternLights();

  const shard = spawnShotShard(edgeX + 7.6, 13.0, baseY + 1.35, 0);
  if (shard) shard.root.updateMatrixWorld(true);

  player.pos.set(edgeX + 7.5, baseY + 1.002, 4.4);
  player.vel.set(0, 0, 0);
  lookAtPoint(edgeX + 5.6, baseY + 2.5, 14.5);

  // A second, slightly thicker overlay on the rim the camera can actually see, plus a shelf of
  // debris knocked loose so the collapse reads in the frame. Player-built planks are excluded.
  const visibleCrack = (crumble.cracked ?? []).filter((b) => b.z > 4 && b.z < 22 && b.x > 8 && b.id !== 7);
  if (visibleCrack.length > 0) {
    // A second, slightly thicker overlay on the rim the camera can actually see.
    const geometry = buildBlockGeometry(visibleCrack, atlas, {
      allFaces: true,
      tile: CRACK_TILE,
      inflate: 0.02,
    });
    const overlay = new THREE.Mesh(geometry, crumble.crackMaterial);
    overlay.renderOrder = 4;
    scene.add(overlay);
    game.shotCrack = overlay;
    crumble.spawnDebris(visibleCrack.slice(0, 220));
    crumble.updateDebris(0.24);
    particles.collapse(visibleCrack, ['#e1d7c6', '#b3a591', '#cfe6ff']);
  }
  for (let i = 0; i < 10; i++) {
    particles.burst(
      { x: edgeX - 2 + Math.random() * 4, y: baseY - 1 - Math.random() * 2, z: 5 + Math.random() * 12 },
      {
        colors: ['#efe6d4', '#c6b9a3', '#9fd4ff'],
        count: 7,
        speed: [0.4, 1.8],
        life: [2.0, 4.2],
        size: [0.16, 0.42],
        up: 0.4,
        gravity: -0.6,
        drag: 0.6,
        radius: 0.8,
      },
    );
  }

  Object.assign(inventory, { 1: 4, 2: 6, 3: 9, 4: 2, 5: 3, 6: 2, 7: 18, 8: 5, 9: 2 });
  game.selected = 6;
  game.achievements = new Set(['first-gem', 'bridge-builder']);
  hud.setAchievements(achievementList());
  hud.buildHotbar(atlas, inventory, game.selected);
  setShotStats({ gems: 3, placed: 26, shards: 14, elapsed: 58, hearts: 2, integrity: crumble.integrity() });
  hud.setCrumble(1, true, 8);
  hud.toast('The rim is cracking — keep building!', 'warn', 9000);
}

function stageGem() {
  startGame({ reset: true, lock: false });
  const edgeX = findEdgeX(0);
  const baseY = world.topAt(edgeX, 0) ?? 3;
  for (let x = edgeX; x <= edgeX + 4; x++) {
    world.setRaw(x, baseY, 0, 7);
    world.setRaw(x, baseY, 1, 7);
  }
  world.rebuildAll();
  updateLanternLights();

  const shard = spawnShotShard(edgeX + 7.4, 0, baseY + 0.55, 2);
  if (shard) shard.root.updateMatrixWorld(true);
  const gem = shard ? shards.gemPosition(shard).clone() : new THREE.Vector3(edgeX + 7.4, baseY + 2.1, 0);

  player.pos.set(edgeX + 2.2, baseY + 1.002, 0.5);
  player.vel.set(0, 0, 0);
  lookAtPoint(gem.x, gem.y - 0.2, gem.z);

  // Sparkles caught mid-burst around the gem.
  particles.burst(gem, {
    colors: ['#efe6ff', '#c9b3ff', '#ffffff', '#ffd166'],
    count: 80,
    speed: [0.5, 2.2],
    life: [1.6, 3.8],
    size: [0.1, 0.3],
    up: 0.5,
    gravity: -0.5,
    drag: 0.35,
    radius: 0.6,
  });
  for (let i = 0; i < 5; i++) {
    particles.burst({ x: gem.x, y: gem.y, z: gem.z }, {
      colors: ['#b8fff2', '#ffffff'],
      count: 8,
      speed: [0.2, 1.2],
      life: [2.2, 3.6],
      size: [0.07, 0.18],
      up: 0.8,
      gravity: -0.2,
      drag: 0.4,
      radius: 0.9,
    });
  }

  // A wisp hovers off to the right, close enough to feel like a threat.
  wisps.reset();
  wisps.maxActive = 3;
  wisps.spawnAt(new THREE.Vector3(edgeX + 9.6, baseY + 2.7, 2.4));
  wisps.spawnAt(new THREE.Vector3(edgeX + 8.4, baseY + 3.4, -2.8));

  Object.assign(inventory, { 1: 2, 2: 5, 3: 12, 4: 1, 5: 2, 6: 0, 7: 11, 8: 3, 9: 1 });
  game.selected = 6;
  game.upgrades.magnet = true;
  game.achievements = new Set(['first-gem', 'bridge-builder', 'rich']);
  hud.setAchievements(achievementList());
  hud.buildHotbar(atlas, inventory, game.selected);
  setShotStats({ gems: 4, placed: 34, shards: 19, elapsed: 74, hearts: 3, integrity: crumble.integrity() });
  crumble.timer = 9.4;
  hud.setCrumble(crumble.periodFraction(), false, crumble.timer);
  hud.toast('Sky Gem collected! 4 / 8', 'gem', 9000);
}

function stageForge() {
  startGame({ reset: true, lock: false });
  // Hover the camera just above the slope so the forge crystal clears the central hill.
  player.pos.set(7.5, forgePos.y + 0.8, 7.5);
  player.vel.set(0, 0, 0);
  // Angle the view well past the forge so the lit station sits clear of the open panel.
  lookAtPoint(forgePos.x - 18, forgePos.y + 2.0, forgePos.z + 3.0);

  Object.assign(inventory, { 1: 5, 2: 8, 3: 15, 4: 3, 5: 4, 6: 2, 7: 13, 8: 6, 9: 2 });
  game.selected = 6;
  game.upgrades.glide = true;
  game.achievements = new Set(['first-gem', 'bridge-builder']);
  hud.setAchievements(achievementList());
  hud.buildHotbar(atlas, inventory, game.selected);
  setShotStats({ gems: 3, placed: 41, shards: 21, elapsed: 96, hearts: 2, integrity: crumble.integrity() });
  crumble.timer = 6.2;
  hud.setCrumble(crumble.periodFraction(), false, crumble.timer);
  hud.showForge(forgeState(), game.shards);
  player.enabled = false;
  particles.burst({ x: forgePos.x, y: forgePos.y + 1.9, z: forgePos.z }, {
    colors: ['#ffd166', '#fff3cd', '#b9a6ff'],
    count: 30,
    speed: [0.3, 1.6],
    life: [1.8, 3.6],
    size: [0.08, 0.22],
    up: 1,
    gravity: -0.3,
    radius: 0.6,
  });
}

function stageShot() {
  if (SHOT === 'title') {
    hud.showTitle();
    hud.setBest({ score: game.best.score, time: game.best.time ? timeText(game.best.time) : '' });
  } else if (SHOT === 'bridge') {
    stageBridge();
  } else if (SHOT === 'gem') {
    stageGem();
  } else if (SHOT === 'forge') {
    stageForge();
  }
  hud.ready();
}

// ---------------------------------------------------------------- boot and loop

resetWorld();
applySettings(true);
hud.setBest({ score: game.best.score, time: game.best.time ? timeText(game.best.time) : '' });
hud.showTitle();
if (SHOT_MODE) stageShot();

// A small development hook, only present with ?debug=1, used to exercise mining, building,
// the crumble, the forge and the win/lose paths from a browser test harness.
if (params.get('debug') === '1') {
  window.__isle = {
    game, world, player, crumble, shards, wisps, particles, inventory, hud, audio, forgePos,
    ACHIEVEMENTS, UPGRADES, startGame, pauseGame, resumeGame, winGame, loseGame, doMine, doPlace,
    scoreNow, openForge, closeForge, buyUpgrade, checkAchievements, unlockAchievement,
    updateStorm, handleVoidFall, settings,
  };
}

const clock = new THREE.Clock();
let titleTime = 0;
let framesRendered = 0;
let hudTick = 0;

function animateForge(dt) {
  if (!forgeCrystal) return;
  const t = game.time;
  forgeCrystal.rotation.y += dt * 0.9;
  forgeCrystal.rotation.x = Math.sin(t * 0.6) * 0.2;
  forgeCrystal.position.y = 2.85 + Math.sin(t * 1.4) * 0.1;
  if (forgeRing) {
    forgeRing.rotation.z += dt * 0.6;
    forgeRing.position.y = 2.85 + Math.sin(t * 1.4 + 0.5) * 0.1;
  }
  if (forgeGlow) forgeGlow.scale.setScalar(3.4 + Math.sin(t * 2.1) * 0.22);
  if (forgeLight) forgeLight.intensity = 2.1 + Math.sin(t * 3.2) * 0.28;
}

function applyCameraShake(dt) {
  if (game.shake <= 0) return;
  game.shake = Math.max(0, game.shake - dt * 1.9);
  const strength = game.shake * game.shake * 0.22;
  camera.position.x += (Math.random() - 0.5) * strength;
  camera.position.y += (Math.random() - 0.5) * strength;
  camera.position.z += (Math.random() - 0.5) * strength;
  camera.rotation.z += (Math.random() - 0.5) * strength * 0.55;
}

function updateWispHum() {
  if (game.state !== 'play' || !player.enabled) {
    audio.setHum(0);
    return;
  }
  const dist = wisps.nearestDistance(camera.position);
  const level = dist === Infinity ? 0 : Math.max(0, Math.min(1, 1 - dist / 24));
  audio.setHum(level);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  game.time += dt;
  titleTime += dt;

  skyMaterial.color.setRGB(1, 1, 1).lerp(new THREE.Color(0xffd9b4), 0.5 + 0.5 * Math.sin(game.time * 0.022));
  clouds.rotation.y += dt * 0.007;
  for (const cloud of clouds.userData.list) {
    cloud.position.y = cloud.userData.baseY + Math.sin(game.time * 0.12 + cloud.userData.phase) * 1.6;
  }
  animateForge(dt);
  shards.update(dt, { eye: camera.position, magnet: game.state === 'play' && game.upgrades.magnet });

  if (SHOT_MODE) {
    wisps.update(dt, camera.position, { active: false });
  } else if (game.state === 'play' && player.enabled) {
    const spawnPoints = shards.list
      .filter((s) => !s.collected)
      .map((s) => s.root.position.clone().add(new THREE.Vector3(0, 1.4, 0)));
    wisps.update(dt, camera.position, { active: true, spawnPoints, playerPos: player.pos });
  } else {
    wisps.update(dt, camera.position, { active: false });
  }
  particles.update(dt);
  updateWispHum();

  if (game.state === 'title') {
    const radius = 47;
    camera.position.set(
      Math.cos(titleTime * 0.075) * radius,
      27 + Math.sin(titleTime * 0.16) * 3.2,
      Math.sin(titleTime * 0.075) * radius,
    );
    camera.lookAt(0, 3.5, 0);
  } else if (game.state === 'play' || game.state === 'paused' || game.state === 'forge' || game.state === 'win' || game.state === 'lose') {
    if (game.state === 'play' && player.enabled) {
      if (game.shotCrack) {
        game.shotCrack.position.set((Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.05);
      }

      if (!SHOT_MODE) {
        game.elapsed += dt;
        player.update(dt);
        handleVoidFall();
        if (game.state !== 'play') {
          // A fall may have ended the run; stop the simulation for this frame.
          applyCameraShake(dt);
          renderer.render(scene, camera);
          framesRendered++;
          return;
        }
        crumble.update(dt);
        updateStorm(dt);

        if (actionCooldown > 0) actionCooldown -= dt;
        if (inPlay() && actionCooldown <= 0 && (held.left || held.right)) {
          if (held.left) doMine();
          else doPlace();
          actionCooldown = held.left ? (game.upgrades.pickaxe ? 0.085 : 0.17) : 0.2;
        }

        handleGemCollect();
        if (game.state === 'play') player.pick();
        checkAchievements();
      }

      if (!SHOT_MODE) {
        hudTick += dt;
        const near = Math.hypot(player.pos.x - forgePos.x, player.pos.z - forgePos.z) < 4.2;
        game.nearForge = near;
        hud.setStats({
          gems: game.gems,
          goal: GEM_GOAL,
          score: scoreNow(),
          integrity: crumble.integrity(),
          shards: game.shards,
        });
        hud.setCrumble(crumble.periodFraction(), crumble.phase === 'warning', crumble.phase === 'warning' ? crumble.warningLeft : crumble.timer);
        hud.setHearts(game.hearts);
        hud.setShards(game.shards);
        hud.setGliding(player.gliding);
        hud.setVoidWarning(player.pos.y < 1.5 && player.vel.y < -6);
        hud.setStorm(stormHudState());
        hud.setForgePrompt(near && game.state === 'play', game.shards);
        hud.updateHotbar(inventory, game.selected);
        if (hudTick >= 0.25) hudTick = 0;
      }
    } else if (game.state === 'paused' || game.state === 'forge') {
      // Freeze the island exactly where the player left it, menus stay interactive.
    }
  }

  applyCameraShake(dt);
  renderer.render(scene, camera);
  framesRendered++;
  if (framesRendered === 2) hud.ready();
  if (SHOT_MODE && framesRendered >= 6 && !window.__shotReady) {
    window.__shotReady = true;
  }
}

animate();
