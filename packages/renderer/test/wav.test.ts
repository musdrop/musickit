import { describe, expect, it } from 'vitest';
import { encodeWav, readWavInfo, sanitizeSample, audioBufferToWav } from '../src/wav.ts';

describe('sanitizeSample', () => {
  it('clamps out-of-range values', () => {
    expect(sanitizeSample(2)).toBe(1);
    expect(sanitizeSample(-2)).toBe(-1);
    expect(sanitizeSample(0.5)).toBe(0.5);
  });

  it('neutralizes NaN and Infinity', () => {
    expect(sanitizeSample(Number.NaN)).toBe(0);
    expect(sanitizeSample(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('encodeWav', () => {
  const frames = 100;
  const left = new Float32Array(frames).fill(0.5);
  const right = new Float32Array(frames).fill(-0.5);

  it('writes a valid 24-bit stereo header', () => {
    const wav = encodeWav([left, right], { sampleRate: 48000, bitDepth: 24 });
    const info = readWavInfo(wav);

    expect(info.sampleRate).toBe(48000);
    expect(info.channels).toBe(2);
    expect(info.bitDepth).toBe(24);
    expect(info.frames).toBe(frames);
    // 44-byte header + 100 frames * 2 ch * 3 bytes
    expect(wav.length).toBe(44 + frames * 2 * 3);
  });

  it('writes a valid 16-bit header', () => {
    const wav = encodeWav([left], { sampleRate: 44100, bitDepth: 16 });
    const info = readWavInfo(wav);
    expect(info.bitDepth).toBe(16);
    expect(info.channels).toBe(1);
    expect(wav.length).toBe(44 + frames * 2);
  });

  it('produces the spec default: 48 kHz stereo 24-bit', () => {
    const wav = encodeWav([left, right], { sampleRate: 48000 });
    const info = readWavInfo(wav);
    expect(info.sampleRate).toBe(48000);
    expect(info.channels).toBe(2);
    expect(info.bitDepth).toBe(24);
  });

  it('clamps rather than wrapping on overflow', () => {
    const hot = new Float32Array([5, -5, 0]);
    const wav = encodeWav([hot], { sampleRate: 48000, bitDepth: 24 });
    // Read back the first sample: should be max positive, not a wrapped neg.
    const first = wav.readIntLE(44, 3);
    expect(first).toBe(8388607);
    const second = wav.readIntLE(47, 3);
    expect(second).toBe(-8388607);
  });

  it('rejects mismatched channel lengths', () => {
    expect(() =>
      encodeWav([new Float32Array(10), new Float32Array(5)], { sampleRate: 48000 }),
    ).toThrow(/same length/);
  });

  it('rejects zero channels', () => {
    expect(() => encodeWav([], { sampleRate: 48000 })).toThrow(/at least one channel/);
  });

  it('supports 32-bit float output', () => {
    const wav = encodeWav([left], { sampleRate: 48000, bitDepth: 32, float32: true });
    expect(wav.readUInt16LE(20)).toBe(3); // format tag 3 = IEEE float
    expect(readWavInfo(wav).bitDepth).toBe(32);
  });

  it('computes duration from the header', () => {
    const oneSecond = new Float32Array(48000);
    const wav = encodeWav([oneSecond], { sampleRate: 48000, bitDepth: 16 });
    expect(readWavInfo(wav).durationSeconds).toBeCloseTo(1, 6);
  });
});

describe('readWavInfo', () => {
  it('rejects a non-WAV buffer', () => {
    expect(() => readWavInfo(Buffer.alloc(64))).toThrow(/not a WAV/i);
  });

  it('rejects a truncated buffer', () => {
    expect(() => readWavInfo(Buffer.alloc(10))).toThrow(/too short/);
  });
});

describe('audioBufferToWav', () => {
  it('trims to maxDurationSeconds', () => {
    // Minimal AudioBuffer stand-in: encodeWav only needs length/channels.
    const fake = {
      numberOfChannels: 2,
      length: 48000,
      sampleRate: 48000,
      duration: 1,
      getChannelData: () => new Float32Array(48000),
    } as unknown as AudioBuffer;

    const half = audioBufferToWav(fake, { sampleRate: 48000, maxDurationSeconds: 0.5 });
    expect(readWavInfo(half).durationSeconds).toBeCloseTo(0.5, 6);

    const full = audioBufferToWav(fake, { sampleRate: 48000 });
    expect(readWavInfo(full).durationSeconds).toBeCloseTo(1, 6);
  });
});
