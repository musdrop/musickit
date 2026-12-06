/**
 * Render orchestration.
 *
 * Phase 0 constraint: superdough binds to exactly one AudioContext per process,
 * so any request that needs more than one render (e.g. stems) must use a fresh
 * process per render. This module supports both modes explicitly rather than
 * silently producing wrong audio.
 */

import type { RenderPlan, RenderTrack } from '@musickit/core';
import {
  AudioEngineError,
  createOfflineEngine,
  isContextBound,
  scheduleRenderPlan,
  type EngineHandle,
} from '@musickit/audio';

export interface RenderOptions {
  readonly sampleRate?: number;
  readonly channels?: number;
  /** Override the plan's tail length. */
  readonly tailSeconds?: number;
}

export interface RenderedAudio {
  readonly buffer: AudioBuffer;
  readonly sampleRate: number;
  readonly channels: number;
  readonly durationSeconds: number;
  readonly eventsScheduled: number;
}

export class RenderError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'RenderError';
  }
}

function totalDuration(plan: RenderPlan, tailSeconds: number): number {
  return plan.durationSeconds + tailSeconds;
}

/**
 * Render a plan to an AudioBuffer.
 *
 * Consumes the process's single AudioContext binding. Call once per process;
 * for batch work use the worker-based `renderMany`.
 */
export async function renderPlan(
  plan: RenderPlan,
  options: RenderOptions = {},
): Promise<RenderedAudio> {
  const tail = options.tailSeconds ?? plan.tailSeconds;
  const durationSeconds = totalDuration(plan, tail);

  if (durationSeconds <= 0) {
    throw new RenderError(`composition "${plan.compositionId}" has zero duration`);
  }

  const engine: EngineHandle = await createOfflineEngine({
    durationSeconds,
    sampleRate: options.sampleRate,
    channels: options.channels,
    // Render Plan 自带资源清单：用了采样的作品在这里把采样注册进引擎。
    assets: plan.assets,
  });

  let eventsScheduled: number;
  try {
    eventsScheduled = scheduleRenderPlan(engine, plan);
  } catch (error) {
    if (error instanceof AudioEngineError) {
      throw new RenderError(`scheduling failed: ${error.message}`, { cause: error });
    }
    throw error;
  }

  let buffer: AudioBuffer;
  try {
    buffer = await engine.render();
  } catch (error) {
    throw new RenderError(
      `offline rendering failed for "${plan.compositionId}": ${(error as Error).message}`,
      { cause: error },
    );
  }

  const finite = assertFiniteAudio(buffer);
  if (!finite) {
    throw new RenderError(
      `rendered audio for "${plan.compositionId}" contains NaN or Infinity samples; ` +
        'this usually indicates a bad effect parameter (e.g. Infinity feedback).',
    );
  }

  return {
    buffer,
    sampleRate: buffer.sampleRate,
    channels: buffer.numberOfChannels,
    durationSeconds: buffer.duration,
    eventsScheduled,
  };
}

/** True if every sample is finite. */
export function assertFiniteAudio(buffer: AudioBuffer): boolean {
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      if (!Number.isFinite(data[i]!)) return false;
    }
  }
  return true;
}

/**
 * Build a plan restricted to a set of tracks.
 *
 * Stems are rendered by filtering the plan, so each stem uses exactly the same
 * event data as the full mix (spec §10.6).
 */
export function filterPlanToTracks(plan: RenderPlan, trackIds: readonly string[]): RenderPlan {
  const keep = new Set(trackIds);
  const tracks: RenderTrack[] = plan.tracks.filter((t) => keep.has(t.id));
  if (tracks.length === 0) {
    throw new RenderError(
      `no matching tracks for stem render: requested [${trackIds.join(', ')}], ` +
        `available [${plan.tracks.map((t) => t.id).join(', ')}]`,
    );
  }

  const missing = trackIds.filter((id) => !plan.tracks.some((t) => t.id === id));
  if (missing.length > 0) {
    throw new RenderError(`unknown track id(s) for stem render: ${missing.join(', ')}`);
  }

  return {
    ...plan,
    tracks,
    events: plan.events.filter((e) => keep.has(e.trackId)),
    // A stem still needs the tail so its reverb/delay is not truncated.
    tailSeconds: plan.tailSeconds,
  };
}

/**
 * Render each track of a plan as an independent stem.
 *
 * REQUIRES a fresh process per stem (see module note). The CLI satisfies this
 * by spawning a child process per stem; calling this in-process after a full
 * mix render will throw.
 */
export async function renderStems(
  plan: RenderPlan,
  trackIds: readonly string[],
  options: RenderOptions = {},
): Promise<Map<string, RenderedAudio>> {
  if (isContextBound()) {
    throw new RenderError(
      'renderStems() needs a fresh process per stem because superdough binds to a single ' +
        'AudioContext. Use the CLI (`musickit render --stems`), which spawns one process per stem.',
    );
  }

  const results = new Map<string, RenderedAudio>();
  for (const trackId of trackIds) {
    const stemPlan = filterPlanToTracks(plan, [trackId]);
    results.set(trackId, await renderPlan(stemPlan, options));
  }
  return results;
}

/** Peak amplitude of a buffer, for quick sanity checks. */
export function peakOf(buffer: AudioBuffer): number {
  let peak = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const abs = Math.abs(data[i]!);
      if (abs > peak) peak = abs;
    }
  }
  return peak;
}

export function isSilent(buffer: AudioBuffer, threshold = 1e-6): boolean {
  return peakOf(buffer) < threshold;
}
