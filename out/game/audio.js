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
    this.volume = 0.75;
    this.pad = null;
    this.hum = null;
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
    this.master.gain.value = this.muted ? 0 : 0.55 * this.volume;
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
    if (this.master) this.master.gain.value = muted ? 0 : 0.55 * this.volume;
  }

  /** Master volume, 0..1, applied on top of the muted switch. */
  setVolume(volume) {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55 * this.volume;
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
    this.noiseBurst({ dur: 3, gain: 0.66, filter: 'lowpass', freq: 230, freqEnd: 62, q: 1.6 });
    this.tone({ freq: 54, slide: 33, dur: 2.9, type: 'sine', gain: 0.46, attack: 0.2 });
    this.tone({ freq: 82, slide: 48, dur: 2.6, type: 'triangle', gain: 0.2, attack: 0.3 });
    // A deep sub-bass swell that the whole island seems to sit on.
    this.tone({ freq: 36, slide: 27, dur: 3.1, type: 'sine', gain: 0.24, attack: 0.4 });
    for (let i = 0; i < 7; i++) {
      this.noiseBurst({ dur: 0.12, gain: 0.2, filter: 'bandpass', freq: 650 + Math.random() * 1000, q: 2, delay: 0.2 + i * 0.34 });
    }
  }

  whoosh() {
    if (!this.ensure()) return;
    this.noiseBurst({ dur: 1.5, gain: 0.34, filter: 'bandpass', freq: 1300, freqEnd: 140, q: 2.2 });
    this.noiseBurst({ dur: 1.1, gain: 0.16, filter: 'lowpass', freq: 320, freqEnd: 90, delay: 0.08 });
  }

  heart() {
    if (!this.ensure()) return;
    this.tone({ freq: 132, slide: 58, dur: 0.34, type: 'triangle', gain: 0.26 });
    this.tone({ freq: 66, slide: 40, dur: 0.42, type: 'sine', gain: 0.2 });
    this.noiseBurst({ dur: 0.2, gain: 0.16, filter: 'lowpass', freq: 420, freqEnd: 120 });
  }

  storm() {
    if (!this.ensure()) return;
    this.noiseBurst({ dur: 0.9, gain: 0.16, filter: 'highpass', freq: 500, freqEnd: 1400, q: 0.7 });
    this.noiseBurst({ dur: 3.2, gain: 0.3, filter: 'bandpass', freq: 420, freqEnd: 1500, q: 1.1, delay: 0.3 });
    this.tone({ freq: 108, slide: 74, dur: 2.8, type: 'sine', gain: 0.09, attack: 0.4 });
  }

  forge() {
    if (!this.ensure()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.tone({ freq: n, dur: 0.5, type: 'triangle', gain: 0.14, delay: i * 0.09 }));
    this.noiseBurst({ dur: 0.5, gain: 0.1, filter: 'highpass', freq: 2600, q: 0.9 });
  }

  achievement() {
    if (!this.ensure()) return;
    const notes = [783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((n, i) => {
      this.tone({ freq: n, dur: 0.38, type: 'sine', gain: 0.12, delay: i * 0.08 });
      this.tone({ freq: n * 2, dur: 0.24, type: 'triangle', gain: 0.03, delay: i * 0.08 });
    });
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

  /** A slow, detuned ambient pad that sits beneath the music and the world. */
  startPad() {
    if (!this.ctx || this.pad) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(this.master);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.6;
    filter.connect(gain);
    const oscillators = [
      [65.41, 'sine', 0.5],
      [98.0, 'triangle', 0.3],
      [130.81, 'sine', 0.24],
      [196.0, 'triangle', 0.12],
    ].map(([freq, type, level], i) => {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = (i - 1.5) * 5;
      const g = this.ctx.createGain();
      g.gain.value = level * 0.05;
      osc.connect(g);
      g.connect(filter);
      osc.start();
      return osc;
    });
    // A very slow swell so the pad breathes instead of sitting still.
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.055;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
    gain.gain.setTargetAtTime(0.55, this.ctx.currentTime, 2.2);
    this.pad = { gain, filter, oscillators, lfo };
  }

  stopPad() {
    if (!this.pad || !this.ctx) return;
    const { gain, oscillators, lfo } = this.pad;
    gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.35);
    const stopAt = this.ctx.currentTime + 1.6;
    for (const osc of oscillators) osc.stop(stopAt);
    lfo.stop(stopAt);
    this.pad = null;
  }

  /** Continuous wisp drone; setHum(0..1) fades it in as a wisp approaches. */
  startHum() {
    if (!this.ctx || this.hum) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(this.master);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 460;
    filter.Q.value = 3;
    filter.connect(gain);
    const oscA = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 78;
    const oscB = this.ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.value = 117;
    const wobble = this.ctx.createOscillator();
    wobble.frequency.value = 5.2;
    const wobbleGain = this.ctx.createGain();
    wobbleGain.gain.value = 8;
    wobble.connect(wobbleGain);
    wobbleGain.connect(oscA.frequency);
    oscA.connect(filter);
    oscB.connect(filter);
    oscA.start();
    oscB.start();
    wobble.start();
    this.hum = { gain, filter, oscA, oscB, wobble };
  }

  setHum(level) {
    if (!this.hum || !this.ctx) return;
    const clamp = Math.max(0, Math.min(1, level));
    this.hum.gain.gain.setTargetAtTime(clamp * clamp * 0.13, this.ctx.currentTime, 0.18);
    this.hum.filter.frequency.setTargetAtTime(380 + clamp * 700, this.ctx.currentTime, 0.2);
  }

  stopHum() {
    if (!this.hum || !this.ctx) return;
    const { gain, oscA, oscB, wobble } = this.hum;
    gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2);
    const stopAt = this.ctx.currentTime + 1;
    oscA.stop(stopAt);
    oscB.stop(stopAt);
    wobble.stop(stopAt);
    this.hum = null;
  }

  startMusic() {
    if (!this.ensure() || this.musicTimer) return;
    this.beat = 0;
    this.nextNote = this.ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 200);
    this.startPad();
    this.startHum();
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
    this.stopPad();
    this.stopHum();
  }
}
