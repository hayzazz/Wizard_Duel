// All sound is synthesised on the spot, so there are no audio files to download.

export class Audio {
  constructor() {
    this.volume = 0.6;
    this.ac = null;
    this.loops = new Map();
  }

  // browsers only allow sound after a tap or key press
  unlock() {
    if (!this.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ac = new AC();
      this.out = this.ac.createGain();
      const comp = this.ac.createDynamicsCompressor();
      this.out.connect(comp); comp.connect(this.ac.destination);
      this.noise = this.ac.createBuffer(1, this.ac.sampleRate * 2, this.ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.setVolume(this.volume);
    }
    if (this.ac.state === 'suspended') this.ac.resume();
  }

  setVolume(v) {
    this.volume = v;
    if (this.out) this.out.gain.value = v;
  }

  env(dur, gain, attack = 0.005, delay = 0) {
    const g = this.ac.createGain(), t = this.ac.currentTime + delay;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.out);
    return g;
  }

  tone(type, f0, f1, dur, gain, delay = 0, attack = 0.005) {
    const o = this.ac.createOscillator(), t = this.ac.currentTime + delay;
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    o.connect(this.env(dur, gain, attack, delay));
    o.start(t); o.stop(t + dur + 0.05);
  }

  hiss(type, f0, f1, dur, gain, delay = 0, q = 0.9, attack = 0.005) {
    const s = this.ac.createBufferSource(), f = this.ac.createBiquadFilter(), t = this.ac.currentTime + delay;
    s.buffer = this.noise; s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    s.connect(f); f.connect(this.env(dur, gain, attack, delay));
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  play(name) {
    if (!this.ac || this.volume <= 0) return;
    const T = (...a) => this.tone(...a), N = (...a) => this.hiss(...a);
    switch (name) {
      case 'orbF': N('bandpass', 500, 1500, 0.22, 0.35); T('triangle', 220, 330, 0.2, 0.12); break;
      case 'orbI': T('sine', 1180, 1760, 0.22, 0.14); T('sine', 1760, 2350, 0.25, 0.07, 0.04); break;
      case 'orbL': T('square', 300, 1400, 0.09, 0.08); T('square', 900, 1800, 0.08, 0.05, 0.05); break;
      case 'bolt': N('bandpass', 900, 300, 0.16, 0.12); break;
      case 'fireball': N('lowpass', 300, 2400, 0.55, 0.7, 0, 1, 0.08); T('sawtooth', 160, 60, 0.5, 0.18); break;
      case 'meteor': T('sine', 1300, 180, 1.0, 0.16, 0.1, 0.4); N('lowpass', 200, 1200, 1.0, 0.25, 0.1, 1, 0.8); break;
      case 'explode': N('lowpass', 2600, 80, 0.75, 1.0); T('sine', 140, 34, 0.6, 0.6); break;
      case 'icicles': for (let i = 0; i < 3; i++) { T('triangle', 2100 - i * 250, 900, 0.18, 0.13, i * 0.035); } N('highpass', 3000, 6000, 0.2, 0.15); break;
      case 'shatter': N('highpass', 5000, 2000, 0.3, 0.35); T('triangle', 2600, 1400, 0.15, 0.1); T('triangle', 3300, 1900, 0.2, 0.07, 0.03); break;
      case 'armor': for (let i = 0; i < 5; i++) T('sine', 520 * (1 + i * 0.26), 520 * (1 + i * 0.26), 0.5 - i * 0.05, 0.1, i * 0.06); N('highpass', 4000, 7000, 0.5, 0.1); break;
      case 'zip': N('highpass', 1200, 7000, 0.18, 0.6); T('sawtooth', 2000, 90, 0.22, 0.25); break;
      case 'thunder': N('highpass', 6000, 900, 0.14, 0.9); N('lowpass', 1400, 50, 1.3, 1.0, 0.04); T('sine', 90, 30, 0.9, 0.5, 0.03); break;
      case 'blizzard': N('bandpass', 400, 1100, 1.4, 0.45, 0, 3, 0.4); break;
      case 'deafen': T('sawtooth', 90, 340, 0.55, 0.3, 0, 0.03); T('square', 180, 700, 0.45, 0.1); N('bandpass', 300, 2600, 0.6, 0.7, 0, 1, 0.03); break;
      case 'hit': T('square', 220, 80, 0.12, 0.14); N('lowpass', 1500, 200, 0.12, 0.3); break;
      case 'spark': N('bandpass', 2000, 500, 0.08, 0.2); break;
      case 'heal': T('sine', 660, 990, 0.2, 0.1); T('sine', 990, 1320, 0.22, 0.07, 0.08); break;
      case 'heart': [523, 659, 784, 1047].forEach((f, i) => T('triangle', f, f, 0.22, 0.14, i * 0.06)); break;
      case 'spawn': T('sine', 800, 1200, 0.3, 0.07); break;
      case 'stun': T('sawtooth', 120, 110, 0.4, 0.12); N('highpass', 3000, 3000, 0.3, 0.12); break;
      case 'deny': T('square', 180, 140, 0.1, 0.07); break;
      case 'count': T('sine', 520, 520, 0.14, 0.2); break;
      case 'go': T('triangle', 780, 780, 0.45, 0.25); T('triangle', 1170, 1170, 0.45, 0.14); break;
      case 'click': T('sine', 700, 900, 0.07, 0.12); break;
      case 'win': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => T('triangle', f, f, 0.3, 0.18, i * 0.13)); break;
      case 'lose': [392, 330, 262, 196].forEach((f, i) => T('sawtooth', f, f * 0.97, 0.4, 0.09, i * 0.2)); break;
    }
  }

