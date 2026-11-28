// The DOM side of the game: title, pause and result screens, the stat readouts, crumble meter,
// selectable hotbar with live counts, and short toast messages for events.
import { BLOCKS, HOTBAR } from './blocks.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor({ atlas, onStart, onResume, onAgain, onRestart }) {
    this.atlas = atlas;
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
    this.scoreValue = $('score-value');
    this.integrityValue = $('integrity-value');
    this.integrityStat = $('stat-integrity');
    this.voidWarning = $('void-warning');
    this.slots = [];
    this.built = false;

    $('start-button').addEventListener('click', onStart);
    $('resume-button').addEventListener('click', onResume);
    $('again-button').addEventListener('click', onAgain);
    $('restart-button').addEventListener('click', onRestart);
  }

  buildHotbar(counts, selected) {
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
        ctx.drawImage(this.atlas.icons[block.tiles.top], 0, 0, 16, 16);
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

  setStats({ gems, goal, score, integrity }) {
    this.gemCount.textContent = `${gems} / ${goal}`;
    this.scoreValue.textContent = String(score);
    this.integrityValue.textContent = `${Math.max(0, Math.round(integrity))}%`;
    this.integrityStat.classList.toggle('low', integrity <= 34);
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

  showPause() {
    this.pause.classList.remove('hidden');
  }

  hidePause() {
    this.pause.classList.add('hidden');
  }

  showWin({ gems, score, time, placed }) {
    this.hideAllScreens();
    this.showHud(false);
    $('win-gems').textContent = String(gems);
    $('win-score').textContent = String(score);
    $('win-time').textContent = time;
    $('win-placed').textContent = String(placed);
    this.winScreen.classList.remove('hidden');
  }

  showLose({ score, gems, time, title, line, kicker }) {
    this.hideAllScreens();
    this.showHud(false);
    $('lose-score').textContent = String(score);
    $('lose-gems').textContent = String(gems);
    $('lose-time').textContent = time;
    $('lose-title').textContent = title;
    $('lose-line').textContent = line;
    $('lose-kicker').textContent = kicker;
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
