/**
 * Strudel → MusicKit adapter.
 *
 * This is the ONLY module allowed to know about Strudel's `Pattern`, `Hap` and
 * `TimeSpan` types (spec §3). Everything downstream consumes plain numbers.
 */

import type { Hap, Pattern as StrudelPattern } from '@strudel/core';
import { isNote, noteToMidi, getFrequency } from '@strudel/core';
import type { MusicEvent, MusicEventType } from '@musickit/core';
import { initStrudel } from './init.ts';

initStrudel();

/** A raw Strudel hap converted to plain data, preserving the full span. */
export interface RawEvent {
  /** Absolute cycle where the event actually starts. */
  readonly startCycle: number;
  /** Full event length in cycles, from `whole`, not the query window. */
  readonly durationCycles: number;
  readonly value: Readonly<Record<string, unknown>>;
}

export interface QueryOptions {
  /** Only return events whose *start* falls in `[startCycle, endCycle)`. */
  readonly startsOnly?: boolean;
}

function toNumber(fraction: unknown): number {
  // Strudel's Fraction has valueOf() -> number. Plain numbers pass through.
  if (typeof fraction === 'number') return fraction;
  return Number(fraction as { valueOf(): number });
}

/**
 * Query a pattern for the given cycle (bar) range.
 *
 * IMPORTANT (spec §8.4): a query window returns *clipped* haps for events that
 * began earlier — `whole` keeps the true span while `part` is the visible slice.
 * We always derive timing from `whole`, so a long note queried mid-span is
 * reported with its real start, never re-triggered at the window edge.
 */
export function queryRawEvents(
  pattern: StrudelPattern,
  startCycle: number,
  endCycle: number,
  options: QueryOptions = {},
): RawEvent[] {
  const haps = pattern.queryArc(startCycle, endCycle) as Hap[];
  const events: RawEvent[] = [];

  for (const hap of haps) {
    // Haps without a `whole` are continuous control signals, not discrete
    // events. They cannot be represented as triggerable events.
    if (!hap.whole) continue;

    const start = toNumber(hap.whole.begin);
    const end = toNumber(hap.whole.end);
    const duration = end - start;
    if (duration <= 0) continue;

    if (options.startsOnly !== false && (start < startCycle || start >= endCycle)) {
      continue;
    }

    events.push({
      startCycle: start,
      durationCycles: duration,
      value: (hap.value ?? {}) as Record<string, unknown>,
    });
  }

  // Deterministic ordering: by start, then by pitch/name for stable output.
  events.sort((a, b) => {
    if (a.startCycle !== b.startCycle) return a.startCycle - b.startCycle;
    return String(a.value['note'] ?? a.value['s'] ?? '').localeCompare(
      String(b.value['note'] ?? b.value['s'] ?? ''),
    );
  });

  return events;
}

/** Classify a hap value into MusicKit's coarse event taxonomy. */
export function classifyEvent(value: Record<string, unknown>): MusicEventType {
  if (value['note'] !== undefined || value['n'] !== undefined || value['freq'] !== undefined) {
    return 'note';
  }
  if (value['s'] !== undefined || value['sound'] !== undefined) {
    // A sound that is really a synth voice AND has no pitch is a sample hit.
    return isNote(String(value['s'])) ? 'note' : 'sample';
  }
  if (value['control'] !== undefined) return 'control';
  return 'sample';
}

/** Convert a Strudel note name (e.g. `"c4"`, `"a#3"`) to a MIDI number. */
export function noteNameToMidi(note: string): number | undefined {
  try {
    const midi = noteToMidi(note);
    return Number.isFinite(midi) ? midi : undefined;
  } catch {
    return undefined;
  }
}

/** Convert a note name to frequency in Hz. */
export function noteNameToFrequency(note: string): number | undefined {
  try {
    const hz = getFrequency(note);
    return Number.isFinite(hz) ? hz : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolve pitch information from a hap value.
 *
 * Strudel permits several pitch representations (`note`, `n`, `freq`). We
 * return all that are available rather than guessing.
 */
export function resolvePitch(value: Record<string, unknown>): {
  pitch?: number;
  frequency?: number;
} {
  const result: { pitch?: number; frequency?: number } = {};

  if (typeof value['freq'] === 'number') {
    result.frequency = value['freq'];
    return result;
  }

  const noteValue = value['note'];
  if (typeof noteValue === 'number') {
    result.pitch = noteValue;
    result.frequency = 440 * 2 ** ((noteValue - 69) / 12);
    return result;
  }
  if (typeof noteValue === 'string') {
    const midi = noteNameToMidi(noteValue);
    if (midi !== undefined) {
      result.pitch = midi;
      result.frequency = noteNameToFrequency(noteValue);
    }
    return result;
  }

  // `n` is a scale degree; without a scale it maps directly to semitones.
  const nValue = value['n'];
  if (typeof nValue === 'number' && value['scale'] === undefined) {
    result.frequency = 440 * 2 ** ((nValue - 69) / 12);
  }

  return result;
}
