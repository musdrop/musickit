/**
 * Engine-agnostic pattern helpers and gain utilities.
 */

import type { MusicPattern } from './types.ts';

/** Wrap an engine-native pattern value into the MusicKit pattern handle. */
export function musicPattern(engine: string, value: unknown): MusicPattern {
  return Object.freeze({ engine, value });
}

/** Extract the engine-native value, or throw with a helpful message. */
export function unwrapPattern<T = unknown>(pattern: MusicPattern, expectedEngine?: string): T {
  if (expectedEngine && pattern.engine !== expectedEngine) {
    throw new TypeError(
      `expected a "${expectedEngine}" pattern but received "${pattern.engine}"; ` +
        `import patterns from the matching adapter package`,
    );
  }
  return pattern.value as T;
}

/** Decibels to a linear amplitude multiplier. */
export function dbToGain(db: number): number {
  return db <= -96 ? 0 : 10 ** (db / 20);
}

/** Linear amplitude to decibels. Returns -Infinity for silence. */
export function gainToDb(gain: number): number {
  return gain <= 0 ? -Infinity : 20 * Math.log10(gain);
}

/** Clamp a stereo pan value to the legal range. */
export function clampPan(pan: number): number {
  return Math.min(1, Math.max(-1, pan));
}
