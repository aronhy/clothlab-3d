/**
 * Lightweight Web Audio API procedural foley synthesizer for cloth rustle & clasp snaps.
 * Zero external files needed; safely unlocks on first user gesture.
 */
export class ClothAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.unlocked = false;
    this.rustleGain = null;
    this.rustleFilter = null;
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
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        data[i] = (w - last * 0.72) * 0.5;
        last = w;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      this.rustleFilter = this.ctx.createBiquadFilter();
      this.rustleFilter.type = 'bandpass';
      this.rustleFilter.frequency.value = 1800;
      this.rustleFilter.Q.value = 1.4;

      this.rustleGain = this.ctx.createGain();
      this.rustleGain.gain.value = 0.0;

      src.connect(this.rustleFilter);
      this.rustleFilter.connect(this.rustleGain);
      this.rustleGain.connect(this.ctx.destination);
      src.start();
      this.unlocked = true;
    } catch {
      // Ignore audio block errors
    }
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on && this.rustleGain && this.ctx) {
      this.rustleGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  playHover() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, t);
    osc.frequency.exponentialRampToValueAtTime(1240, t + 0.04);
    g.gain.setValueAtTime(0.035, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(t); osc.stop(t + 0.06);
  }

  playGrab() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.06);
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(t); osc.stop(t + 0.08);
  }

  playUntie() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(210, t + 0.11);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(t); osc.stop(t + 0.14);

    const nLen = Math.floor(this.ctx.sampleRate * 0.14);
    const nBuf = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
    const d = nBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) {
      d[i] = (Math.random() * 2 - 1) * (1 - i / nLen);
    }
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = nBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(2400, t);
    flt.frequency.exponentialRampToValueAtTime(900, t + 0.14);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.08, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    nSrc.connect(flt); flt.connect(ng); ng.connect(this.ctx.destination);
    nSrc.start(t);
  }

  playPat(strength = 1.0) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const amp = Math.min(1.0, Math.max(0.25, strength));
    // Warm soft low-mid bounce thump
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(62, t + 0.11);
    g.gain.setValueAtTime(0.18 * amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(t); osc.stop(t + 0.14);

    // Crisp short filtered palm pat transient
    const nLen = Math.floor(this.ctx.sampleRate * 0.065);
    const nBuf = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
    const d = nBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) {
      const env = Math.pow(1 - i / nLen, 2.2);
      d[i] = (Math.random() * 2 - 1) * env;
    }
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = nBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(920, t);
    flt.Q.value = 1.1;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.16 * amp, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
    nSrc.connect(flt); flt.connect(ng); ng.connect(this.ctx.destination);
    nSrc.start(t);
  }

  updateRustle(hitCount, avgSpeed) {
    if (!this.enabled || !this.rustleGain || !this.ctx) return;
    const intensity = Math.min(1.0, (hitCount * 0.006 + avgSpeed * 8.0) * (avgSpeed > 0.0003 ? 1 : 0));
    const target = intensity * 0.045;
    this.rustleGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    if (this.rustleFilter) {
      this.rustleFilter.frequency.setTargetAtTime(1200 + intensity * 2200, this.ctx.currentTime, 0.08);
    }
  }
}
