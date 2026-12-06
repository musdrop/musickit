/**
 * Symbolic analysis of a Render Plan (spec §14.1).
 *
 * Works on event data alone: no audio is rendered, so this is cheap enough for
 * an agent to call after every edit.
 */

import type { RenderPlan } from '@musickit/core';

export interface TrackAnalysis {
  readonly trackId: string;
  readonly eventCount: number;
  readonly noteCount: number;
  readonly sampleCount: number;
  readonly pitchRange: readonly [number, number] | null;
  readonly uniquePitches: number;
  readonly meanPitch: number | null;
  /** Events per bar, averaged over the composition. */
  readonly eventsPerBar: number;
  readonly firstEventBar: number | null;
  readonly lastEventBar: number | null;
  /** Fraction of bars that contain at least one event. */
  readonly barCoverage: number;
}

export interface SymbolicAnalysis {
  readonly compositionId: string;
  readonly revision: string;
  readonly bars: number;
  readonly durationSeconds: number;
  readonly totalEvents: number;
  readonly eventsPerBar: number;
  readonly tracks: readonly TrackAnalysis[];
  /** Bars where no track produced any event. */
  readonly silentBars: readonly number[];
  /** Pitch histogram across all pitched events, keyed by MIDI number. */
  readonly pitchHistogram: Readonly<Record<number, number>>;
  /** Per-bar event counts across all tracks. */
  readonly densityByBar: readonly number[];
}

export function analyzeSymbolic(plan: RenderPlan): SymbolicAnalysis {
  const bars = plan.bars;
  const densityByBar: number[] = new Array(bars).fill(0);

  for (const event of plan.events) {
    const bar = Math.floor(event.startCycle);
    if (bar >= 0 && bar < bars) densityByBar[bar]! += 1;
  }

  const pitchHistogram: Record<number, number> = {};
  for (const event of plan.events) {
    if (typeof event.pitch === 'number') {
      pitchHistogram[event.pitch] = (pitchHistogram[event.pitch] ?? 0) + 1;
    }
  }

  const tracks: TrackAnalysis[] = plan.tracks.map((track) => {
    const events = plan.events.filter((e) => e.trackId === track.id);
    const pitches = events
      .map((e) => e.pitch)
      .filter((p): p is number => typeof p === 'number');
    const barsWithEvents = new Set(events.map((e) => Math.floor(e.startCycle)));

    return {
      trackId: track.id,
      eventCount: events.length,
      noteCount: events.filter((e) => e.type === 'note').length,
      sampleCount: events.filter((e) => e.type === 'sample').length,
      pitchRange:
        pitches.length > 0 ? ([Math.min(...pitches), Math.max(...pitches)] as const) : null,
      uniquePitches: new Set(pitches).size,
      meanPitch:
        pitches.length > 0
          ? Math.round((pitches.reduce((a, b) => a + b, 0) / pitches.length) * 100) / 100
          : null,
      eventsPerBar: bars > 0 ? round(events.length / bars, 3) : 0,
      firstEventBar:
        events.length > 0 ? Math.min(...events.map((e) => e.startCycle)) : null,
      lastEventBar:
        events.length > 0 ? Math.max(...events.map((e) => e.startCycle)) : null,
      barCoverage: bars > 0 ? round(barsWithEvents.size / bars, 3) : 0,
    };
  });

  const silentBars = densityByBar
    .map((count, bar) => (count === 0 ? bar : -1))
    .filter((bar) => bar >= 0);

  return {
    compositionId: plan.compositionId,
    revision: plan.revision,
    bars,
    durationSeconds: plan.durationSeconds,
    totalEvents: plan.events.length,
    eventsPerBar: bars > 0 ? round(plan.events.length / bars, 3) : 0,
    tracks,
    silentBars,
    pitchHistogram,
    densityByBar,
  };
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}
