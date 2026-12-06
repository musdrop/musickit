import { describe, expect, it } from 'vitest';
import { note, s, slowcat, silence, stack, arrange } from '@strudel/core';
import { queryRawEvents } from '../src/index.js';

/**
 * These tests pin down Strudel behaviours that repeatedly caused silent tracks
 * during development. Each one corresponds to a documented trap in
 * skills/musickit/references/arrangement.md.
 */

const countsPerBar = (pattern: unknown, bars: number): number[] => {
  const out: number[] = [];
  for (let bar = 0; bar < bars; bar++) {
    out.push(queryRawEvents(pattern as never, bar, bar + 1).length);
  }
  return out;
};

describe('arrange silence trap', () => {
  it('drops EVERY bar when a segment is a rest', () => {
    // Documented trap: one rest segment silences the whole pattern.
    const pattern = arrange([8, s('~'), 4, note('c5 e5'), 4, s('~')]);
    const counts = countsPerBar(pattern, 16);
    expect(counts.every((c) => c === 0)).toBe(true);
  });

  it('drops everything when using silence()', () => {
    const pattern = arrange([8, silence, 8, note('c5')]);
    expect(countsPerBar(pattern, 16).every((c) => c === 0)).toBe(true);
  });

  it('works normally when every segment plays', () => {
    const pattern = arrange([8, note('c4 e4'), 8, note('d4 f4')]);
    const counts = countsPerBar(pattern, 16);
    expect(counts.every((c) => c > 0)).toBe(true);
  });
});

describe('mask as the reliable gate', () => {
  it('silences bars whose mask value is 0', () => {
    const pattern = note('g4 e4 c5 ~').mask('<0 0 1 1>');
    const counts = countsPerBar(pattern, 4);
    expect(counts).toEqual([0, 0, 3, 3]);
  });
  it('gates exactly the requested section over 16 bars', () => {
    const pattern = note('g4 e4 c5 ~').mask('<0 0 0 0 0 0 0 0 1 1 1 1 0 0 0 0>');
    const counts = countsPerBar(pattern, 16);
    expect(counts.slice(0, 8)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(counts.slice(8, 12)).toEqual([3, 3, 3, 3]);
    expect(counts.slice(12)).toEqual([0, 0, 0, 0]);
  });

  it('combines with stack so voices gate independently', () => {
    const pattern = stack(
      note('c2').mask('<0 1 1 1>'),
      note('hh*4').mask('<0 0 1 1>'),
    );
    const counts = countsPerBar(pattern, 4);
    // bar 0: neither; bar 1: bass only (1); bars 2-3: bass + 4 hats (5).
    expect(counts).toEqual([0, 1, 5, 5]);
  });
});

describe('slowcat as an arrange alternative', () => {
  it('honours explicit silence segments', () => {
    const pattern = slowcat(note('c4 e4'), note('d4 f4'), silence, silence);
    const counts = countsPerBar(pattern, 4);
    expect(counts).toEqual([2, 2, 0, 0]);
  });
});
