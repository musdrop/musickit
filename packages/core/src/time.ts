/**
 * Time units.
 *
 * MusicKit uses exactly one canonical time mapping (spec §7.5):
 *
 * - one Strudel cycle === one bar
 * - bar indices are 0-based internally, 1-based in the UI
 * - the first version is fixed BPM and 4/4
 * - durations use exact fractions internally, seconds only at the edges
 */

/** A bar index. 0-based. */
export type Bar = number;

/** A musical cycle. Identical to a bar in the first version. */
export type Cycle = number;

export interface TimeSignature {
  readonly numerator: number;
  readonly denominator: number;
}

export const DEFAULT_TIME_SIGNATURE: TimeSignature = { numerator: 4, denominator: 4 };

/** Beats in one bar, e.g. 4 for 4/4, 6 for 6/8 (expressed in quarter notes). */
export function beatsPerBar(sig: TimeSignature): number {
  return sig.numerator * (4 / sig.denominator);
}

/** Seconds occupied by a single bar at a given tempo. */
export function secondsPerBar(bpm: number, sig: TimeSignature = DEFAULT_TIME_SIGNATURE): number {
  if (!Number.isFinite(bpm) || bpm <= 0) {
    throw new RangeError(`bpm must be a positive finite number, received ${bpm}`);
  }
  return (60 / bpm) * beatsPerBar(sig);
}

/** Convert a cycle position to absolute seconds. */
export function cycleToSeconds(cycle: Cycle, secondsPerCycle: number): number {
  return cycle * secondsPerCycle;
}

/** Convert absolute seconds to a (fractional) cycle position. */
export function secondsToCycle(seconds: number, secondsPerCycle: number): Cycle {
  if (!Number.isFinite(secondsPerCycle) || secondsPerCycle <= 0) {
    throw new RangeError(`secondsPerCycle must be positive, received ${secondsPerCycle}`);
  }
  return seconds / secondsPerCycle;
}

/** Total musical duration of a composition, excluding effect tail. */
export function compositionDurationSeconds(
  bars: number,
  bpm: number,
  sig: TimeSignature = DEFAULT_TIME_SIGNATURE,
): number {
  return bars * secondsPerBar(bpm, sig);
}

/**
 * Convert a 0-based bar range into seconds.
 * Ranges are half-open: `[fromBar, toBar)`.
 */
export function barRangeToSeconds(
  fromBar: Bar,
  toBar: Bar,
  bpm: number,
  sig: TimeSignature = DEFAULT_TIME_SIGNATURE,
): { startSeconds: number; endSeconds: number } {
  const spb = secondsPerBar(bpm, sig);
  return { startSeconds: fromBar * spb, endSeconds: toBar * spb };
}

/** UI helper: 0-based index to a 1-based bar label. */
export function displayBar(bar: Bar): number {
  return bar + 1;
}

/** Round to a fixed number of decimals without accumulating float drift. */
export function roundSeconds(seconds: number, decimals = 6): number {
  const f = 10 ** decimals;
  return Math.round(seconds * f) / f;
}
