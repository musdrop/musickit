/**
 * Type declarations for @strudel/core and @strudel/mini.
 *
 * Strudel 1.3.0 ships no types. These declarations cover the surface MusicKit
 * actually uses, derived from observed behaviour (see docs/phase-0-validation.md),
 * not from upstream source. They are intentionally narrow: adding a parameter
 * here is a deliberate act, not automatic.
 */

declare module '@strudel/core' {
  /** Exact rational time. `valueOf()` yields a number. */
  export interface Fraction {
    valueOf(): number;
    readonly numerator?: number;
    readonly denominator?: number;
  }

  export interface TimeSpan {
    readonly begin: Fraction;
    readonly end: Fraction;
  }

  export interface Hap<T = Record<string, unknown>> {
    /**
     * The event's true extent across cycles.
     * `null` for continuous control signals — those are NOT triggerable events.
     */
    readonly whole: TimeSpan | null;
    /** The portion visible inside the query window. May be clipped. */
    readonly part: TimeSpan;
    readonly value: T;
    readonly context?: unknown;
    hasOnset(): boolean;
  }

  export type HapValue = Record<string, unknown>;

  export interface Pattern<T = HapValue> {
    /**
     * Query the pattern over `[begin, end)` in cycles.
     *
     * Events already in progress are returned with a clipped `part` but their
     * original `whole` — do not treat `part.begin` as the event start.
     */
    queryArc(begin: number, end: number): Hap<T>[];

    // Chainable parameter setters (Strudel's "control" surface).
    s(value: string | Pattern<unknown>): Pattern<T>;
    sound(value: string | Pattern<unknown>): Pattern<T>;
    note(value: string | number | Pattern<unknown>): Pattern<T>;
    n(value: number | string | Pattern<unknown>): Pattern<T>;
    gain(value: number | Pattern<unknown>): Pattern<T>;
    pan(value: number | Pattern<unknown>): Pattern<T>;
    velocity(value: number | Pattern<unknown>): Pattern<T>;

    slow(factor: number): Pattern<T>;
    fast(factor: number): Pattern<T>;
    degrade(): Pattern<T>;
    degradeBy(amount: number): Pattern<T>;
    sometimesBy(amount: number, fn: (p: Pattern<T>) => Pattern<T>): Pattern<T>;
    seed(seed: number): Pattern<T>;

    /**
     * Gate this pattern by a per-bar 0/1 mask.
     * `note('c4').mask('<0 0 1 1>')` sounds in bars 2 and 3 only.
     */
    mask(mask: string | Pattern<unknown>): Pattern<T>;

    lpf(value: number | Pattern<unknown>): Pattern<T>;
    hpf(value: number | Pattern<unknown>): Pattern<T>;
    delay(value: number | Pattern<unknown>): Pattern<T>;
    delaytime(value: number | Pattern<unknown>): Pattern<T>;
    room(value: number | Pattern<unknown>): Pattern<T>;
    roomsize(value: number | Pattern<unknown>): Pattern<T>;
    sustain(value: number | Pattern<unknown>): Pattern<T>;
    release(value: number | Pattern<unknown>): Pattern<T>;
    attack(value: number | Pattern<unknown>): Pattern<T>;
    decay(value: number | Pattern<unknown>): Pattern<T>;
    speed(value: number | Pattern<unknown>): Pattern<T>;

    [key: string]: unknown;
  }

  /**
   * Install the mini-notation string parser.
   *
   * REQUIRED before any string pattern works. Without it, `note("c4 e4")` is an
   * opaque literal, not a parsed pattern.
   */
  export function setStringParser(parser: (strings: readonly string[], ...args: unknown[]) => Pattern): void;

  export function note(value: string | number | Pattern): Pattern;
  export function s(value: string | Pattern): Pattern;
  export function sound(value: string | Pattern): Pattern;
  export function n(value: number | string | Pattern): Pattern;
  export function stack(...patterns: Pattern[]): Pattern;
  export function cat(...patterns: Pattern[]): Pattern;
  export function slowcat(...patterns: (Pattern | (() => Pattern))[]): Pattern;
  export function silence(): Pattern;
  export function pure<T>(value: T): Pattern<T>;
  /**
   * Sequence patterns for a number of bars each.
   *
   * Called with FLAT arguments — `arrange([8, patA, 4, patB])` — not with an
   * array of tuples. Each pair is `[bars, pattern]`.
   *
   * WARNING: if any segment is a rest (`s('~')`, `silence`), the WHOLE pattern
   * returns zero events. Use `.mask()` to gate sections instead.
   */
  export function arrange(parts: ReadonlyArray<number | Pattern | (() => Pattern)>): Pattern;
  export function seq(...patterns: Pattern[]): Pattern;
  export function sequence(...patterns: Pattern[]): Pattern;
  export function rand(): Pattern<number>;
  export function irand(max: number): Pattern<number>;
  export function choose(...values: unknown[]): Pattern<unknown>;
  export function euclid(steps: number, pulses: number): Pattern;
  export function signal(fn: (time: number) => number): Pattern<number>;

  /**
   * Apply a seed. IMPORTANT: the first argument is a FUNCTION `(seed) => seed`,
   * not a number. Passing a number silently yields an empty pattern.
   */
  export function withSeed<T>(seed: number | ((oldSeed?: number) => number), pattern: Pattern<T>): Pattern<T>;

  export function noteToMidi(note: string): number;
  export function midiToFreq(midi: number): number;
  export function getFrequency(note: string): number;
  export function isNote(value: string): boolean;
  export function valueToMidi(value: HapValue): number | undefined;
  export function getPlayableNoteValue(hap: Hap): string | number;
  export function isPattern(value: unknown): value is Pattern;
}

declare module '@strudel/mini' {
  import type { Pattern } from '@strudel/core';
  export function mini(strings: readonly string[], ...args: unknown[]): Pattern;
  export function miniAllStrings(): void;
  export function parse(code: string): unknown;
}
