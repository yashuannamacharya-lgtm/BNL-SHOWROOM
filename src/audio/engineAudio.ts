import type { BikeModel } from '../data/bikes';

interface LoopBufferPair {
  idleBuffer: AudioBuffer;
  revBuffer: AudioBuffer;
}

interface SynthHandle {
  update: (rpm: number, bike: BikeModel, revving: boolean) => void;
  stop: () => void;
}

/**
 * Extracts a sub-clip from a decoded AudioBuffer and applies a short
 * equal-power crossfade across the loop seam so looping never clicks or pops.
 */
function buildSeamlessLoopBuffer(
  ctx: AudioContext,
  source: AudioBuffer,
  startSec: number,
  lengthSec: number
): AudioBuffer {
  const sr = source.sampleRate;
  const maxStart = Math.max(0, source.duration - 0.5);
  const safeStart = Math.max(0, Math.min(maxStart, startSec));
  const safeLenSec = Math.max(0.4, Math.min(lengthSec, source.duration - safeStart));
  const fadeSamples = Math.min(Math.floor(sr * 0.08), Math.floor((safeLenSec * sr) / 4));
  const totalSamples = Math.max(fadeSamples * 2 + 128, Math.floor(safeLenSec * sr) - fadeSamples);
  const startSample = Math.floor(safeStart * sr);

  const channels = source.numberOfChannels;
  const out = ctx.createBuffer(channels, totalSamples, sr);

  for (let ch = 0; ch < channels; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = out.getChannelData(ch);

    for (let i = 0; i < totalSamples; i++) {
      const idx = Math.min(srcData.length - 1, startSample + i);
      dstData[i] = srcData[idx];
    }

    // Equal-power crossfade tail into head for click-free looping
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const gainIn = Math.sin(t * Math.PI * 0.5);
      const gainOut = Math.cos(t * Math.PI * 0.5);
      const tailIdx = Math.min(srcData.length - 1, startSample + totalSamples + i);
      dstData[i] = dstData[i] * gainIn + srcData[tailIdx] * gainOut;
    }
  }

  return out;
}

