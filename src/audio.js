// Procedural horror audio. Everything is synthesised with the Web Audio API so the
// demo needs no sound files. Drop real files into ./sounds/ with the same names and
// they are used instead (see SOUND_SLOTS in main.js).

export const SOUND_SLOTS = [
  'amb_rain', 'amb_wind', 'amb_drone', 'step_1', 'step_2', 'step_3',
  'creak', 'whisper', 'stinger', 'thunder', 'door_slam', 'elevator',
  'heartbeat', 'breath', 'key', 'tv_static', 'chime',
];

export class HorrorAudio {
  constructor() {
    this.ready = false;
    this.files = {};
    this.tension = 0;
    this._hb = 0;
    this._amb = 0;
    this._rnd = 0;
    this.muted = false;
  }

  async init() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.ctx.resume().catch(() => { /* autoplay policy — retried on the next gesture */ });

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.knee.value = 20;
    this.comp.ratio.value = 8;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.25;
    this.master.connect(this.comp).connect(this.ctx.destination);

    // reverb from a synthesised impulse response
    this.rev = this.ctx.createConvolver();
    this.rev.buffer = this._impulse(3.2, 2.6);
    this.revSend = this.ctx.createGain();
    this.revSend.gain.value = 0.5;
    this.revSend.connect(this.rev).connect(this.master);

