/**
 * WAV encoding (spec §10.7).
 *
 * Default output is 48 kHz, stereo, 24-bit PCM. Internally audio stays as
 * float32; conversion happens once, at the boundary.
 *
 * Deliberately dependency-free: WAV is a header plus interleaved samples.
 */

export type BitDepth = 16 | 24 | 32;

export interface WavEncodeOptions {
  readonly sampleRate: number;
  readonly bitDepth?: BitDepth;
  /**
   * 32 means IEEE float (format 3) when `float32` is true, else integer PCM.
   * Defaults to integer PCM for maximum compatibility.
   */
  readonly float32?: boolean;
}

export interface WavInfo {
  readonly sampleRate: number;
  readonly channels: number;
  readonly bitDepth: BitDepth;
  readonly frames: number;
  readonly durationSeconds: number;
}

/** Sanitize a float sample: clamp to [-1, 1] and neutralize NaN/Infinity. */
export function sanitizeSample(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}

/**
 * Encode interleaved-channel float data to a WAV byte buffer.
 *
 * @param channels one Float32Array per channel; all must be the same length
 */
export function encodeWav(channels: readonly Float32Array[], options: WavEncodeOptions): Buffer {
  const channelCount = channels.length;
  if (channelCount === 0) {
    throw new RangeError('encodeWav requires at least one channel');
  }

  const frames = channels[0]!.length;
  for (const ch of channels) {
    if (ch.length !== frames) {
      throw new RangeError('all channels must have the same length');
    }
  }

  const bitDepth = options.bitDepth ?? 24;
  const isFloat = bitDepth === 32 && options.float32 === true;
  const bytesPerSample = bitDepth / 8;
  const dataSize = frames * channelCount * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  // 1 = integer PCM, 3 = IEEE float
  buffer.writeUInt16LE(isFloat ? 3 : 1, 20);
  buffer.writeUInt16LE(channelCount, 22);
  buffer.writeUInt32LE(options.sampleRate, 24);
  buffer.writeUInt32LE(options.sampleRate * channelCount * bytesPerSample, 28);
  buffer.writeUInt16LE(channelCount * bytesPerSample, 32);
  buffer.writeUInt16LE(bitDepth, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let frame = 0; frame < frames; frame++) {
    for (let ch = 0; ch < channelCount; ch++) {
      const sample = sanitizeSample(channels[ch]![frame]!);
      offset = writeSample(buffer, offset, sample, bitDepth, isFloat);
    }
  }

  return buffer;
}

function writeSample(
  buffer: Buffer,
  offset: number,
  sample: number,
  bitDepth: BitDepth,
  isFloat: boolean,
): number {
  if (isFloat) {
    buffer.writeFloatLE(sample, offset);
    return offset + 4;
  }

  switch (bitDepth) {
    case 16: {
      buffer.writeInt16LE(Math.round(sample * 32767), offset);
      return offset + 2;
    }
    case 24: {
      // 24-bit little-endian: scale to signed 23-bit range.
      const value = Math.round(sample * 8388607);
      buffer.writeIntLE(value, offset, 3);
      return offset + 3;
    }
    case 32: {
      buffer.writeInt32LE(Math.round(sample * 2147483647), offset);
      return offset + 4;
    }
  }
}

/** Read back the header of a WAV buffer (used by tests and diagnostics). */
export function readWavInfo(buffer: Buffer): WavInfo {
  if (buffer.length < 44) throw new RangeError('not a WAV file: too short');
  if (buffer.toString('ascii', 0, 4) !== 'RIFF') throw new RangeError('not a WAV file: missing RIFF');
  if (buffer.toString('ascii', 8, 12) !== 'WAVE') throw new RangeError('not a WAV file: missing WAVE');

  const channels = buffer.readUInt16LE(22);
  const sampleRate = buffer.readUInt32LE(24);
  const bitDepth = buffer.readUInt16LE(34) as BitDepth;
  const dataSize = buffer.readUInt32LE(40);
  const bytesPerFrame = channels * (bitDepth / 8);
  const frames = bytesPerFrame > 0 ? dataSize / bytesPerFrame : 0;

  return {
    sampleRate,
    channels,
    bitDepth,
    frames,
    durationSeconds: sampleRate > 0 ? frames / sampleRate : 0,
  };
}

/** Extract channel data from an AudioBuffer as plain Float32Arrays. */
export function audioBufferToChannels(buffer: AudioBuffer): Float32Array[] {
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    channels.push(Float32Array.from(buffer.getChannelData(ch)));
  }
  return channels;
}

export interface AudioBufferToWavOptions extends WavEncodeOptions {
  /** Trim to this many seconds. Defaults to the full buffer. */
  readonly maxDurationSeconds?: number;
}

/** Convenience: encode an AudioBuffer directly to WAV bytes. */
export function audioBufferToWav(
  buffer: AudioBuffer,
  options: AudioBufferToWavOptions,
): Buffer {
  const channels = audioBufferToChannels(buffer);
  const maxFrames =
    options.maxDurationSeconds !== undefined
      ? Math.min(buffer.length, Math.ceil(options.maxDurationSeconds * buffer.sampleRate))
      : buffer.length;

  const trimmed = channels.map((ch) => ch.subarray(0, maxFrames));
  return encodeWav(trimmed, options);
}
