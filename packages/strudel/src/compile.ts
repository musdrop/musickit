/**
 * Composition → Render Plan compilation (spec §8.5).
 *
 * Key correctness rules:
 * - Each track is queried INDEPENDENTLY over its full span, so track identity
 *   survives and long events are never re-triggered at window edges.
 * - The whole composition is queried in one pass rather than bar-by-bar; a
 *   per-bar loop would re-trigger every sustained note once per bar.
 */

import type {
  Composition,
  Diagnostic,
  MusicEvent,
  RenderPlan,
  RenderTrack,
  Track,
} from '@musickit/core';
import { compositionDurationSeconds, dbToGain, musicPattern, secondsPerBar } from '@musickit/core';
import { isAbsolute, resolve } from 'node:path';
import type { Pattern as StrudelPattern } from '@strudel/core';
import { queryRawEvents, classifyEvent, resolvePitch, type RawEvent } from './adapter.ts';
import { sha256Short } from './hash.ts';

/** Default tail time rendered after the last bar for effect decay. */
export const DEFAULT_TAIL_SECONDS = 2;

export interface CompileOptions {
  /** Extra seconds after the final bar for reverb/delay tail. */
  readonly tailSeconds?: number;
  /**
   * 作品目录，用于把 `assets` 里的相对路径解析成绝对路径。
   *
   * 采样不能靠名字推断文件位置，所以路径必须来自作品声明；这里只负责
   * 把「相对作品目录」变成渲染器能直接读的绝对路径。
   */
  readonly baseDir?: string;
}

export interface CompileResult {
  readonly plan?: RenderPlan;
  readonly diagnostics: Diagnostic[];
}

/** Narrow a MusicPattern to a Strudel Pattern, or report why it failed. */
export function asStrudelPattern(track: Track): StrudelPattern {
  const pattern = track.pattern;
  if (!pattern || pattern.engine !== 'strudel') {
    throw new TypeError(
      `track "${track.id}" uses engine "${pattern?.engine ?? 'none'}"; ` +
        `only "strudel" patterns can be compiled by @musickit/strudel`,
    );
  }
  return pattern.value as StrudelPattern;
}

/** Compute a stable revision id from the composition's musical content. */
export function computeRevision(composition: Composition, secondsPerCycle: number): string {
  const payload = JSON.stringify({
    id: composition.id,
    bpm: composition.bpm,
    timeSignature: composition.timeSignature,
    bars: composition.bars,
    seed: composition.seed ?? null,
    secondsPerCycle,
    tracks: composition.tracks.map((t) => ({
      id: t.id,
      type: t.type,
      gainDb: t.gainDb ?? 0,
      pan: t.pan ?? 0,
      instrument: t.instrument ?? null,
      params: t.params ?? null,
    })),
  });
  return sha256Short(payload);
}

/**
 * Compile a composition into a Render Plan.
 *
 * Never throws for per-track failures: a broken track yields diagnostics and is
 * skipped, so the Studio can keep the last good revision (§11.6).
 */
