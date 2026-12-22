// Web Audio synthesized game sound effects + subtle stadium ambient synth

class AuctionSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private musicVolume = 40; // 0..100
  private sfxVolume = 75; // 0..100
  private muted = false;
  private commentaryEnabled = true;
  private ambientOsc1: OscillatorNode | null = null;
  private ambientOsc2: OscillatorNode | null = null;
  private ambientGain: GainNode | null = null;

  public isEnabled(): boolean {
    return this.enabled && !this.muted;
  }

  public isCommentaryEnabled(): boolean {
    return this.commentaryEnabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (next && !this.muted) {
      this.ensureContext();
    } else {
      this.stopAmbient();
    }
  }

  public applySettings(opts: {
    musicVolume?: number;
    sfxVolume?: number;
    soundMuted?: boolean;
    commentaryEnabled?: boolean;
  }): void {
    if (typeof opts.musicVolume === 'number') {
      this.musicVolume = Math.max(0, Math.min(100, opts.musicVolume));
    }
    if (typeof opts.sfxVolume === 'number') {
      this.sfxVolume = Math.max(0, Math.min(100, opts.sfxVolume));
    }
    if (typeof opts.soundMuted === 'boolean') {
      this.muted = opts.soundMuted;
      this.enabled = !opts.soundMuted && this.sfxVolume > 0;
    }
    if (typeof opts.commentaryEnabled === 'boolean') {
      this.commentaryEnabled = opts.commentaryEnabled;
    }

    if (this.muted || this.musicVolume <= 0) {
      this.stopAmbient();
    } else if (this.ambientGain && this.ctx) {
      try {
        this.ambientGain.gain.setTargetAtTime(
          (this.musicVolume / 100) * 0.018,
          this.ctx.currentTime,
          0.15,
        );
      } catch {
        // ignore audio context transition errors
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public startAmbientOnGesture(): void {
    if (this.muted || this.musicVolume <= 0 || this.ambientGain) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.value = 110;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 164.81;

      gain.gain.value = (this.musicVolume / 100) * 0.014;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc1.start();
      osc2.start();

      this.ambientOsc1 = osc1;
      this.ambientOsc2 = osc2;
      this.ambientGain = gain;
    } catch {
      // ignore autoplay blocks
    }
  }

  public stopAmbient(): void {
    try {
      this.ambientOsc1?.stop();
      this.ambientOsc2?.stop();
      this.ambientOsc1?.disconnect();
      this.ambientOsc2?.disconnect();
      this.ambientGain?.disconnect();
    } catch {
      // ignore
    }
    this.ambientOsc1 = null;
    this.ambientOsc2 = null;
    this.ambientGain = null;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.08,
    delaySec = 0,
  ): void {
    if (!this.enabled || this.muted || this.sfxVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const scaledPeak = Math.max(0.0005, gainPeak * (this.sfxVolume / 100));
    try {
      const start = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(scaledPeak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.02);
    } catch {
      // Ignore Web Audio autoplay restrictions cleanly
    }
  }

  public playClick(): void {
    this.playTone(620, 0.045, 'sine', 0.025, 0);
  }

  public playPhaseCue(): void {
    this.playTone(440, 0.1, 'sine', 0.045, 0);
    this.playTone(554.37, 0.14, 'sine', 0.045, 0.08);
  }

  public playLotIntroduced(): void {
    this.playTone(523.25, 0.14, 'sine', 0.05, 0);
    this.playTone(659.25, 0.18, 'sine', 0.05, 0.1);
  }

  public playBidPlaced(): void {
    this.playTone(740, 0.1, 'triangle', 0.06, 0);
  }

  public playFinalCall(): void {
    this.playTone(440, 0.14, 'triangle', 0.07, 0);
    this.playTone(392, 0.18, 'triangle', 0.07, 0.16);
  }

  public playSoldGavel(): void {
    this.playTone(196, 0.11, 'square', 0.06, 0);
    this.playTone(146.83, 0.16, 'triangle', 0.09, 0.11);
    this.playTone(587.33, 0.25, 'sine', 0.06, 0.2);
  }

  public playUnsold(): void {
    this.playTone(293.66, 0.18, 'sine', 0.05, 0);
    this.playTone(220, 0.25, 'sine', 0.05, 0.16);
  }

  public playMatchStart(): void {
    this.playTone(392, 0.12, 'triangle', 0.055, 0);
    this.playTone(523.25, 0.14, 'triangle', 0.06, 0.11);
    this.playTone(659.25, 0.22, 'sine', 0.065, 0.23);
  }

  public playBoundaryFour(): void {
    this.playTone(587.33, 0.09, 'triangle', 0.06, 0);
    this.playTone(783.99, 0.16, 'sine', 0.065, 0.08);
  }

  public playBoundarySix(): void {
    this.playTone(523.25, 0.09, 'triangle', 0.065, 0);
    this.playTone(659.25, 0.1, 'triangle', 0.07, 0.08);
    this.playTone(1046.5, 0.22, 'sine', 0.075, 0.16);
  }

  public playWicket(): void {
    this.playTone(246.94, 0.12, 'sawtooth', 0.05, 0);
    this.playTone(185, 0.22, 'triangle', 0.065, 0.1);
  }

  public playMilestone(): void {
    this.playTone(523.25, 0.1, 'sine', 0.05, 0);
    this.playTone(659.25, 0.1, 'sine', 0.055, 0.09);
    this.playTone(783.99, 0.22, 'sine', 0.06, 0.18);
  }

  public playVictoryFanfare(): void {
    this.playTone(523.25, 0.11, 'triangle', 0.055, 0);
    this.playTone(659.25, 0.11, 'triangle', 0.06, 0.1);
    this.playTone(783.99, 0.12, 'triangle', 0.065, 0.2);
    this.playTone(1046.5, 0.3, 'sine', 0.075, 0.31);
  }
}

export const auctionSound = new AuctionSoundEngine();
