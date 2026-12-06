import { describe, expect, it } from 'vitest';
import {
  CompositionValidationError,
  defineComposition,
  defineProject,
  defineSection,
  defineTrack,
  musicPattern,
} from '../src/index.ts';

const pat = musicPattern('test', {});

const baseTrack = { id: 'drums', name: 'Drums', type: 'sample' as const, pattern: pat };

describe('defineComposition', () => {
  it('accepts a minimal valid composition', () => {
    const c = defineComposition({
      id: 'demo',
      title: 'Demo',
      bpm: 120,
      timeSignature: { numerator: 4, denominator: 4 },
      bars: 8,
      tracks: [baseTrack],
    });
    expect(c.tracks).toHaveLength(1);
    expect(c.timeSignature).toEqual({ numerator: 4, denominator: 4 });
  });

  it('rejects an empty track list', () => {
    expect(() =>
      defineComposition({ id: 'x', title: 'X', bpm: 120, bars: 8, tracks: [] }),
    ).toThrow(CompositionValidationError);
  });

  it('rejects duplicate track ids', () => {
    expect(() =>
      defineComposition({
        id: 'x',
        title: 'X',
        bpm: 120,
        bars: 8,
        tracks: [baseTrack, { ...baseTrack, name: 'Drums 2' }],
      }),
    ).toThrow(/duplicate track id "drums"/);
  });

  it('rejects a section that runs past the end of the composition', () => {
    expect(() =>
      defineComposition({
        id: 'x',
        title: 'X',
        bpm: 120,
        bars: 8,
        tracks: [baseTrack],
        sections: [{ id: 'intro', name: 'Intro', startBar: 4, bars: 8 }],
      }),
    ).toThrow(/ends at bar 12/);
  });

  it('rejects overlapping sections', () => {
    expect(() =>
      defineComposition({
        id: 'x',
        title: 'X',
        bpm: 120,
        bars: 16,
        tracks: [baseTrack],
        sections: [
          { id: 'a', name: 'A', startBar: 0, bars: 8 },
          { id: 'b', name: 'B', startBar: 4, bars: 8 },
        ],
      }),
    ).toThrow(/overlapping/);
  });

  it('rejects invalid pan ranges', () => {
    expect(() => defineTrack({ ...baseTrack, pan: 2 })).toThrow(CompositionValidationError);
  });

  it('rejects ids containing spaces', () => {
    expect(() =>
      defineComposition({ id: 'my song', title: 'X', bpm: 120, bars: 8, tracks: [baseTrack] }),
    ).toThrow(CompositionValidationError);
  });
});

describe('defineProject', () => {
  const comp = {
    id: 'a',
    title: 'A',
    bpm: 120,
    bars: 8,
    tracks: [baseTrack],
  };

  it('accepts multiple compositions', () => {
    const p = defineProject({ compositions: [comp, { ...comp, id: 'b', title: 'B' }] });
    expect(p.compositions).toHaveLength(2);
  });

  it('rejects duplicate composition ids', () => {
    expect(() => defineProject({ compositions: [comp, comp] })).toThrow(
      /duplicate composition id "a"/,
    );
  });
});

describe('defineSection', () => {
  it('validates section metadata', () => {
    expect(defineSection({ id: 'intro', name: 'Intro', startBar: 0, bars: 8 }).bars).toBe(8);
    expect(() => defineSection({ id: 'bad', name: 'Bad', startBar: -1, bars: 8 })).toThrow();
  });
});
