import { describe, expect, it } from 'vitest';
import { encodeWav } from '../../renderer/src/wav.ts';
import { decodeWav } from '../src/wav-decode.ts';
import { analyzeDecodedWav } from '../src/audio.ts';

function sineWave(frames: number, amplitude: number, cycles = 10): Float32Array {
  const data = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    data[i] = Math.sin((2 * Math.PI * cycles * i) / frames) * amplitude;
  }
  return data;
}

describe('decodeWav', () => {
  it('round-trips 24-bit stereo through encode/decode', () => {
    const left = sineWave(1000, 0.5);
    const right = sineWave(1000, 0.25);
    const wav = encodeWav([left, right], { sampleRate: 48000, bitDepth: 24 });

    const decoded = decodeWav(wav);
    expect(decoded.sampleRate).toBe(48000);
    expect(decoded.channels).toHaveLength(2);
    expect(decoded.frames).toBe(1000);

    // 24-bit quantization error should stay below 1/8388607.
    expect(decoded.channels[0]![500]!).toBeCloseTo(left[500]!, 5);
  });

  it('round-trips 16-bit mono', () => {
    const data = sineWave(500, 0.8);
    const wav = encodeWav([data], { sampleRate: 44100, bitDepth: 16 });
    const decoded = decodeWav(wav);
    expect(decoded.channels).toHaveLength(1);
    expect(decoded.channels[0]![250]!).toBeCloseTo(data[250]!, 3);
  });

  it('rejects non-WAV input', () => {
    expect(() => decodeWav(Buffer.alloc(64))).toThrow(/not a WAV/);
  });
});

describe('analyzeDecodedWav', () => {
  it('reports peak, rms and no clipping for a clean signal', () => {
    const data = sineWave(48000, 0.5);
    const wav = encodeWav([data, data], { sampleRate: 48000, bitDepth: 24 });
    const analysis = analyzeDecodedWav(decodeWav(wav));

    expect(analysis.peakDbfs).toBeCloseTo(-6, 0);
    expect(analysis.clippingSamples).toBe(0);
    expect(analysis.silenceRatio).toBeLessThan(0.05);
    expect(analysis.durationSeconds).toBeCloseTo(1, 2);
    expect(analysis.warnings.some((w) => w.includes('lopsided'))).toBe(false);
  });

  it('detects clipping', () => {
    const hot = new Float32Array(1000).fill(1);
    const wav = encodeWav([hot], { sampleRate: 48000, bitDepth: 24 });
    const analysis = analyzeDecodedWav(decodeWav(wav));
    expect(analysis.clippingSamples).toBeGreaterThan(0);
    expect(analysis.warnings.some((w) => w.includes('full scale'))).toBe(true);
  });

  it('detects a mostly silent render', () => {
    const mostlySilent = new Float32Array(48000);
    for (let i = 0; i < 100; i++) mostlySilent[i] = 0.5;
    const wav = encodeWav([mostlySilent], { sampleRate: 48000, bitDepth: 24 });
    const analysis = analyzeDecodedWav(decodeWav(wav));
    expect(analysis.silenceRatio).toBeGreaterThan(0.9);
    expect(analysis.warnings.some((w) => w.includes('silent'))).toBe(true);
  });

  it('detects stereo imbalance', () => {
    const loud = sineWave(4800, 0.9);
    const quiet = sineWave(4800, 0.01);
    const wav = encodeWav([quiet, loud], { sampleRate: 48000, bitDepth: 24 });
    const analysis = analyzeDecodedWav(decodeWav(wav));
    expect(analysis.stereoBalanceDb).not.toBeNull();
    expect(Math.abs(analysis.stereoBalanceDb!)).toBeGreaterThan(6);
    expect(analysis.warnings.some((w) => w.includes('lopsided'))).toBe(true);
  });

  it('detects DC offset', () => {
    const offset = new Float32Array(4800).fill(0.2);
    const wav = encodeWav([offset], { sampleRate: 48000, bitDepth: 24 });
    const analysis = analyzeDecodedWav(decodeWav(wav));
    expect(Math.abs(analysis.dcOffset)).toBeGreaterThan(0.01);
    expect(analysis.warnings.some((w) => w.includes('DC offset'))).toBe(true);
  });

  it('always discloses that LUFS is approximate', () => {
    const wav = encodeWav([sineWave(1000, 0.3)], { sampleRate: 48000, bitDepth: 24 });
    const analysis = analyzeDecodedWav(decodeWav(wav));
    expect(analysis.notes.join(' ')).toMatch(/approximation/);
  });
});
