export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.lastSlideSfxTime = 0;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) this.unlock();
    return this.enabled;
  }

  _now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  _randPitch(spread = 0.09) {
    // 参照 audio-design Skill：重复音效加入微随机音高与音量偏移，避免听觉疲劳与机械感
    return 1 + (Math.random() * 2 - 1) * spread;
  }

  // 摸肚子变“A”：Q弹橡皮筋上扬音
  playArchA() {
    if (!this.enabled || !this.ctx) return;
    const t = this._now();
    if (t - this.lastSlideSfxTime < 0.22) return;
    this.lastSlideSfxTime = t;

    const p = this._randPitch(0.08);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(190 * p, t);
    osc.frequency.exponentialRampToValueAtTime(590 * p, t + 0.13);
    osc.frequency.exponentialRampToValueAtTime(430 * p, t + 0.26);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.29);
  }

  // 摸背液化摊饼：水滴史莱姆融化音
  playPancake() {
    if (!this.enabled || !this.ctx) return;
    const t = this._now();
    if (t - this.lastSlideSfxTime < 0.22) return;
    this.lastSlideSfxTime = t;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(380, t);
    osc.frequency.exponentialRampToValueAtTime(92, t + 0.22);

    filter.type = "lowpass";
    filter.Q.value = 7;
    filter.frequency.setValueAtTime(950, t);
    filter.frequency.exponentialRampToValueAtTime(180, t + 0.22);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);

    osc.connect(filter).connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  // 扑空+贱萌挑衅喵音（滑稽走调长号/猫叫合成）
  playTaunt() {
    if (!this.enabled || !this.ctx) return;
    const t = this._now();
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    const p = this._randPitch(0.1);
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(520 * p, t);
    osc.frequency.linearRampToValueAtTime(680 * p, t + 0.09);
    osc.frequency.exponentialRampToValueAtTime(310 * p, t + 0.34);

    lfo.frequency.value = 18;
    lfoGain.gain.value = 24;
    lfo.connect(lfoGain).connect(osc.frequency);

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 900;
    filter.Q.value = 2.8;

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

    osc.connect(filter).connect(gain).connect(this.ctx.destination);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.37);
    lfo.stop(t + 0.37);
  }

  // OIIA OIIA 旋转音
  playSpinOiia() {
    if (!this.enabled || !this.ctx) return;
    const notes = [440, 554, 659, 554, 440, 659];
    const base = this._now();
    notes.forEach((freq, idx) => {
      const t = base + idx * 0.07;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.07);
    });
  }

  // 道具触发音
  playProp(type) {
    if (!this.enabled || !this.ctx) return;
    const t = this._now();
    if (type === "kibble") {
      [0, 0.07, 0.14].forEach((offset, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(620 + i * 130, t + offset);
        gain.gain.setValueAtTime(0.15, t + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.06);
        osc.connect(gain).connect(this.ctx.destination);
        osc.start(t + offset);
        osc.stop(t + offset + 0.065);
      });
    } else if (type === "wipe") {
      [0, 0.12].forEach((offset, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(750, t + offset);
        osc.frequency.linearRampToValueAtTime(1180 - i * 180, t + offset + 0.1);
        gain.gain.setValueAtTime(0.12, t + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.11);
        osc.connect(gain).connect(this.ctx.destination);
        osc.start(t + offset);
        osc.stop(t + offset + 0.12);
      });
    } else if (type === "spray") {
      const bufferSize = this.ctx.sampleRate * 0.22;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 1800;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      noise.connect(filter).connect(gain).connect(this.ctx.destination);
      noise.start(t);
    } else if (type === "tape") {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.exponentialRampToValueAtTime(880, t + 0.18);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.23);
    }
  }

  // 底层代码冲突 CPU 死机音
  playErrorGlitch() {
    if (!this.enabled || !this.ctx) return;
    const base = this._now();
    const freqs = [220, 233, 155, 311, 110];
    freqs.forEach((f, i) => {
      const t = base + i * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.055);
    });
  }

  // 哈气反击抓屏音效
  playCounterScratch() {
    if (!this.enabled || !this.ctx) return;
    const t = this._now();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(920, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.28);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.31);
  }

  // 狂暴吸猫呼噜声 + Q弹揉面声
  playPurrTick(intensity = 1) {
    if (!this.enabled || !this.ctx) return;
    const t = this._now();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    const baseFreq = 260 + Math.random() * 260 * intensity;
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.35, t + 0.07);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.085);
  }

  playVictory() {
    if (!this.enabled || !this.ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const base = this._now();
    notes.forEach((f, i) => {
      const t = base + i * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }
}
