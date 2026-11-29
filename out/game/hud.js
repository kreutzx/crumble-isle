// The DOM side of the game: title, pause and result screens, hearts and stat readouts, the crumble
// and storm meters, the achievements panel, the Sky Forge and settings overlays, a help sheet, the
// selectable hotbar with live counts, and short toast messages for events.
import { BLOCKS, HOTBAR } from './blocks.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.title = $('title');
    this.pause = $('pause');
    this.winScreen = $('win');
    this.loseScreen = $('lose');
    this.hud = $('hud');
    this.loading = $('loading');
    this.hotbarEl = $('hotbar');
    this.toastsEl = $('toasts');
    this.crumbleMeter = $('crumble-meter');
    this.crumbleFill = $('crumble-fill');
    this.crumbleLabel = $('crumble-label');
    this.gemCount = $('gem-count');
    this.gemPips = $('gem-pips');
    this.shardCount = $('shard-count');
    this.scoreValue = $('score-value');
    this.integrityValue = $('integrity-value');
    this.integrityFill = $('integrity-fill');
    this.integrityStat = $('stat-integrity');
    this.runObjective = $('run-objective');
    this.floating = $('floating');
    this.objectiveTimer = null;
    this.pipEls = [];
    this.voidWarning = $('void-warning');
    this.heartsEl = $('hearts');
    this.stormBanner = $('storm-banner');
    this.stormLabel = $('storm-label');
    this.stormFill = $('storm-fill');
    this.forgePrompt = $('forge-prompt');
    this.forgePromptShards = $('forge-prompt-shards');
    this.glideIndicator = $('glide-indicator');
    this.achList = $('ach-list');
    this.achCount = $('ach-count');
    this.forge = $('forge');
    this.forgeShards = $('forge-shards');
    this.forgeUpgrades = $('forge-upgrades');
    this.settings = $('settings');
    this.help = $('help');
    this.slots = [];
    this.heartEls = [];
    this.built = false;
    this.achBuilt = false;
    this.forgeCards = new Map();
    this.settingsOpen = false;
    this.syncingSettings = false;

    $('start-button').addEventListener('click', () => callbacks.onStart?.());
    $('resume-button').addEventListener('click', () => callbacks.onResume?.());
    $('again-button').addEventListener('click', () => callbacks.onAgain?.());
    $('restart-button').addEventListener('click', () => callbacks.onRestart?.());
    $('quit-button').addEventListener('click', () => callbacks.onQuit?.());

    $('settings-button').addEventListener('click', () => this.showSettings());
    $('pause-settings').addEventListener('click', () => this.showSettings());
    $('help-button').addEventListener('click', () => this.showHelp());
    $('pause-help').addEventListener('click', () => this.showHelp());
    $('settings-close').addEventListener('click', () => this.hideSettings());
    $('help-close').addEventListener('click', () => this.hideHelp());
    $('forge-close').addEventListener('click', () => callbacks.onCloseForge?.());

    const sensitivity = $('set-sensitivity');
    const volume = $('set-volume');
    const quality = $('set-quality');
    const emit = () => {
      if (this.syncingSettings) return;
      this.readSettingsLabels();
      callbacks.onSettingsChange?.({
        sensitivity: Number(sensitivity.value),
        volume: Number(volume.value),
        quality: quality.value,
      });
    };
    sensitivity.addEventListener('input', emit);
    volume.addEventListener('input', emit);
    quality.addEventListener('change', emit);
  }

  // ------------------------------------------------------------ hotbar

  buildHotbar(atlas, counts, selected) {
    this.atlas = atlas;
    if (!this.built) {
      HOTBAR.forEach((id, index) => {
        const block = BLOCKS[id];
        const slot = document.createElement('div');
        slot.className = 'slot';
        const icon = document.createElement('canvas');
        icon.width = 16;
        icon.height = 16;
        const ctx = icon.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(atlas.icons[block.tiles.top], 0, 0, 16, 16);
        const key = document.createElement('span');
        key.className = 'key';
        key.textContent = String(index + 1);
        const count = document.createElement('span');
        count.className = 'count';
        count.textContent = '0';
        const name = document.createElement('span');
        name.className = 'name';
        name.textContent = block.name;
        slot.append(icon, key, count, name);
        slot.title = block.name;
        this.hotbarEl.appendChild(slot);
        this.slots.push({ el: slot, count, id });
      });
      this.built = true;
    }
    this.updateHotbar(counts, selected);
  }

  updateHotbar(counts, selected) {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const n = counts[slot.id] ?? 0;
      slot.count.textContent = String(n);
      slot.el.classList.toggle('selected', i === selected);
      slot.el.classList.toggle('empty', n === 0);
    }
  }

  // ------------------------------------------------------------ stats

  buildHearts(max) {
    if (this.heartEls.length === max) return;
    this.heartsEl.innerHTML = '';
    this.heartEls = [];
    for (let i = 0; i < max; i++) {
      const heart = document.createElement('span');
      heart.className = 'heart';
      heart.textContent = '♥';
      this.heartsEl.appendChild(heart);
      this.heartEls.push(heart);
    }
  }

  setHearts(n) {
    for (let i = 0; i < this.heartEls.length; i++) {
      this.heartEls[i].classList.toggle('lost', i >= n);
    }
    this.heartsEl.classList.toggle('critical', n === 1);
  }

  buildGemPips(goal) {
    if (this.pipEls.length === goal) return;
    this.gemPips.innerHTML = '';
    this.pipEls = [];
    for (let i = 0; i < goal; i++) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      this.gemPips.appendChild(pip);
      this.pipEls.push(pip);
    }
  }

  setStats({ gems, goal, score, integrity, shards }) {
    this.gemCount.textContent = `${gems}/${goal}`;
    this.buildGemPips(goal);
    for (let i = 0; i < this.pipEls.length; i++) this.pipEls[i].classList.toggle('filled', i < gems);
    if (typeof shards === 'number') this.shardCount.textContent = String(shards);
    this.scoreValue.textContent = String(score);
    const pct = Math.max(0, Math.min(100, integrity));
    this.integrityValue.textContent = `${Math.round(pct)}%`;
    this.integrityFill.style.width = `${pct}%`;
    this.integrityStat.classList.toggle('low', pct <= 34);
  }

  // The one-line goal, repeated at the top of a run so the twist is impossible to miss.
  showRunObjective(duration = 9000) {
    if (this.objectiveTimer) clearTimeout(this.objectiveTimer);
    this.runObjective.classList.remove('hidden', 'fade');
    this.objectiveTimer = setTimeout(() => {
      this.runObjective.classList.add('fade');
      this.objectiveTimer = setTimeout(() => {
        this.runObjective.classList.add('hidden');
        this.objectiveTimer = null;
      }, 950);
    }, duration);
  }

  hideRunObjective() {
    if (this.objectiveTimer) clearTimeout(this.objectiveTimer);
    this.objectiveTimer = null;
    this.runObjective.classList.add('hidden');
  }

  /** A world-anchored label that rises and fades, like the +1 GEM on a pickup. */
  floatText(text, x, y, { kind = '', hold = false } = {}) {
    const el = document.createElement('div');
    el.className = `float-text ${kind} ${hold ? 'hold' : ''}`.trim();
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.floating.appendChild(el);
    if (!hold) setTimeout(() => el.remove(), 1600);
    return el;
  }

  setShards(n) {
    this.shardCount.textContent = String(n);
  }

  setCrumble(fraction, warning, seconds) {
    const clamped = Math.max(0, Math.min(1, fraction));
    this.crumbleFill.style.width = `${clamped * 100}%`;
    this.crumbleMeter.classList.toggle('warning', warning);
    if (warning) {
      this.crumbleLabel.textContent = `RIM FALLING IN ${Math.max(0, seconds).toFixed(1)}s`;
    } else {
      this.crumbleLabel.textContent = `NEXT RUMBLE · ${Math.ceil(seconds)}s`;
    }
  }

  setVoidWarning(show) {
    this.voidWarning.classList.toggle('hidden', !show);
  }

  setGliding(show) {
    this.glideIndicator.classList.toggle('hidden', !show);
  }

  /** state: null, { phase: 'warning'|'active', left, total } */
  setStorm(state) {
    if (!state) {
      this.stormBanner.classList.add('hidden');
      return;
    }
    this.stormBanner.classList.remove('hidden');
    this.stormBanner.classList.toggle('active', state.phase === 'active');
    if (state.phase === 'warning') {
      this.stormLabel.textContent = `STORM BREWING · ${Math.max(0, state.left).toFixed(1)}s`;
      this.stormFill.style.width = `${Math.max(0, Math.min(1, 1 - state.left / state.total)) * 100}%`;
    } else {
      this.stormLabel.textContent = `STORM GUST · ${Math.max(0, state.left).toFixed(1)}s`;
      this.stormFill.style.width = `${Math.max(0, Math.min(1, state.left / state.total)) * 100}%`;
    }
  }

  setForgePrompt(show, shards = 0) {
    this.forgePrompt.classList.toggle('hidden', !show);
    if (show) this.forgePromptShards.textContent = `${shards} shard${shards === 1 ? '' : 's'}`;
  }

  // ------------------------------------------------------------ achievements

  setAchievements(list) {
    if (!this.achBuilt) {
      this.achList.innerHTML = '';
      for (const ach of list) {
        const li = document.createElement('li');
        li.dataset.id = ach.id;
        const icon = document.createElement('span');
        icon.className = 'ach-icon';
        icon.textContent = ach.icon;
        const text = document.createElement('span');
        text.className = 'ach-text';
        const name = document.createElement('b');
        name.textContent = ach.name;
        const desc = document.createElement('i');
        desc.textContent = ach.desc;
        text.append(name, desc);
        li.append(icon, text);
        this.achList.appendChild(li);
      }
      this.achBuilt = true;
    }
    let unlocked = 0;
    for (const ach of list) {
      const li = this.achList.querySelector(`li[data-id="${ach.id}"]`);
      if (!li) continue;
      li.classList.toggle('unlocked', !!ach.unlocked);
      if (ach.unlocked) unlocked++;
    }
    this.achCount.textContent = `${unlocked} / ${list.length}`;
  }

  // ------------------------------------------------------------ forge

  showForge(upgrades, shards) {
    this.forgeShards.textContent = String(shards);
    this.renderUpgrades(upgrades, shards);
    this.forge.classList.remove('hidden');
  }

  renderUpgrades(upgrades, shards) {
    this.forgeUpgrades.innerHTML = '';
    for (const up of upgrades) {
      const card = document.createElement('div');
      card.className = 'upgrade-card';
      card.classList.toggle('owned', up.owned);
      card.classList.toggle('affordable', !up.owned && shards >= up.cost);
      const icon = document.createElement('div');
      icon.className = 'upgrade-icon';
      icon.textContent = up.icon;
      const body = document.createElement('div');
      body.className = 'upgrade-body';
      const name = document.createElement('b');
      name.textContent = up.name;
      const desc = document.createElement('span');
      desc.textContent = up.desc;
      body.append(name, desc);
      const buy = document.createElement('button');
      buy.type = 'button';
      buy.className = 'upgrade-buy';
      if (up.owned) {
        buy.textContent = 'OWNED';
        buy.disabled = true;
      } else {
        buy.textContent = `${up.cost} ◆`;
        buy.disabled = shards < up.cost;
        buy.addEventListener('click', () => this.callbacks.onBuyUpgrade?.(up.id));
      }
      card.append(icon, body, buy);
      this.forgeUpgrades.appendChild(card);
    }
  }

  updateForge(upgrades, shards) {
    this.forgeShards.textContent = String(shards);
    this.renderUpgrades(upgrades, shards);
  }

  hideForge() {
    this.forge.classList.add('hidden');
  }

  get forgeOpen() {
    return !this.forge.classList.contains('hidden');
  }

  // ------------------------------------------------------------ settings & help

  syncSettings(settings) {
    this.syncingSettings = true;
    $('set-sensitivity').value = String(settings.sensitivity);
    $('set-volume').value = String(settings.volume);
    $('set-quality').value = settings.quality;
    this.readSettingsLabels();
    this.syncingSettings = false;
  }

  readSettingsLabels() {
    $('set-sensitivity-value').textContent = `${Number($('set-sensitivity').value).toFixed(2)}×`;
    $('set-volume-value').textContent = `${Math.round(Number($('set-volume').value) * 100)}%`;
  }

  showSettings() {
    this.settingsOpen = true;
    this.settings.classList.remove('hidden');
    this.callbacks.onOpenMenu?.('settings');
  }

  hideSettings() {
    this.settingsOpen = false;
    this.settings.classList.add('hidden');
    this.callbacks.onCloseMenu?.('settings');
  }

  showHelp() {
    this.helpOpen = true;
    this.help.classList.remove('hidden');
    this.callbacks.onOpenMenu?.('help');
  }

  hideHelp() {
    this.helpOpen = false;
    this.help.classList.add('hidden');
    this.callbacks.onCloseMenu?.('help');
  }

  get settingsVisible() {
    return !this.settings.classList.contains('hidden');
  }

  get helpVisible() {
    return !this.help.classList.contains('hidden');
  }

  // ------------------------------------------------------------ toasts

  clearToasts() {
    this.toastsEl.innerHTML = '';
  }

  toast(text, kind = '', duration = 2000) {
    const el = document.createElement('div');
    el.className = `toast ${kind}`.trim();
    el.textContent = text;
    this.toastsEl.appendChild(el);
    while (this.toastsEl.children.length > 4) this.toastsEl.firstChild.remove();
    setTimeout(() => {
      el.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      setTimeout(() => el.remove(), 320);
    }, duration);
  }

  // ------------------------------------------------------------ screens

  showHud(show) {
    this.hud.classList.toggle('hidden', !show);
  }

  hideAllScreens() {
    this.title.classList.add('hidden');
    this.pause.classList.add('hidden');
    this.winScreen.classList.add('hidden');
    this.loseScreen.classList.add('hidden');
  }

  showTitle() {
    this.hideAllScreens();
    this.title.classList.remove('hidden');
    this.showHud(false);
  }

  showPause(stats) {
    this.pause.classList.remove('hidden');
    if (stats) {
      $('pause-gems').textContent = String(stats.gems);
      $('pause-placed').textContent = String(stats.placed);
      $('pause-shards').textContent = String(stats.shards);
      $('pause-time').textContent = stats.time;
    }
  }

  hidePause() {
    this.pause.classList.add('hidden');
  }

  setBest({ score, time }) {
    $('best-score').textContent = score ? String(score) : '—';
    $('best-time').textContent = time || '—';
  }

  showWin({ gems, score, time, placed, shards, newBest }) {
    this.hideAllScreens();
    this.showHud(false);
    $('win-gems').textContent = String(gems);
    $('win-score').textContent = String(score);
    $('win-time').textContent = time;
    $('win-placed').textContent = String(placed);
    $('win-shards').textContent = String(shards);
    $('win-best').classList.toggle('hidden', !newBest);
    this.winScreen.classList.remove('hidden');
  }

  showLose({ score, gems, time, title, line, kicker, shards, newBest }) {
    this.hideAllScreens();
    this.showHud(false);
    $('lose-score').textContent = String(score);
    $('lose-gems').textContent = String(gems);
    $('lose-time').textContent = time;
    $('lose-shards').textContent = String(shards);
    $('lose-title').textContent = title;
    $('lose-line').textContent = line;
    $('lose-kicker').textContent = kicker;
    $('lose-best').classList.toggle('hidden', !newBest);
    this.loseScreen.classList.remove('hidden');
  }

  ready() {
    if (this.loading) {
      this.loading.style.transition = 'opacity 0.4s ease';
      this.loading.style.opacity = '0';
      setTimeout(() => this.loading.remove(), 450);
    }
  }
}