  // sustained sounds for the channelled spells
  loop(key, kind) {
    if (!this.ac || this.volume <= 0 || this.loops.has(key)) return;
    const g = this.ac.createGain(), nodes = [];
    g.gain.setValueAtTime(0.0001, this.ac.currentTime);
    g.gain.exponentialRampToValueAtTime(kind === 'beam' ? 0.16 : 0.3, this.ac.currentTime + 0.1);
    g.connect(this.out);
    if (kind === 'beam') {
      for (const f of [110, 165.5, 221]) {
        const o = this.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        o.connect(g); o.start(); nodes.push(o);
      }
    } else {
      const s = this.ac.createBufferSource(), f = this.ac.createBiquadFilter();
      s.buffer = this.noise; s.loop = true; f.type = 'highpass'; f.frequency.value = 1600;
      s.connect(f); f.connect(g); s.start(); nodes.push(s);
    }
    this.loops.set(key, { g, nodes });
  }

  stop(key) {
    const l = this.loops.get(key);
    if (!l) return;
    this.loops.delete(key);
    const t = this.ac.currentTime;
    l.g.gain.cancelScheduledValues(t);
    l.g.gain.setTargetAtTime(0.0001, t, 0.05);
    for (const n of l.nodes) n.stop(t + 0.3);
  }

  stopAll() { for (const k of [...this.loops.keys()]) this.stop(k); }

  event(e, me) {
    switch (e.e) {
      case 'orb': if (e.p === me) this.play('orb' + e.k); break;
      case 'shoot': if (e.k === 'bolt') this.play('bolt'); break;
      case 'release':
        if (['fireball', 'meteor', 'icicles', 'armor', 'blizzard', 'deafen'].includes(e.s)) this.play(e.s);
        break;
      case 'explode': case 'meteorHit': this.play('explode'); break;
      case 'shatter': case 'armorEnd': this.play('shatter'); break;
      case 'zip': this.play('zip'); break;
      case 'thunder': this.play('thunder'); break;
      case 'dmg': if (!e.dot) this.play(e.a >= 8 ? 'hit' : 'spark'); break;
      case 'heal': if (!e.dot && e.p === me) this.play('heal'); break;
      case 'pickup': this.play('heart'); break;
      case 'spawn': this.play('spawn'); break;
      case 'stun': this.play('stun'); break;
      case 'deny': if (e.p === me) this.play('deny'); break;
      case 'go': this.play('go'); break;
      case 'over': this.play(e.winner === me ? 'win' : 'lose'); break;
    }
  }
}
