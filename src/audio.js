// Procedural WebAudio sound effects & ambience
export class Audio {
  constructor(game) { this.game = game; this.ctx = null; this.vol = 0.6; }
  init() {
    if (this.ctx) return;
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.vol; this.master.connect(c.destination);
    const len = c.sampleRate * 2; const buf = c.createBuffer(1, len, c.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // brown noise for wind
    const bb = c.createBuffer(1, len, c.sampleRate); const bd = bb.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = last * 3.5; }
    this.brown = bb;
    const loop = (b, freq, type) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start(); return { g, f }; };
    this.rainLoop = loop(this.noise, 2500, 'lowpass');
    this.windLoop = loop(this.brown, 500, 'lowpass');
    this.nightLoop = this.crickets();
  }
  crickets() {
    const c = this.ctx; const g = c.createGain(); g.gain.value = 0; g.connect(this.master);
    const o = c.createOscillator(); o.frequency.value = 4400; const am = c.createGain(); am.gain.value = 0; o.connect(am); am.connect(g);
    const lfo = c.createOscillator(); lfo.frequency.value = 18; const lg = c.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
    const lfo2 = c.createOscillator(); lfo2.frequency.value = 0.7; const lg2 = c.createGain(); lg2.gain.value = 0.5; lfo2.connect(lg2); lg2.connect(am.gain);
    o.start(); lfo.start(); lfo2.start();
    return { g };
  }
  setAmbience(rain, wind, day) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rainLoop.g.gain.setTargetAtTime(rain * 0.35, t, 0.5);
    this.windLoop.g.gain.setTargetAtTime(0.08 + wind * 0.12, t, 0.5);
    this.windLoop.f.frequency.setTargetAtTime(300 + wind * 300, t, 0.5);
    this.nightLoop.g.gain.setTargetAtTime((1 - day) * (1 - rain) * 0.012, t, 1);
  }
  engine(on) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    if (on && !this.eng) {
      const o1 = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = 40; o2.frequency.value = 20; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0;
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.master); o1.start(); o2.start();
      g.gain.setTargetAtTime(0.09, t, 0.2); this.eng = { o1, o2, f, g };
      this.noiseHit(300, 0.4, 0.3, 'lowpass');
    } else if (!on && this.eng) { const e = this.eng; e.g.gain.setTargetAtTime(0, t, 0.15); setTimeout(() => { e.o1.stop(); e.o2.stop(); }, 600); this.eng = null; }
  }
  engineSet(rpm, thr) {
    if (!this.eng) return; const t = this.ctx.currentTime, f = 38 + rpm * 110 + thr * 12;
    this.eng.o1.frequency.setTargetAtTime(f, t, 0.08); this.eng.o2.frequency.setTargetAtTime(f / 2, t, 0.08);
    this.eng.f.frequency.setTargetAtTime(300 + rpm * 900 + thr * 300, t, 0.1); this.eng.g.gain.setTargetAtTime(0.07 + thr * 0.05 + rpm * 0.03, t, 0.1);
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  noiseHit(freq, dur, vol, type = 'bandpass', q = 1, out) {
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); this.env(g, t, 0.005, dur, vol);
    s.connect(f); f.connect(g); g.connect(out || this.master); s.start(t, Math.random()); s.stop(t + dur + 0.1);
  }
  tone(freq, dur, vol, type = 'sine', slide = 0, out) {
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    const g = c.createGain(); this.env(g, t, 0.01, dur, vol);
    o.connect(g); g.connect(out || this.master); o.start(t); o.stop(t + dur + 0.1);
  }
  play(name, o = {}) {
    if (!this.ctx) return;
    let vol = o.vol ?? 1;
    let out = this.master;
    if (o.pos) {
      const p = this.game.player.pos; const d = Math.hypot(o.pos.x - p.x, o.pos.z - p.z);
      vol *= Math.max(0, 1 - d / 45); if (vol < 0.02) return;
      const pan = this.ctx.createStereoPanner(); const cy = this.game.cam.yaw;
      const ang = Math.atan2(o.pos.x - p.x, o.pos.z - p.z) - cy; pan.pan.value = Math.max(-1, Math.min(1, -Math.sin(ang)));
      pan.connect(this.master); out = pan;
    }
    const pitch = o.pitch ?? 1;
    switch (name) {
      case 'step': this.noiseHit(500 + Math.random() * 300, 0.08, 0.15 * vol, 'lowpass', 1, out); break;
      case 'jump': this.noiseHit(400, 0.1, 0.12 * vol, 'lowpass', 1, out); break;
      case 'land': this.noiseHit(250, 0.15, 0.3 * vol, 'lowpass', 1, out); break;
      case 'swing': this.noiseHit(1400, 0.15, 0.12 * vol, 'bandpass', 2, out); break;
      case 'chop': this.noiseHit(900, 0.12, 0.45 * vol, 'bandpass', 3, out); this.tone(180, 0.08, 0.2 * vol, 'triangle', 0.6, out); break;
      case 'stone': this.noiseHit(2500, 0.1, 0.4 * vol, 'highpass', 1, out); this.tone(900, 0.05, 0.15 * vol, 'square', 0.5, out); break;
      case 'metalhit': this.tone(1200, 0.25, 0.2 * vol, 'triangle', 0.98, out); this.tone(1750, 0.2, 0.1 * vol, 'sine', 1, out); break;
      case 'hit': this.noiseHit(600, 0.12, 0.5 * vol, 'lowpass', 1, out); this.tone(120, 0.1, 0.3 * vol, 'sine', 0.5, out); break;
      case 'hurt': this.tone(220, 0.2, 0.25 * vol, 'sawtooth', 0.6, out); this.noiseHit(400, 0.15, 0.3 * vol, 'lowpass', 1, out); break;
      case 'pickup': this.tone(660, 0.08, 0.15 * vol, 'sine', 1.5, out); break;
      case 'click': this.tone(1000, 0.03, 0.1 * vol, 'square', 1, out); break;
      case 'craft': this.noiseHit(1500, 0.1, 0.2 * vol, 'bandpass', 2, out); setTimeout(() => this.tone(880, 0.12, 0.12 * vol, 'sine', 1.2), 120); break;
      case 'build': this.noiseHit(700, 0.1, 0.4 * vol, 'bandpass', 2, out); this.tone(160, 0.1, 0.2 * vol, 'triangle', 0.7, out); break;
      case 'door': this.noiseHit(300, 0.35, 0.25 * vol, 'bandpass', 4, out); this.tone(140, 0.3, 0.06 * vol, 'sawtooth', 1.3, out); break;
      case 'eat': for (let i = 0; i < 3; i++) setTimeout(() => this.noiseHit(1200, 0.06, 0.2 * vol, 'bandpass', 2), i * 140); break;
      case 'drink': for (let i = 0; i < 4; i++) setTimeout(() => this.tone(300 + Math.random() * 100, 0.08, 0.12 * vol, 'sine', 1.8), i * 120); break;
      case 'groan': { const f = (90 + Math.random() * 40) * pitch; this.tone(f, 0.9, 0.18 * vol, 'sawtooth', 0.7, out); this.tone(f * 1.5, 0.7, 0.06 * vol, 'sawtooth', 0.8, out); break; }
      case 'growl': this.tone(80, 0.7, 0.2 * vol, 'sawtooth', 0.8, out); this.noiseHit(200, 0.6, 0.2 * vol, 'lowpass', 1, out); break;
      case 'howl': this.tone(420, 1.8, 0.12 * vol, 'sine', 1.4, out); break;
      case 'gun': this.noiseHit(1800, 0.35, 0.9 * vol, 'lowpass', 0.5, out); this.tone(90, 0.25, 0.6 * vol, 'sine', 0.3, out); break;
      case 'bow': this.tone(300, 0.15, 0.2 * vol, 'triangle', 0.5, out); this.noiseHit(2000, 0.12, 0.15 * vol, 'highpass', 1, out); break;
      case 'thunder': { const c = this.ctx, t = c.currentTime; const s = c.createBufferSource(); s.buffer = this.brown; const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.2, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 4); break; }
      case 'treefall': this.noiseHit(200, 1.0, 0.6 * vol, 'lowpass', 1, out); break;
      case 'whiz': this.noiseHit(3500, 0.12, 0.2 * vol, 'bandpass', 6, out); break;
      case 'horn': this.tone(392, 0.45, 0.25, 'square', 1, out); this.tone(494, 0.45, 0.18, 'square', 1, out); break;
      case 'levelup': [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.25, 0.15, 'triangle'), i * 110)); break;
      case 'quest': [392, 523, 659].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 0.15, 'sine'), i * 150)); break;
      case 'break': this.noiseHit(500, 0.3, 0.5 * vol, 'bandpass', 1, out); this.tone(300, 0.2, 0.15, 'square', 0.4, out); break;
    }
  }
}
