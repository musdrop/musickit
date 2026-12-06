import { describe, expect, it } from 'vitest';
import { note, s } from '@strudel/core';
import { defineComposition } from '@musickit/core';
import { compileComposition, strudelPattern } from '../src/index.ts';

function makeComposition(overrides: Record<string, unknown> = {}) {
  return defineComposition({
    id: 'test-song',
    title: 'Test Song',
    bpm: 96,
    timeSignature: { numerator: 4, denominator: 4 },
    bars: 4,
    tracks: [
      {
        id: 'drums',
        name: 'Drums',
        type: 'sample',
        pattern: strudelPattern(s('bd hh sd hh')),
      },
      {
        id: 'bass',
        name: 'Bass',
        type: 'instrument',
        pattern: strudelPattern(note('c2 ~ g2 ~').s('triangle')),
      },
    ],
    ...overrides,
  } as never);
}

describe('compileComposition', () => {
  it('produces a render plan with per-track event counts', () => {
    const { plan, diagnostics } = compileComposition(makeComposition());
    expect(diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
    expect(plan).toBeDefined();

    const drums = plan!.tracks.find((t) => t.id === 'drums')!;
    const bass = plan!.tracks.find((t) => t.id === 'bass')!;
    // 4 events per bar * 4 bars
    expect(drums.eventCount).toBe(16);
    // 2 events per bar * 4 bars
    expect(bass.eventCount).toBe(8);
  });

  it('computes the musical duration from bars and tempo', () => {
    const { plan } = compileComposition(makeComposition());
    // 96 BPM, 4 bars => 4 * 2.5 s = 10 s
    expect(plan!.durationSeconds).toBeCloseTo(10, 6);
    expect(plan!.tailSeconds).toBe(2);
  });

  it('converts cycles to seconds using the bar tempo', () => {
    const { plan } = compileComposition(makeComposition());
    const firstBeat = plan!.events.find((e) => e.trackId === 'drums')!;
    expect(firstBeat.startSeconds).toBe(0);
    expect(firstBeat.durationSeconds).toBeCloseTo(0.625, 6); // 2.5 s / 4
  });

  it('preserves track identity rather than inferring it from instruments', () => {
    const { plan } = compileComposition(makeComposition());
    const trackIds = new Set(plan!.events.map((e) => e.trackId));
    expect(trackIds).toEqual(new Set(['drums', 'bass']));
  });

  it('records sample ids and MIDI pitches', () => {
    const { plan } = compileComposition(makeComposition());
    const kick = plan!.events.find((e) => e.trackId === 'drums')!;
    expect(kick.sampleId).toBe('bd');
    expect(kick.type).toBe('sample');

    const bass = plan!.events.find((e) => e.trackId === 'bass')!;
    expect(bass.pitch).toBe(36); // c2
    expect(bass.frequency).toBeGreaterThan(60);
  });

  it('applies track gain in decibels to events', () => {
    const comp = defineComposition({
      id: 'gain-test',
      title: 'Gain',
      bpm: 120,
      bars: 1,
      tracks: [
        {
          id: 't',
          name: 'T',
          type: 'instrument',
          gainDb: -6,
          pattern: strudelPattern(note('c4').gain(0.5)),
        },
      ],
    });
    const { plan } = compileComposition(comp);
    expect(plan!.events[0]!.gain).toBeCloseTo(0.5 * 0.5011872, 5);
  });

  it('applies track gain even when the pattern sets no gain', () => {
    // Regression: tracks without an explicit `.gain()` used to ignore gainDb
    // entirely, making the mixer level appear broken.
    const comp = defineComposition({
      id: 'gain-only',
      title: 'Gain Only',
      bpm: 120,
      bars: 1,
      tracks: [
        {
          id: 't',
          name: 'T',
          type: 'instrument',
          gainDb: -12,
          pattern: strudelPattern(note('c4')),
        },
      ],
    });
    const { plan } = compileComposition(comp);
    // -12 dB => 0.2511886 linear
    expect(plan!.events[0]!.gain).toBeCloseTo(0.2511886, 5);
  });

  it('defaults to unity gain when neither track nor pattern set it', () => {
    const comp = defineComposition({
      id: 'unity',
      title: 'Unity',
      bpm: 120,
      bars: 1,
      tracks: [
        { id: 't', name: 'T', type: 'instrument', pattern: strudelPattern(note('c4')) },
      ],
    });
    const { plan } = compileComposition(comp);
    expect(plan!.events[0]!.gain).toBeCloseTo(1, 6);
  });

  it('is deterministic for the same composition', () => {
    const a = compileComposition(makeComposition()).plan!;
    const b = compileComposition(makeComposition()).plan!;
    expect(a.revision).toBe(b.revision);
    expect(a.events.length).toBe(b.events.length);
  });

  it('changes the revision when musical parameters change', () => {
    const a = compileComposition(makeComposition()).plan!;
    const b = compileComposition(makeComposition({ bpm: 120 })).plan!;
    expect(a.revision).not.toBe(b.revision);
  });

  it('warns about an empty track without failing the build', () => {
    const comp = defineComposition({
      id: 'empty',
      title: 'Empty',
      bpm: 120,
      bars: 2,
      tracks: [
        { id: 'silent', name: 'Silent', type: 'sample', pattern: strudelPattern(s('~')) },
      ],
    });
    const { plan, diagnostics } = compileComposition(comp);
    expect(diagnostics.some((d) => d.code === 'TRACK_EMPTY')).toBe(true);
    expect(plan).toBeDefined();
  });

  it('reports a diagnostic instead of throwing for a foreign engine', () => {
    const comp = defineComposition({
      id: 'foreign',
      title: 'Foreign',
      bpm: 120,
      bars: 1,
      tracks: [
        {
          id: 'x',
          name: 'X',
          type: 'instrument',
          pattern: { engine: 'other', value: {} },
        },
      ],
    });
    const { plan, diagnostics } = compileComposition(comp);
    expect(diagnostics.some((d) => d.code === 'TRACK_PATTERN_FAILED')).toBe(true);
    expect(plan).toBeDefined();
  });

  it('does not re-trigger sustained notes across bar boundaries', () => {
    // One note held for all 4 bars must be a single event, not 4.
    const comp = defineComposition({
      id: 'sustain',
      title: 'Sustain',
      bpm: 120,
      bars: 4,
      tracks: [
        { id: 'pad', name: 'Pad', type: 'instrument', pattern: strudelPattern(note('c4').slow(4)) },
      ],
    });
    const { plan } = compileComposition(comp);
    const events = plan!.events.filter((e) => e.trackId === 'pad');
    expect(events).toHaveLength(1);
    expect(events[0]!.durationCycles).toBe(4);
  });
});
