/**
 * Audio analysis of rendered output (spec §14.2).
 *
 * Produces the report shape shown in the spec:
 *   { durationSeconds, peakDbfs, integratedLufs, clippingSamples,
 *     silenceRatio, warnings }
 *
 * Loudness caveat: `integratedLufs` is an approximation of BS.1770 without
 * K-weighting or gating. It is useful for relative comparisons ("is this
 * louder than before?") but must not be presented as a certified LUFS figure.
 */

import type { DecodedWav } from './wav-decode.ts';

export interface ChannelStats {
  readonly peakDbfs: number;
  readonly rmsDbfs: number;
}

export interface AudioAnalysis {
  readonly durationSeconds: number;
  readonly sampleRate: number;
  readonly channels: number;
  readonly bitDepth: number;
  readonly peakDbfs: number;
  readonly rmsDbfs: number;
  readonly integratedLufs: number | null;
  readonly clippingSamples: number;
  readonly silenceRatio: number;
  readonly dcOffset: number;
  readonly stereoBalanceDb: number | null;
  readonly perChannel: readonly ChannelStats[];
  readonly warnings: readonly string[];
  readonly notes: readonly string[];
}

const FLOOR_DB = -120;

function toDbfs(amplitude: number): number {
  if (amplitude <= 1e-12) return FLOOR_DB;
  return Math.max(FLOOR_DB, 20 * Math.log10(amplitude));
}

function round(value: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export interface AnalyzeAudioOptions {
  readonly silenceThreshold?: number;
  readonly clippingThreshold?: number;
}

export function analyzeDecodedWav(
  wav: DecodedWav,
  options: AnalyzeAudioOptions = {},
): AudioAnalysis {
  const silenceThreshold = options.silenceThreshold ?? 1e-4;
  const clippingThreshold = options.clippingThreshold ?? 0.9999;

  const warnings: string[] = [];
  const notes: string[] = [];

  let peak = 0;
  let sumSquares = 0;
  let dcSum = 0;
  let sampleCount = 0;
  let clippingSamples = 0;
  let silentSamples = 0;
  const perChannel: ChannelStats[] = [];

  for (const channel of wav.channels) {
    let chPeak = 0;
    let chSumSquares = 0;

    for (let i = 0; i < channel.length; i++) {
      const value = channel[i]!;
      const abs = Math.abs(value);

      if (abs > chPeak) chPeak = abs;
      if (abs >= clippingThreshold) clippingSamples++;
      if (abs < silenceThreshold) silentSamples++;

      chSumSquares += value * value;
      dcSum += value;
      sampleCount++;
    }

    const chRms = channel.length > 0 ? Math.sqrt(chSumSquares / channel.length) : 0;
    sumSquares += chSumSquares;
    if (chPeak > peak) peak = chPeak;

    perChannel.push({
      peakDbfs: round(toDbfs(chPeak)),
      rmsDbfs: round(toDbfs(chRms)),
    });
  }

  const rms = sampleCount > 0 ? Math.sqrt(sumSquares / sampleCount) : 0;
  const dcOffset = sampleCount > 0 ? dcSum / sampleCount : 0;
  const silenceRatio = sampleCount > 0 ? silentSamples / sampleCount : 1;

  // Approximate integrated loudness (see caveat above).
  const integratedLufs = rms > 0 ? round(-0.691 + 10 * Math.log10(rms * rms), 1) : null;

  if (clippingSamples > 0) {
    warnings.push(
      `${clippingSamples} sample(s) at or above full scale — reduce track gain or master level.`,
    );
  }
  if (peak >= 1) {
    warnings.push('Output reaches 0 dBFS; inter-sample peaks may clip on playback.');
  }
  if (peak > 0 && peak < 0.02) {
    warnings.push(
      `Very quiet output (peak ${round(toDbfs(peak))} dBFS) — check track gains and instrument choice.`,
    );
  }
  if (silenceRatio > 0.9) {
    warnings.push(
      `${round(silenceRatio * 100, 1)}% of the render is silent — the composition may be mostly empty.`,
    );
  }
  if (Math.abs(dcOffset) > 0.01) {
    warnings.push(
      `DC offset of ${round(dcOffset, 4)} detected — this can waste headroom. ` +
        'Usually caused by an asymmetric waveform or an un-ramped envelope.',
    );
  }

  if (integratedLufs !== null) {
    notes.push('integratedLufs is an unweighted RMS approximation, not certified BS.1770.');
  }

  let stereoBalanceDb: number | null = null;
  if (perChannel.length === 2) {
    const left = perChannel[0]!.rmsDbfs;
    const right = perChannel[1]!.rmsDbfs;
    stereoBalanceDb = round(right - left);
    if (Math.abs(stereoBalanceDb) > 6) {
      warnings.push(
        `Stereo image is lopsided by ${stereoBalanceDb} dB (right minus left) — check pan values.`,
      );
    }
  }

  return {
    durationSeconds: round(wav.frames / wav.sampleRate, 3),
    sampleRate: wav.sampleRate,
    channels: wav.channels.length,
    bitDepth: wav.bitDepth,
    peakDbfs: round(toDbfs(peak)),
    rmsDbfs: round(toDbfs(rms)),
    integratedLufs,
    clippingSamples,
    silenceRatio: round(silenceRatio, 4),
    dcOffset: round(dcOffset, 5),
    stereoBalanceDb,
    perChannel,
    warnings,
    notes,
  };
}
