import { describe, expect, it } from 'vitest';
import type { MusicEvent, RenderPlan } from '@musickit/core';
import { exportMidi, gainToVelocity, readMidiInfo, DEFAULT_PPQ } from '../src/commands/midi.ts';

function makeEvent(overrides: Partial<MusicEvent> & Pick<MusicEvent, 'trackId'>): MusicEvent {
  return {
    id: 'e',
    type: 'note',
    startCycle: 0,
    durationCycles: 1,
    startSeconds: 0,
    durationSeconds: 0.5,
    params: {},
    ...overrides,
  } as MusicEvent;
}

function makePlan(events: MusicEvent[], trackIds = ['lead']): RenderPlan {
  return {
    compositionId: 'midi-test',
    revision: 'abcdef',
    bpm: 120,
    timeSignature: { numerator: 4, denominator: 4 },
    bars: 4,
    durationSeconds: 8,
    tailSeconds: 1,
    tracks: trackIds.map((id) => ({
      id,
      name: id,
      type: 'instrument' as const,
      eventCount: events.filter((e) => e.trackId === id).length,
    })),
    assets: [],
    events,
  };
}

describe('gainToVelocity', () => {
  it('maps silence to velocity 1, never 0', () => {
    expect(gainToVelocity(0)).toBe(1);
    expect(gainToVelocity(-1)).toBe(1);
  });

  it('treats undefined gain as unity', () => {
    expect(gainToVelocity(undefined)).toBe(127);
  });

  it('maps unity gain to full velocity', () => {
    expect(gainToVelocity(1)).toBe(127);
  });

  it('clamps above unity', () => {
    expect(gainToVelocity(5)).toBe(127);
  });
});

describe('exportMidi', () => {
  it('writes a valid format-1 file', () => {
    const plan = makePlan([
      makeEvent({ trackId: 'lead', pitch: 60, startSeconds: 0, durationSeconds: 0.5 }),
      makeEvent({ trackId: 'lead', pitch: 64, startSeconds: 0.5, durationSeconds: 0.5 }),
    ]);

    const result = exportMidi(plan);
    const info = readMidiInfo(result.bytes);

    expect(info.format).toBe(1);
    expect(info.ppq).toBe(DEFAULT_PPQ);
    // 1 conductor track + 1 music track
    expect(info.trackCount).toBe(2);
    expect(result.noteCount).toBe(2);
  });

  it('converts seconds to ticks using the BPM', () => {
    // 120 BPM => 2 beats/s. At 960 PPQ that's 1920 ticks/s.
    const plan = makePlan([
      makeEvent({ trackId: 'lead', pitch: 60, startSeconds: 1, durationSeconds: 0.5 }),
    ]);
    const result = exportMidi(plan);
    // 1920 ticks encodes as the VLQ pair 0x8F 0x00 (15<<7 | 0).
    expect(result.bytes.includes(Buffer.from([0x8f, 0x00]))).toBe(true);
  });

  it('skips sample-only events that have no pitch', () => {
    const plan = makePlan([
      makeEvent({ trackId: 'lead', type: 'sample', pitch: undefined }),
      makeEvent({ trackId: 'lead', pitch: 60 }),
    ]);
    const result = exportMidi(plan);
    expect(result.noteCount).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.warnings.join(' ')).toMatch(/not exported/);
  });

  it('clamps zero-length notes to one tick', () => {
    const plan = makePlan([
      makeEvent({ trackId: 'lead', pitch: 60, durationSeconds: 0 }),
    ]);
    const result = exportMidi(plan);
    expect(result.noteCount).toBe(1);
    expect(result.bytes.length).toBeGreaterThan(14);
  });

  it('emits one music track per plan track', () => {
    const plan = makePlan(
      [
        makeEvent({ trackId: 'lead', pitch: 60 }),
        makeEvent({ trackId: 'bass', pitch: 36 }),
      ],
      ['lead', 'bass'],
    );
    const result = exportMidi(plan);
    expect(readMidiInfo(result.bytes).trackCount).toBe(3); // conductor + 2
  });

  it('rejects out-of-range pitches', () => {
    const plan = makePlan([makeEvent({ trackId: 'lead', pitch: 200 })]);
    const result = exportMidi(plan);
    expect(result.noteCount).toBe(0);
    expect(result.skipped).toBe(1);
  });

  it('warns when there are more than 16 tracks', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `t${i}`);
    const plan = makePlan(ids.map((id, i) => makeEvent({ trackId: id, pitch: 60 + i })), ids);
    const result = exportMidi(plan);
    expect(result.warnings.join(' ')).toMatch(/16 MIDI channels/);
  });
});