export class EngineAudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private decodedBuffers = new Map<string, AudioBuffer>();
  private loopPairs = new Map<string, LoopBufferPair>();
  private idleSource: AudioBufferSourceNode | null = null;
  private revSource: AudioBufferSourceNode | null = null;
  private idleGain: GainNode | null = null;
  private revGain: GainNode | null = null;
  private synthNodes: SynthHandle | null = null;
  private fallbackAudioEl: HTMLAudioElement | null = null;
  private audioDisabled = false;
  private volume = 0.75;
  private muted = false;
  private startSeq = 0;
  public revDemoTimer: number | null = null;

  public isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      Boolean(
        window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
          window.Audio
      )
    );
  }

  public setVolume(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    const val = muted ? 0 : this.volume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(val, this.ctx.currentTime, 0.05);
    }
    if (this.fallbackAudioEl) {
      this.fallbackAudioEl.volume = val;
    }
  }

  private ensureContext(): boolean {
    if (this.audioDisabled || typeof window === 'undefined') return false;
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) {
      this.audioDisabled = true;
      return false;
    }
    if (!this.ctx) {
      try {
        this.ctx = new AC({ latencyHint: 'interactive' });
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        this.audioDisabled = true;
        return false;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  private getOrBuildLoopPair(bikeId: string, buffer: AudioBuffer): LoopBufferPair | null {
    if (!this.ctx) return null;
    const existing = this.loopPairs.get(bikeId);
    if (existing) return existing;

    const data = buffer.getChannelData(0);
    const sr = buffer.sampleRate;
    const winSamples = Math.floor(sr * 0.45);
    let minRms = Infinity;
    let maxRms = 0;
    let minIdx = 0;
    let maxIdx = Math.floor(data.length * 0.35);

    for (let i = 0; i < data.length - winSamples; i += Math.floor(sr * 0.15)) {
      let sum = 0;
      for (let j = 0; j < winSamples; j += 8) {
        const s = data[i + j];
        sum += s * s;
      }
      const rms = Math.sqrt(sum / (winSamples / 8));
      if (rms > 0.02 && rms < minRms) {
        minRms = rms;
        minIdx = i;
      }
      if (rms > maxRms) {
        maxRms = rms;
        maxIdx = i;
      }
    }

    const idleStart = Math.max(0, Math.min(buffer.duration - 1.8, minIdx / sr));
    const revStart = Math.max(0, Math.min(buffer.duration - 2.2, maxIdx / sr - 0.5));

    const pair: LoopBufferPair = {
      idleBuffer: buildSeamlessLoopBuffer(this.ctx, buffer, idleStart, 2.1),
      revBuffer: buildSeamlessLoopBuffer(this.ctx, buffer, revStart, 2.6),
    };
    this.loopPairs.set(bikeId, pair);
    return pair;
  }

  private async getBufferForBike(bike: BikeModel): Promise<AudioBuffer | null> {
    if (!bike.audioUrl || !this.ctx) return null;
    if (this.decodedBuffers.has(bike.id)) {
      return this.decodedBuffers.get(bike.id) ?? null;
    }
    try {
      const resp = await fetch(bike.audioUrl);
      if (!resp.ok) return null;
      const arrBuf = await resp.arrayBuffer();
      if (!this.ctx) return null;
      const audioBuffer = await this.ctx.decodeAudioData(arrBuf);
      this.decodedBuffers.set(bike.id, audioBuffer);
      return audioBuffer;
    } catch {
      return null;
    }
  }

  private stopSampleNodes(): void {
    const now = this.ctx?.currentTime ?? 0;
    const oldIdleSrc = this.idleSource;
    const oldRevSrc = this.revSource;
    const oldIdleGain = this.idleGain;
    const oldRevGain = this.revGain;

    this.idleSource = null;
    this.revSource = null;
    this.idleGain = null;
    this.revGain = null;

    if (oldIdleGain && this.ctx) {
      try {
        oldIdleGain.gain.cancelScheduledValues(now);
        oldIdleGain.gain.setTargetAtTime(0.0001, now, 0.025);
      } catch {}
    }
    if (oldRevGain && this.ctx) {
      try {
        oldRevGain.gain.cancelScheduledValues(now);
        oldRevGain.gain.setTargetAtTime(0.0001, now, 0.025);
      } catch {}
    }

    if (oldIdleSrc || oldRevSrc || oldIdleGain || oldRevGain) {
      window.setTimeout(() => {
        [oldIdleSrc, oldRevSrc].forEach((s) => {
          if (!s) return;
          try {
            s.stop();
          } catch {}
          try {
            s.disconnect();
          } catch {}
        });
        [oldIdleGain, oldRevGain].forEach((g) => {
          if (!g) return;
          try {
            g.disconnect();
          } catch {}
        });
      }, 95);
    }
  }

  public stopAll(): void {
    this.startSeq += 1;
    if (this.revDemoTimer !== null) {
      window.clearTimeout(this.revDemoTimer);
      this.revDemoTimer = null;
    }
    this.stopSampleNodes();
    if (this.synthNodes) {
      this.synthNodes.stop();
      this.synthNodes = null;
    }
    if (this.fallbackAudioEl) {
      this.fallbackAudioEl.pause();
      this.fallbackAudioEl = null;
    }
  }

  public async startEngine(bike: BikeModel): Promise<string> {
    this.stopAll();
    const mySeq = this.startSeq;

    if (!bike.has3d) {
      return 'Exhaust audio is available on each brand’s flagship 3D model.';
    }

    if (!this.ensureContext()) {
      return this.tryHtmlAudioFallback(bike);
    }

    const buffer = await this.getBufferForBike(bike);
    if (mySeq !== this.startSeq) {
      return '';
    }

    if (buffer && this.ctx && this.masterGain) {
      const pair = this.getOrBuildLoopPair(bike.id, buffer);
      if (pair) {
        const now = this.ctx.currentTime;

        const idleSrc = this.ctx.createBufferSource();
        idleSrc.buffer = pair.idleBuffer;
        idleSrc.loop = true;

        const revSrc = this.ctx.createBufferSource();
        revSrc.buffer = pair.revBuffer;
        revSrc.loop = true;

        const idleGain = this.ctx.createGain();
        idleGain.gain.setValueAtTime(0.0001, now);
        idleGain.gain.setTargetAtTime(0.82, now, 0.09);

        const revGain = this.ctx.createGain();
        revGain.gain.setValueAtTime(0.0001, now);

        idleSrc.connect(idleGain);
        revSrc.connect(revGain);
        idleGain.connect(this.masterGain);
        revGain.connect(this.masterGain);

        idleSrc.start(now);
        revSrc.start(now);

        this.idleSource = idleSrc;
        this.revSource = revSrc;
        this.idleGain = idleGain;
        this.revGain = revGain;
        this.synthNodes = this.createSynth(bike, true);
        return `Studio exhaust recording (${bike.shortName}) · Smooth crossfade active`;
      }
    }

    if (mySeq !== this.startSeq) {
      return '';
    }

    this.synthNodes = this.createSynth(bike, false);
    const labelMap: Record<BikeModel['soundProfile'], string> = {
      v4: 'Web Audio V4 twin-pulse synthesizer',
      'v-twin': 'Web Audio V-Twin pulse synthesizer',
      'supercharged-four': 'Web Audio Supercharged I4 + impeller whine synthesizer',
      'inline-four': 'Web Audio Inline-4 scream synthesizer',
    };
    return labelMap[bike.soundProfile] || 'Web Audio engine synthesizer';
  }

  private tryHtmlAudioFallback(bike: BikeModel): string {
    if (!bike.audioUrl) return 'Audio unavailable in this browser.';
    try {
      const a = new Audio(bike.audioUrl);
      a.loop = true;
      a.volume = this.muted ? 0 : this.volume;
      a.play().catch(() => {});
      this.fallbackAudioEl = a;
      return `HTML5 exhaust playback (${bike.shortName})`;
    } catch {
      return 'Audio playback blocked.';
    }
  }

  private createSynth(bike: BikeModel, subtleOverlay: boolean): SynthHandle | null {
    if (!this.ctx || !this.masterGain) return null;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(0.0001, now);
    outGain.gain.setTargetAtTime(subtleOverlay ? 0.16 : 0.65, now, 0.08);

    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    const k = bike.soundProfile === 'v4' ? 16 : bike.soundProfile === 'v-twin' ? 20 : 9;
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
    }
    shaper.curve = curve;

    const exhaustFilter = ctx.createBiquadFilter();
    exhaustFilter.type = 'bandpass';
    exhaustFilter.frequency.value = bike.soundProfile === 'v4' ? 280 : 420;
    exhaustFilter.Q.value = bike.soundProfile === 'v4' ? 1.3 : 1.7;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 1700;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const subOsc = ctx.createOscillator();

    if (bike.soundProfile === 'v4') {
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      subOsc.type = 'sawtooth';
    } else if (bike.soundProfile === 'v-twin') {
      osc1.type = 'sawtooth';
      osc2.type = 'square';
      subOsc.type = 'sine';
    } else {
      osc1.type = 'sawtooth';
      osc2.type = 'sawtooth';
      subOsc.type = 'triangle';
    }

    const g1 = ctx.createGain();
    g1.gain.value = 0.48;
    const g2 = ctx.createGain();
    g2.gain.value = 0.32;
    const gSub = ctx.createGain();
    gSub.gain.value = bike.soundProfile === 'v4' ? 0.5 : 0.32;

    osc1.connect(g1);
    g1.connect(shaper);
    osc2.connect(g2);
    g2.connect(shaper);
    subOsc.connect(gSub);
    gSub.connect(lowpass);

    shaper.connect(exhaustFilter);
    exhaustFilter.connect(lowpass);

    let whineOsc: OscillatorNode | null = null;
    let whineGain: GainNode | null = null;
    if (bike.soundProfile === 'supercharged-four') {
      whineOsc = ctx.createOscillator();
      whineOsc.type = 'sine';
      whineGain = ctx.createGain();
      whineGain.gain.value = 0;
      whineOsc.connect(whineGain);
      whineGain.connect(outGain);
      whineOsc.start(now);
    }

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = bike.soundProfile === 'v-twin' ? 14 : 20;
    lfoGain.gain.value = bike.soundProfile === 'v4' || bike.soundProfile === 'v-twin' ? 0.14 : 0.03;
    lfo.connect(lfoGain);
    lfoGain.connect(outGain.gain);

    lowpass.connect(outGain);
    outGain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    subOsc.start(now);
    lfo.start(now);

    let stopped = false;

    return {
      update(rpm: number, bikeObj: BikeModel, revving: boolean) {
        if (stopped) return;
        const t = ctx.currentTime;
        const span = Math.max(1, bikeObj.redlineRpm - bikeObj.idleRpm);
        const norm = Math.max(0, Math.min(1, (rpm - bikeObj.idleRpm) / span));
        let baseHz = (rpm / 60) * 2;
        if (bikeObj.soundProfile === 'v4') {
          baseHz = (rpm / 60) * 1.45;
        } else if (bikeObj.soundProfile === 'v-twin') {
          baseHz = (rpm / 60) * 0.95;
        }

        osc1.frequency.setTargetAtTime(Math.max(32, baseHz), t, 0.06);
        osc2.frequency.setTargetAtTime(
          Math.max(48, baseHz * (bikeObj.soundProfile === 'v4' ? 1.5 : 2.0)),
          t,
          0.06
        );
        subOsc.frequency.setTargetAtTime(Math.max(24, baseHz * 0.5), t, 0.06);
        exhaustFilter.frequency.setTargetAtTime(220 + norm * 1400, t, 0.08);
        lowpass.frequency.setTargetAtTime(900 + norm * 3800, t, 0.08);
        lfo.frequency.setTargetAtTime(12 + norm * 38, t, 0.08);

        if (whineOsc && whineGain) {
          whineOsc.frequency.setTargetAtTime(950 + norm * 3100, t, 0.08);
          whineGain.gain.setTargetAtTime(revving ? 0.03 + norm * 0.12 : norm * 0.04, t, 0.08);
        }
      },
      stop() {
        if (stopped) return;
        stopped = true;
        const t = ctx.currentTime;
        try {
          outGain.gain.cancelScheduledValues(t);
          outGain.gain.setTargetAtTime(0.0001, t, 0.025);
        } catch {}
        window.setTimeout(() => {
          [osc1, osc2, subOsc, lfo, whineOsc].forEach((o) => {
            if (o) {
              try {
                o.stop();
              } catch {}
              try {
                o.disconnect();
              } catch {}
            }
          });
          try {
            outGain.disconnect();
          } catch {}
        }, 95);
      },
    };
  }

  public updateRpm(rpm: number, bike: BikeModel, revving: boolean): void {
    if (!bike.has3d) return;
    if (this.synthNodes) {
      this.synthNodes.update(rpm, bike, revving);
    }
    if (this.ctx && this.idleSource && this.revSource && this.idleGain && this.revGain) {
      const t = this.ctx.currentTime;
      const span = Math.max(1, bike.redlineRpm - bike.idleRpm);
      const norm = Math.max(0, Math.min(1, (rpm - bikeObjIdleSafe(bike.idleRpm)) / span));

      // Smooth equal-power crossfade between idle and rev loops — no loopStart jumps!
      const revMix = revving ? Math.min(1, 0.25 + norm * 0.75) : Math.max(0, norm * 0.45);
      const idleVol = Math.cos(revMix * Math.PI * 0.5) * 0.85;
      const revVol = Math.sin(revMix * Math.PI * 0.5) * 0.95;

      this.idleGain.gain.setTargetAtTime(idleVol, t, 0.11);
      this.revGain.gain.setTargetAtTime(revVol, t, 0.11);

      const idleRate = 0.92 + Math.min(0.28, norm * 0.28);
      const revRate = 0.86 + Math.min(0.58, norm * 0.58);
      this.idleSource.playbackRate.setTargetAtTime(idleRate, t, 0.08);
      this.revSource.playbackRate.setTargetAtTime(revRate, t, 0.08);
    }
  }
}

function bikeObjIdleSafe(idleRpm: number): number {
  return Number.isFinite(idleRpm) && idleRpm > 0 ? idleRpm : 1200;
}
