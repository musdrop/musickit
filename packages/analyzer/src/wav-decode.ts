/**
 * Pure WAV decoding for analysis.
 *
 * The CLI analyzes rendered files without starting an AudioContext: analysis
 * must not consume the process's single superdough binding, and re-decoding a
 * WAV needs no audio engine at all.
 */

export interface DecodedWav {
  readonly sampleRate: number;
  readonly channels: ReadonlyArray<Float32Array>;
  readonly bitDepth: number;
  readonly frames: number;
}

/** Decode a PCM (16/24/32-bit int or 32-bit float) RIFF/WAVE file. */
export function decodeWav(buffer: Buffer): DecodedWav {
  if (buffer.length < 12) throw new RangeError('not a WAV file: too short');
  if (buffer.toString('ascii', 0, 4) !== 'RIFF') throw new RangeError('not a WAV file: missing RIFF');
  if (buffer.toString('ascii', 8, 12) !== 'WAVE') throw new RangeError('not a WAV file: missing WAVE');

  let offset = 12;
  let format = 1;
  let channelCount = 0;
  let sampleRate = 0;
  let bitDepth = 0;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;

    if (chunkId === 'fmt ') {
      format = buffer.readUInt16LE(body);
      channelCount = buffer.readUInt16LE(body + 2);
      sampleRate = buffer.readUInt32LE(body + 4);
      bitDepth = buffer.readUInt16LE(body + 14);
    } else if (chunkId === 'data') {
      dataOffset = body;
      // Some encoders write 0 or an over-long length; clamp to the real file.
      dataSize = Math.min(chunkSize, buffer.length - body);
    }

    // Chunks are word-aligned.
    offset = body + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0) throw new RangeError('not a WAV file: missing data chunk');
  if (channelCount === 0) throw new RangeError('not a WAV file: invalid channel count');

  const bytesPerSample = bitDepth / 8;
  const frameSize = bytesPerSample * channelCount;
  const frames = Math.floor(dataSize / frameSize);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < channelCount; ch++) channels.push(new Float32Array(frames));

  for (let frame = 0; frame < frames; frame++) {
    const frameOffset = dataOffset + frame * frameSize;
    for (let ch = 0; ch < channelCount; ch++) {
      const sampleOffset = frameOffset + ch * bytesPerSample;
      channels[ch]![frame] = readSample(buffer, sampleOffset, bitDepth, format);
    }
  }

  return { sampleRate, channels, bitDepth, frames };
}

function readSample(buffer: Buffer, offset: number, bitDepth: number, format: number): number {
  if (format === 3) {
    return bitDepth === 32 ? buffer.readFloatLE(offset) : 0;
  }
  switch (bitDepth) {
    case 16:
      return buffer.readInt16LE(offset) / 32768;
    case 24: {
      // Sign-extend a 24-bit little-endian integer.
      const raw = buffer.readUIntLE(offset, 3);
      const signed = raw >= 0x800000 ? raw - 0x1000000 : raw;
      return signed / 8388608;
    }
    case 32:
      return buffer.readInt32LE(offset) / 2147483648;
    case 8:
      return (buffer.readUInt8(offset) - 128) / 128;
    default:
      return 0;
  }
}
