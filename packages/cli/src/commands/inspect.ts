/**
 * `musickit inspect` / `events` — structured views for agents (spec §13.3/§13.4).
 *
 * Bar indices in the CLI are 0-based, half-open `[from, to)`.
 * Users see 1-based numbers in the Studio; the CLI stays 0-based to match the
 * source code and avoid ambiguity.
 */

import { secondsPerBar } from '@musickit/core';
import { compileComposition } from '@musickit/strudel';
import type { WorksSnapshot } from '../project.ts';
import { describeCapabilities, selectComposition, workDirOf } from '../project.ts';
import { CliError, ErrorType } from '../output.ts';

export interface InspectReport {
  readonly id: string;
  readonly title: string;
  readonly bpm: number;
  readonly timeSignature: readonly [number, number];
  readonly bars: number;
  readonly durationSeconds: number;
  readonly revision: string;
  readonly totalEvents: number;
  readonly sections: ReadonlyArray<{
    id: string;
    name: string;
    startBar: number;
    bars: number;
    endBar: number;
  }>;
  readonly capabilities: import('../project.ts').WorkCapabilities;
  readonly tracks: ReadonlyArray<{
    id: string;
    name: string;
    type: string;
    color?: string;
    instrument?: string;
    gainDb?: number;
    pan?: number;
    eventCount: number;
    firstEventBar: number | null;
    lastEventBar: number | null;
    pitchRange: readonly [number, number] | null;
    noteCount: number;
    sampleCount: number;
  }>;
}

export function inspectComposition(loaded: WorksSnapshot, id: string): InspectReport {
  const composition = selectComposition(loaded, id);
  const { plan, diagnostics } = compileComposition(composition, { baseDir: workDirOf(loaded, composition) });

  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    throw new CliError(
      ErrorType.VALIDATION_FAILED,
      `Composition "${id}" failed to compile: ${errors.map((e) => e.message).join('; ')}`,
      { details: errors },
    );
  }

  const tracks = plan!.tracks.map((track) => {
    const events = plan!.events.filter((e) => e.trackId === track.id);
    const pitches = events
      .map((e) => e.pitch)
      .filter((p): p is number => typeof p === 'number');

    return {
      id: track.id,
      name: track.name,
      type: track.type,
      ...(track.color ? { color: track.color } : {}),
      ...(track.instrument ? { instrument: track.instrument } : {}),
      ...(track.gainDb !== undefined ? { gainDb: track.gainDb } : {}),
      ...(track.pan !== undefined ? { pan: track.pan } : {}),
      eventCount: track.eventCount,
      firstEventBar: events.length > 0 ? Math.min(...events.map((e) => e.startCycle)) : null,
      lastEventBar: events.length > 0 ? Math.max(...events.map((e) => e.startCycle)) : null,
      pitchRange:
        pitches.length > 0
          ? ([Math.min(...pitches), Math.max(...pitches)] as const)
          : null,
      noteCount: events.filter((e) => e.type === 'note').length,
      sampleCount: events.filter((e) => e.type === 'sample').length,
    };
  });

  return {
    id: composition.id,
    title: composition.title,
    bpm: composition.bpm,
    timeSignature: [composition.timeSignature.numerator, composition.timeSignature.denominator],
    bars: composition.bars,
    durationSeconds: plan!.durationSeconds,
    revision: plan!.revision,
    totalEvents: plan!.events.length,
    sections: (composition.sections ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      startBar: s.startBar,
      bars: s.bars,
      endBar: s.startBar + s.bars,
    })),
    tracks,
    capabilities: describeCapabilities(composition),
  };
}

export interface EventReport {
  readonly compositionId: string;
  readonly trackId: string;
  readonly fromBar: number;
  readonly toBar: number;
  readonly total: number;
  readonly returned: number;
  readonly truncated: boolean;
  readonly events: ReadonlyArray<{
    bar: number;
    barDisplay: number;
    startSeconds: number;
    durationSeconds: number;
    type: string;
    pitch?: number;
    note?: string;
    sample?: string;
    gain?: number;
    pan?: number;
  }>;
}

export interface EventQueryOptions {
  readonly trackId?: string;
  readonly fromBar?: number;
  readonly toBar?: number;
  readonly limit?: number;
}

/** MIDI number to a note name, for human-readable event dumps. */
function midiToName(midi: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const octave = Math.floor(midi / 12) - 1;
  return `${names[((midi % 12) + 12) % 12]}${octave}`;
}

/**
 * Return the events of a composition within `[fromBar, toBar)`.
 *
 * Defaults to the whole composition. `limit` caps the response so an agent
 * does not flood its own context with a 64-bar dump.
 */
export function queryEvents(
  loaded: WorksSnapshot,
  id: string,
  options: EventQueryOptions = {},
): EventReport {
  const composition = selectComposition(loaded, id);

  if (options.trackId) {
    const exists = composition.tracks.some((t) => t.id === options.trackId);
    if (!exists) {
      throw new CliError(
        ErrorType.TRACK_NOT_FOUND,
        `Composition "${id}" has no track "${options.trackId}".`,
        {
          hint: `Available tracks: ${composition.tracks.map((t) => t.id).join(', ')}`,
          details: { available: composition.tracks.map((t) => t.id) },
        },
      );
    }
  }

  const fromBar = options.fromBar ?? 0;
  const toBar = options.toBar ?? composition.bars;

  if (fromBar < 0) throw new CliError(ErrorType.USAGE_ERROR, '--from-bar must be >= 0');
  if (toBar <= fromBar) {
    throw new CliError(ErrorType.USAGE_ERROR, '--to-bar must be greater than --from-bar', {
      hint: 'Ranges are half-open: [from, to).',
    });
  }

  const { plan, diagnostics } = compileComposition(composition, { baseDir: workDirOf(loaded, composition) });
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    throw new CliError(
      ErrorType.VALIDATION_FAILED,
      `Composition "${id}" failed to compile: ${errors.map((e) => e.message).join('; ')}`,
      { details: errors },
    );
  }

  const limit = options.limit ?? 500;
  const spc = secondsPerBar(composition.bpm, composition.timeSignature);
  void spc;

  const matched = plan!.events.filter((event) => {
    if (options.trackId && event.trackId !== options.trackId) return false;
    return event.startCycle >= fromBar && event.startCycle < toBar;
  });

  const returned = matched.slice(0, limit).map((event) => ({
    bar: event.startCycle,
    barDisplay: event.startCycle + 1,
    startSeconds: event.startSeconds,
    durationSeconds: event.durationSeconds,
    type: event.type,
    ...(event.pitch !== undefined ? { pitch: event.pitch, note: midiToName(event.pitch) } : {}),
    ...(event.sampleId ? { sample: event.sampleId } : {}),
    ...(event.gain !== undefined ? { gain: event.gain } : {}),
    ...(event.pan !== undefined ? { pan: event.pan } : {}),
  }));

  return {
    compositionId: composition.id,
    trackId: options.trackId ?? '*',    fromBar,
    toBar,
    total: matched.length,
    returned: returned.length,
    truncated: matched.length > returned.length,
    events: returned,
  };
}

