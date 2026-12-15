/**
 * Zero-dependency Web Audio synthesizer for Feras Tokens:
 * - Smooth obsidian-ambient synth pad background music (Am9 -> Fmaj9 -> Dm9 -> Em7)
 * - Crisp arena SFX: fight bell, buy hit, whale critical hit, shield warning, victory & swap chimes.
 */

class ArenaSoundEngine {
  private ctx: AudioContext | null = null;
  private musicTimer: number | null = null;
  private musicGain: GainNode | null = null;
  private musicActive = false;
  private sfxEnabled = true;
  private chordStep = 0;

  // Warm dark ambient chord progression (Hz)
  private readonly chords = [
    [110.0, 164.81, 196.0, 246.94, 329.63], // Am9
    [87.31, 130.81, 164.81, 196.0, 261.63], // Fmaj9
    [73.42, 110.0, 130.81, 164.81, 220.0],  // Dm9
    [82.41, 123.47, 146.83, 196.0, 246.94], // Em7
  ];

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  setSfxEnabled(enabled: boolean) {
    this.sfxEnabled = enabled;
  }

  isMusicPlaying(): boolean {
    return this.musicActive;
  }

  toggleMusic(): boolean {
    if (this.musicActive) {
      this.stopMusic();
      return false;
    }
    this.startMusic();
    return true;
  }

  startMusic() {
    if (this.musicActive) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.musicActive = true;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.075, ctx.currentTime + 1.4);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(640, ctx.currentTime);
    filter.Q.setValueAtTime(1.1, ctx.currentTime);

    filter.connect(master);
    master.connect(ctx.destination);
    this.musicGain = master;

    const triggerPad = () => {
      if (!this.musicActive || !this.ctx || !this.musicGain) return;
      const now = this.ctx.currentTime;
      const notes = this.chords[this.chordStep % this.chords.length];
      this.chordStep += 1;

      // Soft warm chord pad
      notes.forEach((freq, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime((idx - 2) * 3.5, now);

        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.28 : 0.14, now + 1.1);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 4.4);

        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        osc.stop(now + 4.5);
      });

      // Gentle rhythmic sub-heartbeat (2 soft pulses per bar)
      [0, 2.0].forEach((offset) => {
        if (!this.ctx) return;
        const sub = this.ctx.createOscillator();
        const sg = this.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(notes[0] * 0.5, now + offset);
        sg.gain.setValueAtTime(0.0001, now + offset);
        sg.gain.linearRampToValueAtTime(0.22, now + offset + 0.08);
        sg.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.85);
        sub.connect(sg);
        sg.connect(filter);
        sub.start(now + offset);
        sub.stop(now + offset + 0.9);
      });
    };

    triggerPad();
    this.musicTimer = window.setInterval(triggerPad, 4000);
  }

  stopMusic() {
    this.musicActive = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.musicGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.linearRampToValueAtTime(0.0001, now + 0.35);
      const oldGain = this.musicGain;
      this.musicGain = null;
      window.setTimeout(() => oldGain.disconnect(), 450);
    }
  }

  playBell() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Arena start bell: metallic partials + punchy sub hit
    [880, 1318.5, 1760, 2489].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11 / (i + 1), now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95 - i * 0.14);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.0);
    });
  }

  playHit(side: 'A' | 'B') {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = side === 'A' ? 240 : 195;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.13);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playCrit() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Whale critical hit: sub impact + shimmering emerald chord
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    sg.gain.setValueAtTime(0.22, now);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    sub.connect(sg);
    sg.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.28);

    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.03);
      g.gain.setValueAtTime(0.0001, now + i * 0.03);
      g.gain.linearRampToValueAtTime(0.075, now + i * 0.03 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.03 + 0.36);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + i * 0.03);
      osc.stop(now + i * 0.03 + 0.38);
    });
  }

  playShieldWarn() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.linearRampToValueAtTime(118, now + 0.18);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playVictory() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  playSwapSuccess() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  playSlash(side: 'A' | 'B', combo = 1) {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Fast katana/plasma whoosh using filtered noise burst
    const bufferSize = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const startFreq = side === 'A' ? 2400 : 1900;
    filter.frequency.setValueAtTime(startFreq + Math.min(combo, 6) * 180, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.11);
    filter.Q.setValueAtTime(2.6, now);

    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.11, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    noise.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);

    // Impact punch
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    const base = (side === 'A' ? 260 : 210) * (1 + Math.min(combo - 1, 5) * 0.07);
    osc.frequency.setValueAtTime(base, now + 0.02);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.15);
    og.gain.setValueAtTime(0.13, now + 0.02);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now + 0.02);
    osc.stop(now + 0.17);
  }

  playPlayerStrike() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Gold hyper-beam bass drop
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(210, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.36);
    sg.gain.setValueAtTime(0.24, now);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    sub.connect(sg);
    sg.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.4);

    // Radiant ascending golden chord
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const t = now + idx * 0.035;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.085, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  }

  playKoSlice() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Metallic katana "SHING!" slice sweep
    const ring = ctx.createOscillator();
    const rg = ctx.createGain();
    ring.type = 'sawtooth';
    ring.frequency.setValueAtTime(3600, now);
    ring.frequency.exponentialRampToValueAtTime(920, now + 0.22);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1100, now);

    rg.gain.setValueAtTime(0.09, now);
    rg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    ring.connect(hp);
    hp.connect(rg);
    rg.connect(ctx.destination);
    ring.start(now);
    ring.stop(now + 0.25);

    // Heavy KO impact boom
    const boom = ctx.createOscillator();
    const bg = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(140, now + 0.08);
    boom.frequency.exponentialRampToValueAtTime(32, now + 0.52);
    bg.gain.setValueAtTime(0.26, now + 0.08);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    boom.connect(bg);
    bg.connect(ctx.destination);
    boom.start(now + 0.08);
    boom.stop(now + 0.56);
  }

  playPunchKick(isKick = false) {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Meaty martial-arts body impact thud
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isKick ? 175 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + (isKick ? 0.16 : 0.11));
    g.gain.setValueAtTime(isKick ? 0.2 : 0.15, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isKick ? 0.17 : 0.12));
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);

    // Crisp air snap
    const bufSize = Math.floor(ctx.sampleRate * 0.06);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isKick ? 900 : 1400, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.09, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);
  }

  playGunshot() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 2 crisp rapid plasma pistol cracks
    [0, 0.075].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1150, t);
      osc.frequency.exponentialRampToValueAtTime(135, t + 0.07);
      g.gain.setValueAtTime(0.085, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }
}

export const soundEngine = new ArenaSoundEngine();
