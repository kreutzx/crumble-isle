// All sound is synthesized at runtime with WebAudio: no audio files, no network. Short noise and
// oscillator recipes cover mining, placing, the rumble, the fall whoosh, gems, win and lose, and a
// quiet pentatonic music loop runs underneath.
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.noise = null;
    this.musicTimer = null;
    this.beat = 0;
    this.nextNote = 0;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.09;
    this.musicGain.connect(this.master);

    const length = Math.floor(this.ctx.sampleRate * 2);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.55;
  }

  tone({ freq, dur = 0.2, type = 'sine', gain = 0.2, slide = null, delay = 0, dest = null, attack = 0.005 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest ?? this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noiseBurst({ dur = 0.2, gain = 0.2, filter = 'lowpass', freq = 800, freqEnd = null, q = 0.8, delay = 0, type = 'bandpass' }) {
    if (!this.ctx || !this.noise) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1;
    const filterNode = this.ctx.createBiquadFilter();
    filterNode.type = filter;
    filterNode.frequency.setValueAtTime(freq, t);
    if (freqEnd !== null) filterNode.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
    filterNode.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filterNode);
    filterNode.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
    return { filter: filterNode, gain: g };
  }

  mine() {
    if (!this.ensure()) return;
    this.noiseBurst({ dur: 0.13, gain: 0.34, filter: 'lowpass', freq: 1200, freqEnd: 260, q: 1.1 });
    this.tone({ freq: 150, slide: 82, dur: 0.12, type: 'triangle', gain: 0.2 });
  }

  place() {
    if (!this.ensure()) return;
    this.tone({ freq: 330, slide: 240, dur: 0.075, type: 'square', gain: 0.075 });
    this.noiseBurst({ dur: 0.06, gain: 0.16, filter: 'highpass', freq: 900, q: 0.7 });
  }

  crackTick() {
    if (!this.ensure()) return;
    this.noiseBurst({ dur: 0.08, gain: 0.18, filter: 'bandpass', freq: 1800, q: 2.4 });
    this.tone({ freq: 90, slide: 60, dur: 0.1, type: 'square', gain: 0.08 });
  }

  rumble() {
    if (!this.ensure()) return;
    this.noiseBurst({ dur: 2.6, gain: 0.5, filter: 'lowpass', freq: 190, freqEnd: 70, q: 1.5 });
    this.tone({ freq: 58, slide: 38, dur: 2.4, type: 'sine', gain: 0.34, attack: 0.25 });
    this.tone({ freq: 82, slide: 52, dur: 2.2, type: 'triangle', gain: 0.12, attack: 0.35 });
    for (let i = 0; i < 5; i++) {
      this.noiseBurst({ dur: 0.1, gain: 0.14, filter: 'bandpass', freq: 700 + Math.random() * 900, q: 2, delay: 0.2 + i * 0.42 });
    }
  }

  whoosh() {
    if (!this.ensure()) return;
    this.noiseBurst({ dur: 1.5, gain: 0.34, filter: 'bandpass', freq: 1300, freqEnd: 140, q: 2.2 });
    this.noiseBurst({ dur: 1.1, gain: 0.16, filter: 'lowpass', freq: 320, freqEnd: 90, delay: 0.08 });
  }

  gem() {
    if (!this.ensure()) return;
    const notes = [659.25, 987.77, 1318.51, 1975.53];
    notes.forEach((n, i) => {
      this.tone({ freq: n, dur: 0.34, type: 'sine', gain: 0.17, delay: i * 0.075 });
      this.tone({ freq: n * 1.005, dur: 0.26, type: 'triangle', gain: 0.05, delay: i * 0.075 });
    });
    this.tone({ freq: 2637, dur: 0.9, type: 'sine', gain: 0.05, delay: 0.3, attack: 0.02 });
  }

  win() {
    if (!this.ensure()) return;
    const melody = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.51];
    melody.forEach((n, i) => {
      this.tone({ freq: n, dur: 0.42, type: 'triangle', gain: 0.16, delay: i * 0.14 });
      this.tone({ freq: n / 2, dur: 0.5, type: 'sine', gain: 0.1, delay: i * 0.14 });
    });
    this.tone({ freq: 1567.98, dur: 1.6, type: 'sine', gain: 0.12, delay: 1.0, attack: 0.04 });
    this.tone({ freq: 2093, dur: 1.4, type: 'sine', gain: 0.06, delay: 1.05 });
  }

  lose() {
    if (!this.ensure()) return;
    const notes = [392, 329.63, 261.63, 196, 146.83];
    notes.forEach((n, i) => {
      this.tone({ freq: n, slide: n * 0.94, dur: 0.55, type: 'sawtooth', gain: 0.09, delay: i * 0.19 });
      this.tone({ freq: n / 2, dur: 0.7, type: 'triangle', gain: 0.08, delay: i * 0.19 });
    });
    this.noiseBurst({ dur: 2.2, gain: 0.1, filter: 'lowpass', freq: 300, freqEnd: 60, delay: 0.2 });
  }

  startMusic() {
    if (!this.ensure() || this.musicTimer) return;
    this.beat = 0;
    this.nextNote = this.ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 200);
  }

  scheduleMusic() {
    if (!this.ctx) return;
    const eighth = 0.32;
    const melody = [0, 4, 7, 9, 7, 4, 2, 4, 0, 7, 12, 9, 7, 4, 2, 0];
    const roots = [130.81, 146.83, 174.61, 196.0];
    while (this.nextNote < this.ctx.currentTime + 0.6) {
      const step = this.beat % 16;
      const bar = Math.floor(this.beat / 16) % 4;
      const root = roots[bar];
      const semis = melody[step];
      const freq = root * Math.pow(2, semis / 12) * 2;
      if (step % 2 === 0 || semis > 2) {
        this.tone({
          freq,
          dur: eighth * 0.9,
          type: step % 4 === 0 ? 'triangle' : 'sine',
          gain: step % 4 === 0 ? 0.11 : 0.07,
          delay: this.nextNote - this.ctx.currentTime,
          dest: this.musicGain,
          attack: 0.02,
        });
      }
      if (step % 8 === 0) {
        this.tone({
          freq: root / 2,
          dur: eighth * 3.4,
          type: 'sine',
          gain: 0.18,
          delay: this.nextNote - this.ctx.currentTime,
          dest: this.musicGain,
          attack: 0.05,
        });
      }
      if (step === 4 || step === 12) {
        this.noiseBurst({ dur: 0.06, gain: 0.035, filter: 'highpass', freq: 6000, delay: this.nextNote - this.ctx.currentTime });
      }
      this.nextNote += eighth;
      this.beat++;
    }
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }
}
