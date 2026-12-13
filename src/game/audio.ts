/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WeaponId } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public enabled = true;
  public musicEnabled = true;
  private lastFootstep = 0;
  private lastEngineTick = 0;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicPlaying = false;
  private lobbyAudio = new Audio('./assets/aistudio/Bouncy_Critter_Lobby__Glockenspiel__Audio_b16310c9.mp3');

  constructor() {
    this.lobbyAudio.loop = true;
    this.lobbyAudio.volume = 0.85;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new Ctx();

        // Master bus with DynamicsCompressor soft-limiter so high-volume audio stays loud & punchy without harsh clipping
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-4, this.ctx.currentTime);
        compressor.knee.setValueAtTime(8, this.ctx.currentTime);
        compressor.ratio.setValueAtTime(12, this.ctx.currentTime);
        compressor.attack.setValueAtTime(0.001, this.ctx.currentTime);
        compressor.release.setValueAtTime(0.12, this.ctx.currentTime);

        const master = this.ctx.createGain();
        master.gain.setValueAtTime(4.4, this.ctx.currentTime);
        master.connect(compressor);
        compressor.connect(this.ctx.destination);
        this.masterGain = master;
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer && this.ctx) {
        const sr = this.ctx.sampleRate;
        const buf = this.ctx.createBuffer(1, sr * 1.5, sr);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getOutput(ctx: AudioContext): AudioNode {
    return this.masterGain ?? ctx.destination;
  }

  public unlock() {
    this.ensureContext();
  }

  public startMenuMusic() {
    if (!this.enabled || !this.musicEnabled || this.musicPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.musicPlaying = true;
    if (this.lobbyAudio) {
      this.lobbyAudio.currentTime = 0;
      this.lobbyAudio.play().catch(() => {});
    }
    const bassNotes = [130.81, 130.81, 164.81, 196.0, 174.61, 174.61, 146.83, 196.0];
    const leadNotes = [523.25, 659.25, 783.99, 659.25, 698.46, 880.0, 783.99, 587.33];

    const playBeat = () => {
      if (!this.musicPlaying || !this.enabled || !this.musicEnabled) return;
      const c = this.ensureContext();
      if (!c) return;
      const out = this.getOutput(c);
      const now = c.currentTime;
      const idx = this.musicStep % bassNotes.length;
      this.musicStep++;

      // Warm cartoon bass pluck (boosted for lobby speakers)
      const bass = c.createOscillator();
      const bGain = c.createGain();
      bass.type = 'triangle';
      bass.frequency.setValueAtTime(bassNotes[idx], now);
      bGain.gain.setValueAtTime(0.24, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      bass.connect(bGain);
      bGain.connect(out);
      bass.start(now);
      bass.stop(now + 0.25);

      // Playful tactical marimba melody on alternating steps
      if (this.musicStep % 2 === 1) {
        const lead = c.createOscillator();
        const lGain = c.createGain();
        lead.type = 'sine';
        lead.frequency.setValueAtTime(leadNotes[idx], now);
        lGain.gain.setValueAtTime(0.18, now);
        lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        lead.connect(lGain);
        lGain.connect(out);
        lead.start(now);
        lead.stop(now + 0.2);
      }
    };

    playBeat();
    this.musicTimer = window.setInterval(playBeat, 290);
  }

  public stopMenuMusic() {
    this.musicPlaying = false;
    if (this.lobbyAudio) {
      this.lobbyAudio.pause();
      this.lobbyAudio.currentTime = 0;
    }
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public playShoot(weaponId: WeaponId, volumeScale = 1) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const out = this.getOutput(ctx);

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq =
      weaponId === 'awm' ? 520 : weaponId === 's1897' ? 420 : weaponId === 'akm' ? 820 : 1140;
    filter.frequency.setValueAtTime(baseFreq, now);
    filter.frequency.exponentialRampToValueAtTime(150, now + 0.15);

    const nGain = ctx.createGain();
    const vol = Math.min(1, 0.78 * volumeScale);
    const dur = weaponId === 'awm' ? 0.36 : weaponId === 's1897' ? 0.3 : 0.15;
    nGain.gain.setValueAtTime(vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + dur);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(weaponId === 'awm' ? 155 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.11);
    oGain.gain.setValueAtTime(vol * 0.98, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(oGain);
    oGain.connect(out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playReload() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    [0, 0.25].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i === 0 ? 520 : 780, now + offset);
      gain.gain.setValueAtTime(0.28, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.08);
    });
  }

  public playWeaponSwitch() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.065);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playHitMarker(isKill: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isKill ? 1400 : 960, now);
    osc.frequency.exponentialRampToValueAtTime(isKill ? 1850 : 620, now + 0.08);
    gain.gain.setValueAtTime(0.48, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.1);

    if (isKill) {
      [0.06, 0.13].forEach((offset, i) => {
        const kOsc = ctx.createOscillator();
        const kGain = ctx.createGain();
        kOsc.type = 'triangle';
        kOsc.frequency.setValueAtTime(i === 0 ? 784 : 1046.5, now + offset);
        kGain.gain.setValueAtTime(0.38, now + offset);
        kGain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.15);
        kOsc.connect(kGain);
        kGain.connect(out);
        kOsc.start(now + offset);
        kOsc.stop(now + offset + 0.16);
      });
    }
  }

  public playVictory() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.42, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playPickup() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.09);
    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playFootstep(sprinting: boolean) {
    const t = performance.now();
    const interval = sprinting ? 290 : 420;
    if (t - this.lastFootstep < interval) return;
    this.lastFootstep = t;

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(380, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(sprinting ? 0.34 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
    noise.stop(now + 0.09);
  }

  public playParachuteOpen() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1300, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.45);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.68, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
    noise.stop(now + 0.52);
  }

  public playPlaneHum() {
    const t = performance.now();
    if (t - this.lastEngineTick < 130) return;
    this.lastEngineTick = t;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // Loud multi-harmonic C-130 turboprop roar
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc3.type = 'sawtooth';
    osc.frequency.setValueAtTime(66, now);
    osc2.frequency.setValueAtTime(99, now);
    osc3.frequency.setValueAtTime(134, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    gain.gain.setValueAtTime(0.95, now);
    gain.gain.linearRampToValueAtTime(0.84, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.21);
    osc.connect(filter);
    osc2.connect(filter);
    osc3.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc2.start(now);
    osc3.start(now);
    osc.stop(now + 0.22);
    osc2.stop(now + 0.22);
    osc3.stop(now + 0.22);

    // Strong propeller wind rush
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(340, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.72, now);
      nGain.gain.linearRampToValueAtTime(0.58, now + 0.14);
      nGain.gain.exponentialRampToValueAtTime(0.03, now + 0.21);
      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.22);
    }
  }

  public playDangerZoneSiren() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // Two-cycle Tsunami / Civil Defense Wail Siren (rising & falling pitch sweep)
    for (let cycle = 0; cycle < 2; cycle++) {
      const startT = now + cycle * 1.55;
      const dur = 1.45;

      const oscMain = ctx.createOscillator();
      const oscHarm = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      oscMain.type = 'sawtooth';
      oscHarm.type = 'triangle';

      oscMain.frequency.setValueAtTime(240, startT);
      oscMain.frequency.exponentialRampToValueAtTime(740, startT + 0.65);
      oscMain.frequency.exponentialRampToValueAtTime(700, startT + 0.9);
      oscMain.frequency.exponentialRampToValueAtTime(280, startT + dur);

      oscHarm.frequency.setValueAtTime(360, startT);
      oscHarm.frequency.exponentialRampToValueAtTime(1110, startT + 0.65);
      oscHarm.frequency.exponentialRampToValueAtTime(1050, startT + 0.9);
      oscHarm.frequency.exponentialRampToValueAtTime(420, startT + dur);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1500, startT);
      filter.Q.setValueAtTime(3.2, startT);

      gain.gain.setValueAtTime(0.001, startT);
      gain.gain.linearRampToValueAtTime(0.48, startT + 0.16);
      gain.gain.setValueAtTime(0.48, startT + dur - 0.25);
      gain.gain.exponentialRampToValueAtTime(0.001, startT + dur);

      oscMain.connect(filter);
      oscHarm.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      oscMain.start(startT);
      oscHarm.start(startT);
      oscMain.stop(startT + dur + 0.02);
      oscHarm.stop(startT + dur + 0.02);
    }
  }

  public playAirDropIncoming() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;

    // Tactical radio supply chime (3 rising tones)
    const freqs = [587.33, 783.99, 1046.5];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + idx * 0.1;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.38, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
    });

    // Cargo aircraft overhead flyby rumble
    const eng = ctx.createOscillator();
    const engFilter = ctx.createBiquadFilter();
    const engGain = ctx.createGain();
    eng.type = 'sawtooth';
    eng.frequency.setValueAtTime(92, now);
    eng.frequency.linearRampToValueAtTime(58, now + 1.8);
    engFilter.type = 'lowpass';
    engFilter.frequency.setValueAtTime(480, now);
    engGain.gain.setValueAtTime(0.05, now);
    engGain.gain.linearRampToValueAtTime(0.68, now + 0.42);
    engGain.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
    eng.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(out);
    eng.start(now);
    eng.stop(now + 1.95);

    if (this.noiseBuffer) {
      const wind = ctx.createBufferSource();
      wind.buffer = this.noiseBuffer;
      const wFilter = ctx.createBiquadFilter();
      wFilter.type = 'bandpass';
      wFilter.frequency.setValueAtTime(360, now);
      wFilter.frequency.exponentialRampToValueAtTime(160, now + 1.6);
      const wGain = ctx.createGain();
      wGain.gain.setValueAtTime(0.04, now);
      wGain.gain.linearRampToValueAtTime(0.56, now + 0.4);
      wGain.gain.exponentialRampToValueAtTime(0.001, now + 1.7);
      wind.connect(wFilter);
      wFilter.connect(wGain);
      wGain.connect(out);
      wind.start(now);
      wind.stop(now + 1.75);
    }
  }

  public playVehicleEngine(speedRatio: number) {
    const t = performance.now();
    if (t - this.lastEngineTick < 90) return;
    this.lastEngineTick = t;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(54 + speedRatio * 98, now);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(310 + speedRatio * 360, now);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.002, now + 0.11);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playExplosion(volumeScale = 1) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + 0.8);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.95, 0.9 * volumeScale), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
    noise.stop(now + 0.92);
  }

  public playZoneWarning() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.setValueAtTime(480, now + 0.14);
    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.33);
  }
}