export function compileComposition(
  composition: Composition,
  options: CompileOptions = {},
): CompileResult {
  const diagnostics: Diagnostic[] = [];
  const tailSeconds = options.tailSeconds ?? DEFAULT_TAIL_SECONDS;
  const secondsPerCycle = secondsPerBar(composition.bpm, composition.timeSignature);
  const durationSeconds = compositionDurationSeconds(
    composition.bars,
    composition.bpm,
    composition.timeSignature,
  );

  const events: MusicEvent[] = [];
  const renderTracks: RenderTrack[] = [];

  for (const track of composition.tracks) {
    let raw: RawEvent[];
    try {
      const pattern = asStrudelPattern(track);
      raw = queryRawEvents(pattern, 0, composition.bars, { startsOnly: true });
    } catch (error) {
      diagnostics.push({
        severity: 'error',
        code: 'TRACK_PATTERN_FAILED',
        message: `track "${track.id}" failed to evaluate: ${(error as Error).message}`,
        trackId: track.id,
        hint: 'Check the Strudel pattern syntax and that all chained parameters exist.',
      });
      renderTracks.push(
        toRenderTrack(track, 0),
      );
      continue;
    }

    let eventCount = 0;
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i]!;
      const value = { ...track.params, ...item.value };
      const type = classifyEvent(value);

      // Track gain/pan are resolved into linear units on the event so the
      // renderer never has to re-read the project.
      //
      // BUG FIXED HERE: previously this only applied `gainDb` when the pattern
      // itself called `.gain()`. Tracks with no explicit pattern gain silently
      // ignored their mixer level, which made gainDb look broken and meant the
      // only way to set a track's loudness was to add a redundant `.gain()`.
      // The track level is the anchor; a pattern gain (if any) is relative to it.
      const trackGain = track.gainDb !== undefined ? dbToGain(track.gainDb) : 1;
      const patternGain = typeof value['gain'] === 'number' ? value['gain'] : 1;
      const gain = trackGain * patternGain;

      const pan = typeof value['pan'] === 'number' ? value['pan'] : track.pan;
      const pitch = resolvePitch(value);

      events.push({
        id: `${track.id}:${i}`,
        trackId: track.id,
        type,
        startCycle: roundCycle(item.startCycle),
        durationCycles: roundCycle(item.durationCycles),
        startSeconds: roundSeconds(item.startCycle * secondsPerCycle),
        durationSeconds: roundSeconds(item.durationCycles * secondsPerCycle),
        pitch: pitch.pitch,
        frequency: pitch.frequency,
        gain: roundGain(gain),
        pan,
        instrumentId: track.instrument,
        sampleId: typeof value['s'] === 'string' ? value['s'] : undefined,
        params: value,
      });
      eventCount++;
    }

    renderTracks.push(toRenderTrack(track, eventCount));

    if (eventCount === 0) {
      diagnostics.push({
        severity: 'warning',
        code: 'TRACK_EMPTY',
        message: `track "${track.id}" produced no events across ${composition.bars} bars`,
        trackId: track.id,
        hint: 'The pattern may be silent by design, or it may need `sound()`/`note()`.',
      });
    }
  }

  // Clamp events that overflow the composition's declared length.
  const overflow = events.filter((e) => e.startSeconds >= durationSeconds);
  if (overflow.length > 0) {
    diagnostics.push({
      severity: 'warning',
      code: 'EVENTS_BEYOND_LENGTH',
      message: `${overflow.length} event(s) start after the composition's declared ${composition.bars} bars and will not be heard`,
      hint: 'Increase `bars` in the composition, or shorten the pattern with `.slow()`/`.fast()`.',
    });
  }

  const plan: RenderPlan = {
    compositionId: composition.id,
    revision: computeRevision(composition, secondsPerCycle),
    bpm: composition.bpm,
    timeSignature: composition.timeSignature,
    bars: composition.bars,
    durationSeconds: roundSeconds(durationSeconds),
    tailSeconds,
    tracks: renderTracks,
    // 相对路径解析成绝对路径：渲染器不知道作品目录在哪，也不该知道。
    assets: (composition.assets ?? []).map((asset) => ({
      ...asset,
      url: isAbsolute(asset.url) ? asset.url : resolve(options.baseDir ?? process.cwd(), asset.url),
    })),
    events: events.sort((a, b) =>
      a.startSeconds === b.startSeconds
        ? a.trackId.localeCompare(b.trackId)
        : a.startSeconds - b.startSeconds,
    ),
  };

  return { plan, diagnostics };
}

function toRenderTrack(track: Track, eventCount: number): RenderTrack {
  return {
    id: track.id,
    name: track.name,
    type: track.type,
    color: track.color,
    instrument: track.instrument,
    gainDb: track.gainDb,
    pan: track.pan,
    eventCount,
  };
}

function roundCycle(value: number): number {
  return Math.round(value * 1e9) / 1e9;
}

function roundSeconds(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function roundGain(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Helper for authoring: wrap a Strudel pattern as a MusicKit MusicPattern. */
export function strudelPattern(value: StrudelPattern) {
  return musicPattern('strudel', value);
}

/** Re-export index.ts needs a stable hash util; see hash.ts. */
export { sha256Short };
