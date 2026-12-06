import { describe, expect, it } from 'vitest';
import { s, withSeed as rawStrudelWithSeed } from '@strudel/core';
import { deriveTrackSeed, withSeed } from '../src/index.ts';

describe('withSeed', () => {
  it('accepts a plain number', () => {
    const pat = withSeed(42, s('bd*8').degradeBy(0.5));
    expect(pat.queryArc(0, 4).length).toBeGreaterThan(0);
  });

  it('accepts a seed generator', () => {
    const pat = withSeed(() => 42, s('bd*8').degradeBy(0.5));
    expect(pat.queryArc(0, 4).length).toBeGreaterThan(0);
  });

  it('is reproducible for the same seed', () => {
    const a = withSeed(7, s('bd*8').degradeBy(0.5)).queryArc(0, 4).length;
    const b = withSeed(7, s('bd*8').degradeBy(0.5)).queryArc(0, 4).length;
    expect(a).toBe(b);
  });

  it('documents the silent-failure trap of passing a bare number to Strudel', () => {
    // This is what happens if you bypass our wrapper: zero events, no error,
    // just a `[query] error: t is not a function` on stderr.
    const broken = rawStrudelWithSeed(42 as never, s('bd*8'));
    expect(broken.queryArc(0, 4)).toHaveLength(0);
  });
});

describe('deriveTrackSeed', () => {
  it('gives different tracks different seeds', () => {
    expect(deriveTrackSeed(42, 'drums')).not.toBe(deriveTrackSeed(42, 'bass'));
  });

  it('is stable across calls', () => {
    expect(deriveTrackSeed(42, 'drums')).toBe(deriveTrackSeed(42, 'drums'));
  });

  it('returns an unsigned 32-bit integer', () => {
    const seed = deriveTrackSeed(12345, 'piano');
    expect(Number.isInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(seed).toBeLessThan(2 ** 32);
  });
});
