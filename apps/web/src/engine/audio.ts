/**
 * Procedural Web Audio API Nusantara Martial Arts Sound Engine.
 * Synthesizes crisp punch/kick impacts, Gamelan bronze gongs, Kendang percussion,
 * brass guard deflections, Keris/Karambit blade unsheathes, and KO thunder with zero audio files.
 */
export class SilatAudioEngine {
  private ctx: AudioContext | null = null;
  muted = false;

  unlock(): void {
    if (!this.ctx && typeof window !== 'undefined') {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    return this.ctx;
  }

  playWhoosh(heavy = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = heavy ? 0.22 : 0.13;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 480 : 900, now);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 180 : 320, now + dur);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.22 : 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
  }

  playHit(intensity: 'light' | 'heavy' | 'launch' | 'jurus'): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Punchy low sub-thump (Kendang / Tekken bone impact)
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = intensity === 'jurus' ? 210 : intensity === 'launch' ? 185 : intensity === 'heavy' ? 155 : 130;
    const dur = intensity === 'jurus' ? 0.36 : intensity === 'launch' ? 0.28 : 0.16;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + dur);

    oscGain.gain.setValueAtTime(intensity === 'light' ? 0.3 : 0.48, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);

    // Crisp transient slap noise
    const nLen = Math.floor(ctx.sampleRate * 0.09);
    const buf = ctx.createBuffer(1, nLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < nLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp((-i / nLen) * 6);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = intensity === 'light' ? 1200 : 700;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(intensity === 'light' ? 0.22 : 0.38, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    noise.connect(hp).connect(ng).connect(ctx.destination);
    noise.start(now);
  }

  playBlock(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Metallic forearm bracer deflection clank
    for (const freq of [620, 940, 1480]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.11);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    }
  }

  playWeaponDraw(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Gleaming Keris/Karambit metallic shing!
    for (const [f0, f1] of [[1850, 3400], [2620, 4200]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f0, now);
      bp.frequency.exponentialRampToValueAtTime(f1, now + 0.38);
      bp.Q.value = 6;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 0.35);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(bp).connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.44);
    }
  }

  playGamelanGong(deep = true): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Authentic Javanese bronze gong harmonic shimmer (beating overtones!)
    const base = deep ? 88 : 176;
    const partials = [
      { mult: 1.0, amp: 0.28, dur: 1.8 },
      { mult: 1.012, amp: 0.22, dur: 1.75 }, // bronze shimmer beat!
      { mult: 2.03, amp: 0.14, dur: 1.1 },
      { mult: 3.12, amp: 0.08, dur: 0.7 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * p.mult, now);
      gain.gain.setValueAtTime(p.amp, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + p.dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + p.dur + 0.05);
    }
  }

  playUiTick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.05);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}
