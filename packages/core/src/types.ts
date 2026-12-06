/**
 * Core MusicKit data types.
 *
 * The composition model is deliberately thin (spec §7.1). Strudel owns notes,
 * rhythm, harmony, parameters and sampling; MusicKit owns registration, track
 * identity, finite duration, form structure, assets and rendering.
 */

import type { TimeSignature } from './time.ts';

/**
 * An opaque handle to a musical pattern.
 *
 * MusicKit must not bake a specific engine's pattern type into its public API
 * (§7.2), so this is intentionally structural and engine-agnostic. The Strudel
 * adapter narrows it to a real `Pattern` at the boundary.
 */
export interface MusicPattern {
  /** Engine identifier that produced this pattern, e.g. `"strudel"`. */
  readonly engine: string;
  /** Engine-native pattern value. Opaque to @musickit/core. */
  readonly value: unknown;
}

export type TrackType = 'instrument' | 'sample';

export interface Track {
  readonly id: string;
  readonly name: string;
  readonly type: TrackType;

  readonly color?: string;

  /** Instrument or sound name resolved by the audio layer. */
  readonly instrument?: string;

  /** Track gain in decibels. 0 = unity. */
  readonly gainDb?: number;

  /** Stereo position, -1 (hard left) to 1 (hard right). 0 = center. */
  readonly pan?: number;

  readonly pattern: MusicPattern;

  /** Extra Strudel/engine parameters merged into every event of this track. */
  readonly params?: Record<string, unknown>;
}

export interface Section {
  readonly id: string;
  readonly name: string;
  /** 0-based start bar. */
  readonly startBar: number;
  readonly bars: number;
  readonly color?: string;
}

export interface Composition {
  readonly id: string;
  readonly title: string;

  readonly bpm: number;
  readonly timeSignature: TimeSignature;
  /** Total musical length in bars. Required: every composition is finite. */
  readonly bars: number;

  /** Seed for reproducible randomness. */
  readonly seed?: number;

  readonly description?: string;

  readonly tracks: readonly Track[];
  readonly sections?: readonly Section[];

  /**
   * 作品需要预加载的资源（采样、SoundFont、脉冲响应）。
   *
   * 采样无法自动推断路径：`s('kick')` 只说明名字，文件在哪由作品决定。
   * 因此由作品显式声明，渲染器在调度事件之前把它注册进音频引擎。
   * 不声明而直接引用采样，会在渲染时得到 "sound X not found"。
   */
  readonly assets?: readonly AssetReference[];
}

export interface Project {
  readonly compositions: readonly Composition[];
}

/** An asset the renderer must preload before scheduling audio. */
export interface AssetReference {
  readonly id: string;
  readonly kind: 'sample' | 'soundfont' | 'impulse';
  /** Project-relative or absolute URL. */
  readonly url: string;
  readonly bytes?: number;
  readonly sha256?: string;
}

export type MusicEventType = 'note' | 'sample' | 'control';

/**
 * Normalized musical event (spec §8.3).
 *
 * This is the shared model consumed by the Studio, the analyzer and basic
 * exports. It is *not* a full audio signal graph and does not claim that every
 * Strudel pattern can be losslessly reduced to MIDI.
 */
export interface MusicEvent {
  readonly id: string;
  readonly trackId: string;

  readonly type: MusicEventType;

  /** Absolute cycle (= bar) position of the event start. */
  readonly startCycle: number;
  readonly durationCycles: number;

  readonly startSeconds: number;
  readonly durationSeconds: number;

  /** MIDI note number, when the event is pitched. */
  readonly pitch?: number;
  readonly frequency?: number;

  readonly gain?: number;
  readonly pan?: number;

  readonly instrumentId?: string;
  readonly sampleId?: string;

  /** Engine-specific parameters preserved verbatim (filters, envelopes, …). */
  readonly params: Readonly<Record<string, unknown>>;
}

export interface RenderTrack {
  readonly id: string;
  readonly name: string;
  readonly type: TrackType;
  readonly color?: string;
  readonly instrument?: string;
  readonly gainDb?: number;
  readonly pan?: number;
  readonly eventCount: number;
}

/**
 * The derived, immutable description of one rendered revision (spec §8.5).
 *
 * A Render Plan is a build artifact, never a hand-edited project file. The
 * Studio, renderer, analyzer and exporters all consume the same revision to
 * avoid audio/visual drift.
 */
export interface RenderPlan {
  readonly compositionId: string;
  /** Content-addressed revision id. */
  readonly revision: string;

  readonly bpm: number;
  readonly timeSignature: TimeSignature;
  readonly bars: number;

  /** Musical duration in seconds, excluding tail. */
  readonly durationSeconds: number;
  /** Extra seconds rendered for effect tails. */
  readonly tailSeconds: number;

  readonly tracks: readonly RenderTrack[];
  readonly assets: readonly AssetReference[];
  readonly events: readonly MusicEvent[];
}

/** Diagnostics produced while compiling a composition. */
export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  readonly severity: DiagnosticSeverity;
  readonly code: string;
  readonly message: string;
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
  readonly trackId?: string;
  readonly sectionId?: string;
  /** Actionable repair hint for an agent or user. */
  readonly hint?: string;
}
