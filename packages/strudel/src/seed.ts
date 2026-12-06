/**
 * Reproducible randomness (spec §15, §21).
 *
 * Strudel's `withSeed` takes a *function* `(seed) => seed`, not a number:
 *
 *   withSeed(42, pat)        // silently breaks: patterns query empty
 *   withSeed(() => 42, pat)  // correct
 *
 * Passing a number does not throw — it yields a pattern that returns zero
 * events, which is a very quiet failure mode for an agent. This helper makes
 * the correct form the only form.
 */

import type { Pattern } from '@strudel/core';
import { withSeed as strudelWithSeed } from '@strudel/core';

/** Apply a numeric seed correctly, accepting a number or a generator. */
export function withSeed<T>(seed: number | (() => number), pattern: Pattern<T>): Pattern<T> {
  const seedFn = typeof seed === 'function' ? seed : () => seed;
  return strudelWithSeed(seedFn, pattern);
}

/**
 * Derive a stable per-track seed.
 *
 * Tracks that share a composition seed must not share a random stream,
 * otherwise muting one track silently changes another's randomness.
 */
export function deriveTrackSeed(compositionSeed: number, trackId: string): number {
  let h = 0x811c9dc5 ^ compositionSeed;
  for (let i = 0; i < trackId.length; i++) {
    h ^= trackId.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
