/**
 * Procedural Web Audio API physical foley & UI synthesizer for ClothLab 3D.
 * Zero external audio files required; safely unlocks on first user gesture.
 *
 * Layers:
 * - Fabric-timbre adaptive continuous cloth rustle (body slide + kinetic drape flutter)
 * - Continuous breathing studio breeze synced to wind strength & gust mode
 * - Multi-layer untie foley (silk cord slip + delicate clasp chime + drape whoosh)
 * - Cord pull tension micro-ticks while dragging golden rings
 * - Tactile fabric swatch brush, garment drape switch, reset snap, elastic tap & UI clicks
 */

const FABRIC_ACOUSTIC_PROFILES = {
  black_lace:      { freq: 2250, q: 1.55, sheen: 0.72, gain: 0.95 },
  crimson_lace:    { freq: 2300, q: 1.55, sheen: 0.75, gain: 0.96 },
  rose_lace:       { freq: 2420, q: 1.55, sheen: 0.80, gain: 0.92 },
  sheer_mesh:      { freq: 2650, q: 1.75, sheen: 0.92, gain: 0.88 },
  obsidian_satin:  { freq: 2100, q: 1.40, sheen: 0.98, gain: 1.04 },
  ivory_satin:     { freq: 2500, q: 1.35, sheen: 0.95, gain: 1.00 },
  champagne_silk:  { freq: 2850, q: 1.40, sheen: 1.00, gain: 0.94 },
  mist_organza:    { freq: 3150, q: 1.65, sheen: 1.05, gain: 0.96 },
  burgundy_velvet: { freq: 1080, q: 1.05, sheen: 0.28, gain: 1.12 },
  indigo_denim:    { freq: 880,  q: 1.18, sheen: 0.22, gain: 1.18 },
};

const STORAGE_VOL_KEY = 'clothlab_audio_vol';
const STORAGE_ON_KEY = 'clothlab_audio_on';

