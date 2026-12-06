import { describe, expect, it } from 'vitest';
import { note, s, withSeed } from '@strudel/core';
import { queryRawEvents, classifyEvent, resolvePitch } from '../src/index.ts';

describe('queryRawEvents', () => {
  it('returns discrete events with absolute spans', () => {
    const events = queryRawEvents(note('c4 e4 g4 b4'), 0, 1);
    expect(events).toHaveLength(4);
    expect(events[0]!.startCycle).toBe(0);
    expect(events[0]!.durationCycles).toBe(0.25);
    expect(events[3]!.startCycle).toBe(0.75);
  });

  it('expands polyphony into separate events', () => {
    const events = queryRawEvents(note('[c4,e4,g4] [d4,f4,a4]'), 0, 1);
    expect(events).toHaveLength(6);
    expect(events.filter((e) => e.startCycle === 0)).toHaveLength(3);
  });

  it('skips rests', () => {
    const events = queryRawEvents(note('c2 ~ g2 ~'), 0, 1);
    expect(events.map((e) => e.value['note'])).toEqual(['c2', 'g2']);
  });

  it('does not re-trigger an event that started before the query window', () => {
    // A note lasting 4 cycles, queried only for cycle 2..3.
    // Spec §8.4: the clipped hap must not appear as a new event starting at 2.
    const events = queryRawEvents(note('c4').slow(4), 2, 3);
    expect(events).toHaveLength(0);

    // Querying the full span yields exactly one event with the true duration.
    const full = queryRawEvents(note('c4').slow(4), 0, 4);
    expect(full).toHaveLength(1);
    expect(full[0]!.startCycle).toBe(0);
    expect(full[0]!.durationCycles).toBe(4);
  });

  it('keeps the true whole span even when the visible part is clipped', () => {
    const events = queryRawEvents(note('c4').slow(4), 2, 3, { startsOnly: false });
    expect(events).toHaveLength(1);
    // The event starts at 0, not at the window start.
    expect(events[0]!.startCycle).toBe(0);
    expect(events[0]!.durationCycles).toBe(4);
  });

  it('produces deterministic output for a fixed seed', () => {
    // NOTE: Strudel's withSeed takes a *function* `(seed) => seed`, not a number.
    const pattern = () => withSeed(() => 42, s('bd*8').degradeBy(0.5));
    const a = queryRawEvents(pattern(), 0, 4).map((e) => e.startCycle);
    const b = queryRawEvents(pattern(), 0, 4).map((e) => e.startCycle);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
  });

  it('differs across different seeds', () => {
    const a = queryRawEvents(withSeed(() => 1, s('bd*8').degradeBy(0.5)), 0, 8).map(
      (e) => e.startCycle,
    );
    const b = queryRawEvents(withSeed(() => 2, s('bd*8').degradeBy(0.5)), 0, 8).map(
      (e) => e.startCycle,
    );
    expect(a.join(',')).not.toBe(b.join(','));
  });

  it('supports the .seed() chain form equivalently', () => {
    const a = queryRawEvents(s('bd*8').degradeBy(0.5).seed(42), 0, 4).map((e) => e.startCycle);
    const b = queryRawEvents(withSeed(() => 42, s('bd*8').degradeBy(0.5)), 0, 4).map(
      (e) => e.startCycle,
    );
    expect(a).toEqual(b);
  });

  it('supports Euclidean rhythms', () => {
    const events = queryRawEvents(s('bd(3,8)'), 0, 1);
    expect(events).toHaveLength(3);
  });
});

describe('classifyEvent', () => {
  it('classifies pitched events as notes', () => {
    expect(classifyEvent({ note: 'c4' })).toBe('note');
    expect(classifyEvent({ freq: 440 })).toBe('note');
  });

  it('classifies plain sound names as samples', () => {
    expect(classifyEvent({ s: 'bd' })).toBe('sample');
  });

  it('classifies a synth waveform name as a note', () => {
    expect(classifyEvent({ s: 'triangle', note: 'c4' })).toBe('note');
  });
});

describe('resolvePitch', () => {
  it('maps note names to MIDI numbers and frequencies', () => {
    const { pitch, frequency } = resolvePitch({ note: 'a4' });
    expect(pitch).toBe(69);
    expect(frequency).toBeCloseTo(440, 6);
  });

  it('maps numeric notes directly', () => {
    expect(resolvePitch({ note: 60 }).pitch).toBe(60);
  });

  it('passes through explicit frequencies', () => {
    expect(resolvePitch({ freq: 220 }).frequency).toBe(220);
  });

  it('handles sharps and flats', () => {
    expect(resolvePitch({ note: 'c#4' }).pitch).toBe(61);
  });
});
