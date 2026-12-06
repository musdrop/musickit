import { describe, expect, it } from 'vitest';
import { note, s } from '@strudel/core';
import { defineComposition } from '@musickit/core';
import { compileComposition, strudelPattern } from '@musickit/strudel';
import { renderPlan, peakOf, isSilent } from '../src/render.ts';

/**
 * End-to-end: composition -> render plan -> real offline audio.
 *
 * NOTE: superdough permits exactly one AudioContext per process, so this file
 * intentionally contains a SINGLE render assertion. Additional renders live in
 * separate test files / processes.
 */
describe('renderPlan (end-to-end)', () => {
  it('renders a multi-track composition to audible audio', async () => {
    const composition = defineComposition({
      id: 'e2e-render',
      title: 'E2E Render',
      bpm: 120,
      bars: 2,
      tracks: [
        {
          id: 'lead',
          name: 'Lead',
          type: 'instrument',
          pattern: strudelPattern(note('c4 e4 g4 b4').s('triangle')),
        },
        {
          id: 'bass',
          name: 'Bass',
          type: 'instrument',
          pattern: strudelPattern(note('c2 ~ g2 ~').s('sawtooth').lpf(600)),
        },
      ],
    });

    const { plan, diagnostics } = compileComposition(composition);
    expect(diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
    expect(plan!.events.length).toBeGreaterThan(8);

    const rendered = await renderPlan(plan!, { sampleRate: 48000 });

    expect(rendered.sampleRate).toBe(48000);
    expect(rendered.channels).toBe(2);
    // 2 bars at 120 BPM = 4 s, plus 2 s tail.
    expect(rendered.durationSeconds).toBeCloseTo(6, 1);
    expect(rendered.eventsScheduled).toBe(plan!.events.length);

    const peak = peakOf(rendered.buffer);
    expect(peak).toBeGreaterThan(0.01);
    expect(peak).toBeLessThanOrEqual(1);
    expect(isSilent(rendered.buffer)).toBe(false);
  }, 60_000);
});