export class ClothAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.78;
    this.unlocked = false;
    this.fabricId = 'black_lace';

    try {
      const savedOn = localStorage.getItem(STORAGE_ON_KEY);
      if (savedOn === '0') this.enabled = false;
      const savedVol = parseFloat(localStorage.getItem(STORAGE_VOL_KEY));
      if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) {
        this.volume = savedVol;
      }
    } catch {}

    this.masterGain = null;
    this.compressor = null;
    this.pinkBuffer = null;
    this.crispBuffer = null;

    this.rustleFilter = null;
    this.rustleGain = null;
    this.sheenFilter = null;
    this.sheenGain = null;

    this.windFilter = null;
    this.windGain = null;
    this.windLfo = null;

    this._lastHoverTime = 0;
    this._lastFloorSoftTime = 0;
    this._lastPullStep = 0;
    this._lastSnipTime = 0;
    this._lastRipTime = 0;
    this._lastSquishStretchTime = 0;
    this._smoothMotion = 0;
    this._smoothWind = 0;
  }

  _getProfile(fabricId = this.fabricId) {
    return FABRIC_ACOUSTIC_PROFILES[fabricId] || FABRIC_ACOUSTIC_PROFILES.black_lace;
  }

  _buildPinkBuffer(ctx, seconds = 2.6) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    // Paul Kellet pink noise approximation (organic cloth & breeze texture)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    // Crossfade loop seam (last 800 samples) to prevent any click on loop boundary
    const fade = Math.min(800, Math.floor(len * 0.05));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      d[len - fade + i] = d[len - fade + i] * (1 - t) + d[i] * t;
    }
    return buf;
  }

  _buildCrispBuffer(ctx, seconds = 2.0) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      d[i] = (w - last * 0.68) * 0.42;
      last = w;
    }
    const fade = Math.min(600, Math.floor(len * 0.05));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      d[len - fade + i] = d[len - fade + i] * (1 - t) + d[i] * t;
    }
    return buf;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.pinkBuffer = this._buildPinkBuffer(this.ctx, 2.6);
      this.crispBuffer = this._buildCrispBuffer(this.ctx, 2.0);

      // Master bus with gentle compressor to keep rapid interactions silky & clip-free
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0.0;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      const prof = this._getProfile();

      // Continuous cloth body rustle bed
      const bodySrc = this.ctx.createBufferSource();
      bodySrc.buffer = this.pinkBuffer;
      bodySrc.loop = true;

      this.rustleFilter = this.ctx.createBiquadFilter();
      this.rustleFilter.type = 'bandpass';
      this.rustleFilter.frequency.value = prof.freq;
      this.rustleFilter.Q.value = prof.q;

      this.rustleGain = this.ctx.createGain();
      this.rustleGain.gain.value = 0.0;

      bodySrc.connect(this.rustleFilter);
      this.rustleFilter.connect(this.rustleGain);
      this.rustleGain.connect(this.masterGain);
      bodySrc.start();

      // High-band silk shimmer layer for quick drapes & falls
      const sheenSrc = this.ctx.createBufferSource();
      sheenSrc.buffer = this.crispBuffer;
      sheenSrc.loop = true;

      this.sheenFilter = this.ctx.createBiquadFilter();
      this.sheenFilter.type = 'highpass';
      this.sheenFilter.frequency.value = 3400;

      this.sheenGain = this.ctx.createGain();
      this.sheenGain.gain.value = 0.0;

      sheenSrc.connect(this.sheenFilter);
      this.sheenFilter.connect(this.sheenGain);
      this.sheenGain.connect(this.masterGain);
      sheenSrc.start();

      // Continuous breathing studio wind bed (synced to wind slider & gust mode)
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.pinkBuffer;
      windSrc.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 300;
      this.windFilter.Q.value = 1.65;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.0;

      // Gentle slow LFO subtly breathes the wind pitch
      this.windLfo = this.ctx.createOscillator();
      const lfoDepth = this.ctx.createGain();
      this.windLfo.type = 'sine';
      this.windLfo.frequency.value = 0.27;
      lfoDepth.gain.value = 55;
      this.windLfo.connect(lfoDepth);
      lfoDepth.connect(this.windFilter.frequency);
      this.windLfo.start();

      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();

      this.unlocked = true;
    } catch {
      // Ignore Web Audio initialization blocks
    }
  }

  _ready() {
    return this.enabled && this.volume > 0.001 && this.ctx && this.masterGain;
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    try { localStorage.setItem(STORAGE_ON_KEY, this.enabled ? '1' : '0'); } catch {}
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? this.volume : 0.0, this.ctx.currentTime, 0.035);
    }
  }

  setVolume(vol) {
    this.volume = Math.min(1.0, Math.max(0.0, Number(vol) || 0));
    try { localStorage.setItem(STORAGE_VOL_KEY, String(this.volume)); } catch {}
    if (this.masterGain && this.ctx && this.enabled) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setFabric(fabricId) {
    this.fabricId = fabricId || 'black_lace';
    if (!this.ctx || !this.rustleFilter) return;
    const prof = this._getProfile(this.fabricId);
    const t = this.ctx.currentTime;
    this.rustleFilter.frequency.setTargetAtTime(prof.freq, t, 0.08);
    this.rustleFilter.Q.setTargetAtTime(prof.q, t, 0.08);
  }

  _playNoiseBurst({ duration = 0.14, startFreq = 2200, endFreq = 1100, q = 1.4, gain = 0.12, type = 'bandpass', crisp = false, delay = 0 }) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = crisp ? this.crispBuffer : this.pinkBuffer;
    const maxOffset = Math.max(0.01, src.buffer.duration - duration - 0.05);
    const offset = Math.random() * maxOffset;

    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(Math.max(40, startFreq), t);
    if (endFreq && endFreq !== startFreq) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + duration);
    }
    flt.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.018, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(flt);
    flt.connect(g);
    g.connect(this.masterGain);
    src.start(t, offset, duration + 0.02);
  }

  playHover() {
    if (!this._ready()) return;
    const now = performance.now();
    if (now - this._lastHoverTime < 65) return;
    this._lastHoverTime = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1340, t);
    osc.frequency.exponentialRampToValueAtTime(1620, t + 0.032);
    g.gain.setValueAtTime(0.024, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.048);
  }

  playClick(pitch = 1.0) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    // Soft matte studio glass click
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620 * pitch, t);
    osc.frequency.exponentialRampToValueAtTime(340 * pitch, t + 0.024);
    g.gain.setValueAtTime(0.048, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.032);
  }

  playCamera() {
    if (!this._ready()) return;
    this._playNoiseBurst({
      duration: 0.095,
      startFreq: 520,
      endFreq: 1180,
      q: 1.1,
      gain: 0.055,
      crisp: false,
    });
    this.playClick(1.12);
  }

  playGrab() {
    if (!this._ready()) return;
    this._lastPullStep = 0;
    const prof = this._getProfile();
    this._playNoiseBurst({
      duration: 0.075,
      startFreq: prof.freq * 0.9,
      endFreq: prof.freq * 1.18,
      q: 1.4,
      gain: 0.11 * prof.gain,
      crisp: prof.sheen > 0.6,
    });
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.048);
    g.gain.setValueAtTime(0.045, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  playPullProgress(ratio) {
    if (!this._ready()) return;
    const step = Math.floor(Math.min(0.99, Math.max(0, ratio)) * 4);
    if (step <= this._lastPullStep || step < 1) return;
    this._lastPullStep = step;
    const prof = this._getProfile();
    this._playNoiseBurst({
      duration: 0.042,
      startFreq: prof.freq * (0.85 + step * 0.14),
      endFreq: prof.freq * (1.05 + step * 0.16),
      q: 2.2,
      gain: 0.065,
      crisp: true,
    });
  }

  playUntie() {
    if (!this._ready()) return;
    this._lastPullStep = 0;
    const t = this.ctx.currentTime;
    const prof = this._getProfile();
    const jitter = 0.95 + Math.random() * 0.10;

    // 1. Satin ribbon slip-through noise sweep
    this._playNoiseBurst({
      duration: 0.15,
      startFreq: prof.freq * 1.25 * jitter,
      endFreq: Math.max(620, prof.freq * 0.45),
      q: 1.6,
      gain: 0.19 * prof.gain,
      crisp: true,
    });

    // 2. Delicate metallic ring clasp chime (two airy overtones)
    for (const [freq, amp, dur] of [[1260 * jitter, 0.068, 0.075], [2510 * jitter, 0.032, 0.052]]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.88, t + dur);
      g.gain.setValueAtTime(amp, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + dur + 0.01);
    }

    // 3. Soft cascading fabric release whoosh slightly after the knot pops
    this._playNoiseBurst({
      duration: 0.28,
      startFreq: Math.max(760, prof.freq * 0.58),
      endFreq: 290,
      q: 0.95,
      gain: 0.14 * prof.gain,
      crisp: false,
      delay: 0.035,
    });
  }

  playReset() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const prof = this._getProfile();

    // Upward silky refit swoosh
    this._playNoiseBurst({
      duration: 0.22,
      startFreq: Math.max(600, prof.freq * 0.48),
      endFreq: prof.freq * 1.28,
      q: 1.25,
      gain: 0.15 * prof.gain,
      crisp: prof.sheen > 0.5,
    });

    // Subtle two-note clean studio confirmation chime
    for (const [delay, freq] of [[0.0, 520], [0.055, 780]]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + delay);
      g.gain.setValueAtTime(0.048, t + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.09);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + delay);
      osc.stop(t + delay + 0.10);
    }
  }

  playSwitchGarment() {
    if (!this._ready()) return;
    const prof = this._getProfile();
    // Double overlapping fabric-drape settle rustle
    this._playNoiseBurst({
      duration: 0.15,
      startFreq: prof.freq * 0.82,
      endFreq: prof.freq * 1.22,
      q: 1.25,
      gain: 0.13 * prof.gain,
      crisp: false,
    });
    this._playNoiseBurst({
      duration: 0.18,
      startFreq: prof.freq * 1.15,
      endFreq: prof.freq * 0.62,
      q: 1.15,
      gain: 0.11 * prof.gain,
      crisp: prof.sheen > 0.55,
      delay: 0.075,
    });
  }

  playSwitchFabric(fabricId) {
    this.setFabric(fabricId);
    if (!this._ready()) return;
    const prof = this._getProfile(fabricId);
    // Short tactile swatch brush matching the selected textile's timbre
    this._playNoiseBurst({
      duration: 0.13,
      startFreq: prof.freq * 0.92,
      endFreq: prof.freq * 1.18,
      q: prof.q,
      gain: 0.15 * prof.gain,
      crisp: prof.sheen > 0.65,
    });
  }

  playPinAdd() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(720, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.055);
    g.gain.setValueAtTime(0.065, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.075);
    this._playNoiseBurst({ duration: 0.05, startFreq: 2400, endFreq: 3100, q: 2.0, gain: 0.07, crisp: true });
  }

  playPinRemove() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, t);
    osc.frequency.exponentialRampToValueAtTime(480, t + 0.06);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  playPat(strength = 1.0) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const amp = Math.min(1.0, Math.max(0.25, strength));
    const jitter = 0.94 + Math.random() * 0.12;

    // Warm soft low-mid elastic bounce thump
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(158 * jitter, t);
    osc.frequency.exponentialRampToValueAtTime(58 * jitter, t + 0.115);
    g.gain.setValueAtTime(0.22 * amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.135);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.145);

    // Subtle tactile material tap transient + fabric ripple
    this._playNoiseBurst({
      duration: 0.065,
      startFreq: 960 * jitter,
      endFreq: 520,
      q: 1.15,
      gain: 0.17 * amp,
      crisp: false,
    });
    const prof = this._getProfile();
    this._playNoiseBurst({
      duration: 0.10,
      startFreq: prof.freq * 0.9,
      endFreq: prof.freq * 0.65,
      q: 1.4,
      gain: 0.065 * amp * prof.gain,
      crisp: prof.sheen > 0.6,
      delay: 0.015,
    });
  }

  playSquishDown(strength = 1.0, softness = 1.0) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const amp = Math.min(1.0, Math.max(0.3, strength));
    const soft = Math.min(1.5, Math.max(0.35, softness));
    const jitter = 0.94 + Math.random() * 0.12;
    const pitchMul = (1.35 - soft * 0.32) * jitter; // Softer zones = deeper plush thump; firm zones = tighter higher tap

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(192 * pitchMul, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(58, 92 * pitchMul), t + 0.10 + soft * 0.035);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.16 * amp, t + 0.016);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12 + soft * 0.04);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.17 + soft * 0.04);

    // Subtle soft cushion pressure air-puff
    this._playNoiseBurst({
      duration: 0.08 + soft * 0.03,
      startFreq: 480 * pitchMul,
      endFreq: 220,
      q: 0.95,
      gain: 0.095 * amp,
      crisp: false,
    });
  }

  playSquishStretch(intensity = 0.5) {
    if (!this._ready()) return;
    const now = performance.now();
    if (now - this._lastSquishStretchTime < 130) return;
    this._lastSquishStretchTime = now;

    const k = Math.min(1.0, Math.max(0.15, intensity));
    this._playNoiseBurst({
      duration: 0.085,
      startFreq: 360 + k * 290,
      endFreq: 520 + k * 370,
      q: 1.35,
      gain: 0.056 * k,
      crisp: false,
    });
  }

  playSquishRelease(strength = 1.0, softness = 1.0, bounciness = 1.0) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const amp = Math.min(1.0, Math.max(0.3, strength));
    const soft = Math.min(1.5, Math.max(0.35, softness));
    const bounce = Math.min(1.6, Math.max(0.4, bounciness));
    const jitter = 0.95 + Math.random() * 0.10;
    const baseHz = (128 - soft * 24) * jitter;
    const dur = 0.19 + soft * 0.09 * bounce;

    // Multi-peak organic elastic spring wobble matched to regional softness & elasticity preset
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseHz * 0.88, t);
    osc.frequency.exponentialRampToValueAtTime(baseHz * (1.72 + bounce * 0.22), t + 0.052);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 1.06, t + 0.13);
    osc.frequency.exponentialRampToValueAtTime(baseHz * (1.36 + bounce * 0.10), t + 0.20);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 1.12, t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.165 * amp, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.02);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.03);

    // Subtle fabric rebound ripple layered on top
    const prof = this._getProfile();
    this._playNoiseBurst({
      duration: 0.12 + soft * 0.04,
      startFreq: prof.freq * 0.72,
      endFreq: prof.freq * 1.18,
      q: 1.25,
      gain: 0.08 * amp * prof.gain,
      crisp: prof.sheen > 0.6,
      delay: 0.012,
    });
  }

  playSnip(intensity = 0.8, isGliding = false) {
    if (!this._ready()) return;
    const now = performance.now();
    const cooldown = isGliding ? 64 : 80;
    if (now - this._lastSnipTime < cooldown) return;
    this._lastSnipTime = now;

    const t = this.ctx.currentTime;
    const amp = Math.min(1.0, Math.max(0.35, intensity));
    const jitter = 0.92 + Math.random() * 0.16;
    const prof = this._getProfile();

    if (isGliding) {
      // Smooth continuous tailor's shear glide through taut fabric ("shhhhk-zzz")
      this._playNoiseBurst({
        duration: 0.085,
        startFreq: Math.max(1500, prof.freq * 0.96 * jitter),
        endFreq: Math.max(2600, prof.freq * 1.48 * jitter),
        q: 1.85,
        gain: 0.17 * amp * prof.gain,
        crisp: true,
      });
      this._playNoiseBurst({
        duration: 0.055,
        startFreq: 4200 * jitter,
        endFreq: 5900 * jitter,
        q: 3.6,
        gain: 0.075 * amp,
        crisp: true,
      });
    } else {
      // Crisp initial double-blade metallic shears closure ("shick-clack")
      this._playNoiseBurst({
        duration: 0.044,
        startFreq: 3500 * jitter,
        endFreq: 6400 * jitter,
        q: 3.5,
        gain: 0.13 * amp,
        crisp: true,
      });
      this._playNoiseBurst({
        duration: 0.072,
        startFreq: Math.max(1250, prof.freq * 0.88 * jitter),
        endFreq: Math.max(2200, prof.freq * 1.58 * jitter),
        q: 1.45,
        gain: 0.19 * amp * prof.gain,
        crisp: true,
        delay: 0.008,
      });
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(3050 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(1680 * jitter, t + 0.022);
      g.gain.setValueAtTime(0.04 * amp, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.026);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.03);
    }
  }

  playFabricRip(intensity = 0.85) {
    if (!this._ready()) return;
    const now = performance.now();
    if (now - this._lastRipTime < 85) return;
    this._lastRipTime = now;

    const amp = Math.min(1.0, Math.max(0.35, intensity));
    const jitter = 0.90 + Math.random() * 0.20;
    const prof = this._getProfile();
    // Sharp organic woven yarn-snapping tear along weave grain
    this._playNoiseBurst({
      duration: 0.105,
      startFreq: Math.max(1050, prof.freq * 0.78 * jitter),
      endFreq: Math.max(2600, prof.freq * 1.72 * jitter),
      q: 1.25,
      gain: 0.22 * amp * prof.gain,
      crisp: true,
    });
  }

  playUndo() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    for (const [delay, freq] of [[0, 680], [0.045, 540]]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + delay);
      g.gain.setValueAtTime(0.045, t + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.065);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + delay);
      osc.stop(t + delay + 0.07);
    }
  }

  playMistSpray() {
    if (!this._ready()) return;
    // Fine atomizer water mist burst (crisp high-band airy hiss + soft dewy tail)
    this._playNoiseBurst({
      duration: 0.28,
      startFreq: 5400,
      endFreq: 2900,
      q: 1.1,
      gain: 0.16,
      crisp: true,
    });
    this._playNoiseBurst({
      duration: 0.22,
      startFreq: 2100,
      endFreq: 1200,
      q: 0.9,
      gain: 0.09,
      crisp: false,
      delay: 0.04,
    });
  }

  playShutter() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    // Authentic crisp mechanical DSLR mirror + curtain double-click
    for (const [delay, f0, f1, gAmp] of [[0.0, 2200, 740, 0.11], [0.048, 1750, 520, 0.085]]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f0, t + delay);
      osc.frequency.exponentialRampToValueAtTime(f1, t + delay + 0.022);
      g.gain.setValueAtTime(gAmp, t + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.028);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + delay);
      osc.stop(t + delay + 0.032);
      this._playNoiseBurst({ duration: 0.028, startFreq: 3400, endFreq: 1400, q: 1.4, gain: 0.13, crisp: true, delay });
    }
  }

  updatePhysics({ hitCount = 0, avgSlideSpeed = 0, clothSpeed = 0, windMag = 0 }) {
    if (!this.ctx || !this.rustleGain || !this.sheenGain || !this.windGain) return;
    const t = this.ctx.currentTime;
    if (!this.enabled || this.volume <= 0.001) {
      this.rustleGain.gain.setTargetAtTime(0, t, 0.04);
      this.sheenGain.gain.setTargetAtTime(0, t, 0.04);
      this.windGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }

    const prof = this._getProfile();
    // Combine collider sliding + free-air cloth motion so falling/fluttering fabric sings naturally
    const slideEnergy = avgSlideSpeed > 0.00025 ? Math.min(1.0, hitCount * 0.0055 + avgSlideSpeed * 11.5) : 0;
    const airEnergy = clothSpeed > 0.00045 ? Math.min(1.0, (clothSpeed - 0.00045) * 42.0) : 0;
    const rawMotion = Math.min(1.0, Math.max(slideEnergy, airEnergy * 0.92));

    // Smooth slightly to eliminate frame-to-frame grain
    this._smoothMotion += (rawMotion - this._smoothMotion) * 0.25;
    const m = this._smoothMotion;

    const targetBody = m * 0.145 * prof.gain;
    const targetSheen = Math.pow(m, 1.35) * 0.085 * prof.sheen;
    this.rustleGain.gain.setTargetAtTime(targetBody, t, 0.055);
    this.sheenGain.gain.setTargetAtTime(targetSheen, t, 0.05);

    if (this.rustleFilter) {
      this.rustleFilter.frequency.setTargetAtTime(prof.freq * (0.72 + m * 0.78), t, 0.075);
    }

    // Wind studio breeze synced smoothly to wind strength / gust cursor
    const windNorm = Math.min(1.0, Math.max(0, windMag / 6.0));
    this._smoothWind += (windNorm - this._smoothWind) * 0.14;
    const w = this._smoothWind;
    this.windGain.gain.setTargetAtTime(w > 0.01 ? (0.015 + Math.pow(w, 1.2) * 0.16) : 0.0, t, 0.09);
    if (this.windFilter) {
      this.windFilter.frequency.setTargetAtTime(210 + w * 460, t, 0.10);
    }
  }
}
