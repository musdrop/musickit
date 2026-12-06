import { describe, expect, it } from 'vitest';
import {
  compositionDurationSeconds,
  dbToGain,
  displayBar,
  secondsPerBar,
  secondsToCycle,
} from '../src/index.ts';

describe('time units', () => {
  it('treats one bar as one cycle at 96 BPM in 4/4', () => {
    // 96 BPM, 4/4 => 2.5 s per bar
    expect(secondsPerBar(96)).toBeCloseTo(2.5, 10);
  });

  it('computes the spec example: 96 BPM, 64 bars = 160 s', () => {
    expect(compositionDurationSeconds(64, 96)).toBeCloseTo(160, 10);
  });

  it('handles 6/8 time signatures', () => {
    // 6/8 => 3 quarter-note beats per bar
    expect(secondsPerBar(120, { numerator: 6, denominator: 8 })).toBeCloseTo(1.5, 10);
  });

  it('rejects non-positive tempo', () => {
    expect(() => secondsPerBar(0)).toThrow(RangeError);
    expect(() => secondsPerBar(Number.NaN)).toThrow(RangeError);
  });

  it('round-trips seconds and cycles', () => {
    const spc = secondsPerBar(96);
    expect(secondsToCycle(spc * 12, spc)).toBeCloseTo(12, 10);
  });

  it('converts 0-based bar indices to 1-based display numbers', () => {
    expect(displayBar(0)).toBe(1);
    expect(displayBar(63)).toBe(64);
  });
});

describe('gain helpers', () => {
  it('converts decibels to linear gain', () => {
    expect(dbToGain(0)).toBeCloseTo(1, 10);
    expect(dbToGain(-6)).toBeCloseTo(0.5011872, 6);
    expect(dbToGain(-96)).toBe(0);
  });
});
