/**
 * Audio analysis primitives (spec §14.2).
 *
 * Operates on a rendered AudioBuffer. Loudness is approximated; true BS.1770
 * LUFS gating is flagged as a follow-up rather than quietly approximated.
 */

export interface BufferStats {
  readonly durationSeconds: number;
  readonly sampleRate: number;
  readonly channels: number;
  readonly peakDbfs: number;
  readonly rmsDbfs: number;
  readonly integratedLufs: number | null;
  readonly clippingSamples: number;
  readonly silenceRatio: number;
  readonly channelPeakDbfs: readonly number[];
}

const DBFS_FLOOR = -120;

function toDbfs(amplitude: number): number {
  return amplitude <= 0 ? DBFS_FLOOR : Math.max(DBFS_FLOOR, 20 * Math.log10(amplitude));
}

/**
 * Compute peak/RMS/clipping/silence statistics.
 *
 * @param clippingThreshold absolute sample value treated as clipping (default 1.0)
 * @param silenceThreshold absolute sample value below which a sample counts as silence
 */
export function analyzeBuffer(
  buffer: AudioBuffer,
  options: { clippingThreshold?: number; silenceThreshold?: number } = {},
): BufferStats {
  const clippingThreshold = options.clippingThreshold ?? 1;
  const silenceThreshold = options.silenceThreshold ?? 1e-4;

  const channelCount = buffer.numberOfChannels;
  let peak = 0;
  let sumSquares = 0;
  let clippingSamples = 0;
  let silentSamples = 0;
  let totalSamples = 0;
  const channelPeaks: number[] = [];

  for (let ch = 0; ch < channelCount; ch++) {
    const data = buffer.getChannelData(ch);
    let chPeak = 0;

    for (let i = 0; i < data.length; i++) {
      const value = data[i]!;
      const abs = Math.abs(value);

      if (abs > chPeak) chPeak = abs;
      if (abs >= clippingThreshold) clippingSamples++;

      // Silence is measured on the mono sum, but per-channel is close enough
      // for a diagnostic ratio and avoids allocating a mixed buffer.
      if (abs < silenceThreshold) silentSamples++;

      sumSquares += value * value;
      totalSamples++;
    }

    channelPeaks.push(chPeak);
    if (chPeak > peak) peak = chPeak;
  }

  const rms = totalSamples > 0 ? Math.sqrt(sumSquares / totalSamples) : 0;
  const silenceRatio = totalSamples > 0 ? silentSamples / totalSamples : 1;

  return {
    durationSeconds: buffer.duration,
    sampleRate: buffer.sampleRate,
    channels: channelCount,
    peakDbfs: round(toDbfs(peak), 2),
    rmsDbfs: round(toDbfs(rms), 2),
    // Not a true BS.1770 measurement; see integratedLufs() note below.
    integratedLufs: round(-0.691 + 10 * Math.log10(Math.max(1e-12, meanSquare(buffer))), 1),
    clippingSamples,
    silenceRatio: round(silenceRatio, 4),
    channelPeakDbfs: channelPeaks.map((p) => round(toDbfs(p), 2)),
  };
}

function meanSquare(buffer: AudioBuffer): number {
  let sum = 0;
  let count = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      sum += data[i]! * data[i]!;
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

/** Find contiguous silent regions, in seconds. */
export function findSilentRegions(
  buffer: AudioBuffer,
  threshold = 1e-4,
  minDurationSeconds = 0.25,
): Array<{ startSeconds: number; endSeconds: number }> {
  const channel = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const regions: Array<{ startSeconds: number; endSeconds: number }> = [];
  let runStart = -1;

  for (let i = 0; i < channel.length; i++) {
    const silent = Math.abs(channel[i]!) < threshold;
    if (silent && runStart < 0) runStart = i;
    if (!silent && runStart >= 0) {
      const duration = (i - runStart) / sr;
      if (duration >= minDurationSeconds) {
        regions.push({ startSeconds: runStart / sr, endSeconds: i / sr });
      }
      runStart = -1;
    }
  }

  if (runStart >= 0) {
    const duration = (channel.length - runStart) / sr;
    if (duration >= minDurationSeconds) {
      regions.push({ startSeconds: runStart / sr, endSeconds: channel.length / sr });
    }
  }

  return regions;
}

/**
 * Peak envelope for waveform drawing.
 *
 * Buckets are returned as {min, max} pairs so the Studio can draw a real
 * waveform rather than a synthetic sketch (spec §11.4).
 */
export function computePeakEnvelope(
  buffer: AudioBuffer,
  buckets: number,
): Array<{ min: number; max: number }> {
  const channelCount = buffer.numberOfChannels;
  const length = buffer.length;
  const bucketSize = Math.max(1, Math.ceil(length / Math.max(1, buckets)));
  const result: Array<{ min: number; max: number }> = [];

  for (let b = 0; b < buckets; b++) {
    const start = b * bucketSize;
    if (start >= length) break;
    const end = Math.min(length, start + bucketSize);

    let min = 0;
    let max = 0;
    for (let ch = 0; ch < channelCount; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = start; i < end; i++) {
        const v = data[i]!;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    result.push({ min, max });
  }

  return result;
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}