    this.noiseBuf = this._noise(3);
    this.ready = true;
    this.fade(0.9, 2.0);
  }

  fade(v, t = 1) {
    if (!this.ready) return;
    const g = this.master.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(this.muted ? 0 : v, this.ctx.currentTime, t / 3);
  }

  /* ------------------------------------------------------------ primitives */

  _impulse(dur, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  _noise(sec) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _noiseSrc(loop = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = loop;
    return s;
  }

  _env(node, vol, attack, decay, when = 0) {
    const t = this.ctx.currentTime + when;
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return t + attack + decay;
  }

  /* ------------------------------------------------------------- ambience */

  startAmbience(kind = 'rain') {
    if (!this.ready || this._amb) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(this.master);

    // rain / wind bed: filtered noise
    const n = this._noiseSrc(true);
    const bp = ctx.createBiquadFilter();
    bp.type = kind === 'wind' ? 'lowpass' : 'bandpass';
    bp.frequency.value = kind === 'wind' ? 420 : 2600;
    bp.Q.value = kind === 'wind' ? 0.6 : 0.35;
    n.connect(bp).connect(g);
    n.start();

    // slow movement of the filter so it breathes
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = kind === 'wind' ? 0.07 : 0.11;
    lfoG.gain.value = kind === 'wind' ? 160 : 500;
    lfo.connect(lfoG).connect(bp.frequency);
    lfo.start();

    // sub drone
    const d1 = ctx.createOscillator();
    d1.type = 'sawtooth';
    d1.frequency.value = 41.2;
    const d2 = ctx.createOscillator();
    d2.type = 'sine';
    d2.frequency.value = 27.5;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 190;
    const dg = ctx.createGain();
    dg.gain.value = 0.32;
    d1.connect(lp); d2.connect(lp);
    lp.connect(dg).connect(g);
    d1.start(); d2.start();

    this._amb = { g, n, d1, d2, lfo, bp };
    g.gain.setTargetAtTime(kind === 'wind' ? 0.10 : 0.075, ctx.currentTime, 2.5);
  }

  ambienceLevel(v) {
    if (!this._amb) return;
    this._amb.g.gain.setTargetAtTime(v, this.ctx.currentTime, 1.2);
  }

  stopAmbience() {
    if (!this._amb) return;
    const a = this._amb;
    this._amb = null;
    a.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.6);
    setTimeout(() => { try { a.n.stop(); a.d1.stop(); a.d2.stop(); a.lfo.stop(); } catch (e) {} }, 1800);
  }

  /* ---------------------------------------------------------------- voices */

  play(name, vol = 1, rate = 1, reverb = 0.4) {
    const buf = this.files[name];
    if (!buf) return false;
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    s.connect(g);
    g.connect(this.master);
    if (reverb > 0) {
      const rs = this.ctx.createGain();
      rs.gain.value = reverb;
      g.connect(rs).connect(this.revSend);
    }
    s.start();
    return true;
  }

  footstep(surface = 'carpet') {
    if (!this.ready) return;
    const i = 1 + Math.floor(Math.random() * 3);
    if (this.play('step_' + i, 0.5, 0.9 + Math.random() * 0.25)) return;
    const ctx = this.ctx;
    const n = this._noiseSrc();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = surface === 'marble' ? 1500 + Math.random() * 700 : 480 + Math.random() * 300;
    bp.Q.value = surface === 'marble' ? 1.6 : 0.9;
    const g = ctx.createGain();
    this._env(g, 0.22, 0.004, surface === 'marble' ? 0.09 : 0.16);
    n.connect(bp).connect(g).connect(this.master);
    n.start();
    n.stop(ctx.currentTime + 0.4);
  }

  heartbeat(vol = 0.5) {
    if (!this.ready) return;
    if (this.play('heartbeat', vol)) return;
    const ctx = this.ctx;
    const thump = (when, v) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      const g = ctx.createGain();
      o.frequency.setValueAtTime(72, ctx.currentTime + when);
      o.frequency.exponentialRampToValueAtTime(34, ctx.currentTime + when + 0.16);
      this._env(g, v, 0.012, 0.20, when);
      o.connect(g).connect(this.master);
      o.start(ctx.currentTime + when);
      o.stop(ctx.currentTime + when + 0.4);
    };
    thump(0, vol);
    thump(0.19, vol * 0.62);
  }

  creak(vol = 0.5) {
    if (!this.ready) return;
    if (this.play('creak', vol, 0.85 + Math.random() * 0.3)) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const f0 = 90 + Math.random() * 160;
    o.frequency.setValueAtTime(f0, ctx.currentTime);
    o.frequency.linearRampToValueAtTime(f0 * (1.3 + Math.random() * 0.5), ctx.currentTime + 0.7);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700;
    bp.Q.value = 5;
    const g = ctx.createGain();
    this._env(g, vol * 0.5, 0.15, 0.9);
    o.connect(bp).connect(g);
    g.connect(this.master);
    const rs = ctx.createGain(); rs.gain.value = 0.5;
    g.connect(rs).connect(this.revSend);
    o.start();
    o.stop(ctx.currentTime + 1.3);
  }

  whisper(vol = 0.4) {
    if (!this.ready) return;
    if (this.play('whisper', vol)) return;
    const ctx = this.ctx;
    const n = this._noiseSrc();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 6;
    bp.frequency.setValueAtTime(900, ctx.currentTime);
    const g = ctx.createGain();
    const t0 = this._env(g, vol * 0.5, 0.25, 1.2);
    // wobble the formant to fake syllables
    for (let i = 0; i < 6; i++) {
      bp.frequency.setValueAtTime(500 + Math.random() * 1800, ctx.currentTime + i * 0.22);
    }
    n.connect(bp).connect(g);
    g.connect(this.master);
    const rs = ctx.createGain(); rs.gain.value = 0.8;
    g.connect(rs).connect(this.revSend);
    n.start();
    n.stop(t0 + 0.1);
  }

  stinger(vol = 1.0) {
    if (!this.ready) return;
    if (this.play('stinger', vol)) return;
    const ctx = this.ctx;
    // dissonant string cluster + noise swell
    [174, 185, 233, 246].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 2, ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(f * 0.5, ctx.currentTime + 1.6);
      const g = ctx.createGain();
      this._env(g, vol * 0.10, 0.02, 1.8, i * 0.01);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;
      o.connect(lp).connect(g);
      g.connect(this.master);
      const rs = ctx.createGain(); rs.gain.value = 0.9;
      g.connect(rs).connect(this.revSend);
      o.start(); o.stop(ctx.currentTime + 2.0);
    });
    const n = this._noiseSrc();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 1800;
    const g = ctx.createGain();
    this._env(g, vol * 0.30, 0.01, 0.7);
    n.connect(hp).connect(g).connect(this.master);
    n.start(); n.stop(ctx.currentTime + 1.0);
  }

  thunder(vol = 0.9) {
    if (!this.ready) return;
    if (this.play('thunder', vol)) return;
    const ctx = this.ctx;
    const n = this._noiseSrc();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, ctx.currentTime);
    lp.frequency.exponentialRampToValueAtTime(90, ctx.currentTime + 2.4);
    const g = ctx.createGain();
    this._env(g, vol * 0.55, 0.05, 2.6);
    n.connect(lp).connect(g);
    g.connect(this.master);
    const rs = ctx.createGain(); rs.gain.value = 0.7;
    g.connect(rs).connect(this.revSend);
    n.start(); n.stop(ctx.currentTime + 3.0);
  }

  doorSlam(vol = 0.9) {
    if (!this.ready) return;
    if (this.play('door_slam', vol)) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(38, ctx.currentTime + 0.3);
    const g = ctx.createGain();
    this._env(g, vol * 0.7, 0.003, 0.5);
    o.connect(g).connect(this.master);
    o.start(); o.stop(ctx.currentTime + 0.7);
    const n = this._noiseSrc();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 1.2;
    const g2 = ctx.createGain();
    this._env(g2, vol * 0.35, 0.002, 0.25);
    n.connect(bp).connect(g2);
    g2.connect(this.master);
    const rs = ctx.createGain(); rs.gain.value = 0.6;
    g2.connect(rs).connect(this.revSend);
    n.start(); n.stop(ctx.currentTime + 0.4);
  }

  chime(vol = 0.6) {
    if (!this.ready) return;
    if (this.play('chime', vol)) return;
    const ctx = this.ctx;
    [1046, 1568].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      this._env(g, vol * 0.12, 0.005, 1.4, i * 0.18);
      o.connect(g);
      g.connect(this.master);
      const rs = ctx.createGain(); rs.gain.value = 1.0;
      g.connect(rs).connect(this.revSend);
      o.start(); o.stop(ctx.currentTime + 2.0);
    });
  }

  breath(vol = 0.5) {
    if (!this.ready) return;
    if (this.play('breath', vol)) return;
    const ctx = this.ctx;
    const n = this._noiseSrc();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    const t0 = this._env(g, vol * 0.25, 0.35, 0.55);
    n.connect(bp).connect(g).connect(this.master);
    n.start(); n.stop(t0 + 0.1);
  }

  key(vol = 0.7) {
    if (!this.ready) return;
    if (this.play('key', vol)) return;
    const ctx = this.ctx;
    [2400, 3300, 4100].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      this._env(g, vol * 0.08, 0.002, 0.5, i * 0.04);
      o.connect(g);
      g.connect(this.master);
      const rs = ctx.createGain(); rs.gain.value = 0.8;
      g.connect(rs).connect(this.revSend);
      o.start(); o.stop(ctx.currentTime + 1.0);
    });
  }

  tvStatic(on = true, vol = 0.25) {
    if (!this.ready) return;
    if (!on) {
      if (this._tv) { this._tv.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2); this._tv = null; }
      return;
    }
    if (this._tv) return;
    const ctx = this.ctx;
    const n = this._noiseSrc(true);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 1200;
    const g = ctx.createGain();
    g.gain.value = 0;
    n.connect(hp).connect(g).connect(this.master);
    n.start();
    g.gain.setTargetAtTime(vol, ctx.currentTime, 0.4);
    this._tv = { g, n };
  }

  /** Called every frame: heartbeat rate + random ambient events. */
  tick(dt, tension = 0) {
    if (!this.ready) return;
    this.tension = tension;
    // heartbeat: faster as tension rises
    const period = 1.35 - tension * 0.85;
    this._hb += dt;
    if (this._hb > period) {
      this._hb = 0;
      if (tension > 0.12) this.heartbeat(0.25 + tension * 0.55);
    }
    // random creaks / whispers
    this._rnd += dt;
    if (this._rnd > 4 + Math.random() * 6) {
      this._rnd = 0;
      const p = Math.random();
      if (p < 0.45) this.creak(0.18 + tension * 0.3);
      else if (p < 0.75) this.whisper(0.14 + tension * 0.3);
      else this.breath(0.2 + tension * 0.3);
    }
  }
}
