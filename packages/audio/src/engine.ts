/**
 * superdough session: a single-render audio engine bound to one context.
 *
 * superdough keeps module-level state (effect node pools, sound registry,
 * reverb caches) tied to whichever context was set last. A process can only
 * host ONE offline render. This module makes that constraint explicit rather
 * than letting it fail with a confusing cross-context error.
 */

import type { MusicEvent, RenderPlan } from '@musickit/core';
import { dbToGain } from '@musickit/core';
import { bootstrapHeadlessAudio } from './headless/bootstrap.ts';

export interface EngineHandle {
  readonly context: BaseAudioContext;
  readonly sampleRate: number;
  /** Schedule one normalized event at an absolute time. */
  scheduleEvent(event: MusicEvent): void;
  render(): Promise<AudioBuffer>;
}

export class AudioEngineError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AudioEngineError';
  }
}

/** Track whether this process already bound a context to superdough. */
let contextBound = false;

export function isContextBound(): boolean {
  return contextBound;
}

/**
 * Convert a MusicEvent into the parameter object superdough expects.
 *
 * Trust boundary: the event params come from user pattern code and are passed
 * through verbatim; MusicKit only layers its own normalized values on top.
 */
export function toSuperdoughParams(event: MusicEvent): Record<string, unknown> {
  const params: Record<string, unknown> = { ...event.params };

  // The normalized gain already folds in the track level (see compile.ts), so
  // it must win over a raw `gain` left in params. Without this, a track's
  // gainDb was overridden by the pattern's own gain.
  if (event.gain !== undefined) params['gain'] = event.gain;
  if (event.pan !== undefined) params['pan'] = event.pan;

  // Fill pitch for events where compile resolved only frequency.
  if (params['note'] === undefined && event.pitch !== undefined) {
    params['note'] = event.pitch;
  }

  return params;
}

export interface CreateEngineOptions {
  readonly sampleRate?: number;
  readonly channels?: number;
  readonly durationSeconds: number;
}

/**
 * Create an offline engine for a single render.
 *
 * Throws if a previous render already bound a context in this process, because
 * superdough cannot rebind cleanly. Use a worker process instead.
 */
export async function createOfflineEngine(
  options: CreateEngineOptions,
): Promise<EngineHandle> {
  if (contextBound) {
    throw new AudioEngineError(
      'This process has already rendered audio. superdough cannot rebind to a new ' +
        'AudioContext, so each render must run in a fresh process. ' +
        'Use @musickit/renderer’s renderInWorker(), or run the CLI once per render.',
    );
  }

  bootstrapHeadlessAudio();

  const sampleRate = options.sampleRate ?? 48000;
  const channels = options.channels ?? 2;
  const length = Math.max(1, Math.ceil(options.durationSeconds * sampleRate));

  // Dynamic imports: these must happen after globals are installed.
  const nwaa = await import('node-web-audio-api');
  const superdoughModule = await import('superdough');

  const context = new nwaa.OfflineAudioContext(channels, length, sampleRate);
  superdoughModule.setAudioContext(context);
  superdoughModule.registerSynthSounds();
  contextBound = true;

  const superdough = superdoughModule.superdough as (
    params: Record<string, unknown>,
    time: number,
    duration: number,
  ) => void;

  return {
    context,
    sampleRate,
    scheduleEvent(event: MusicEvent) {
      const params = toSuperdoughParams(event);
      // superdough requires a positive duration; a 0-length event is a click.
      const duration = Math.max(event.durationSeconds, 0.001);
      try {
        superdough(params, event.startSeconds, duration);
      } catch (error) {
        throw new AudioEngineError(
          `failed to schedule event ${event.id} (track "${event.trackId}"): ` +
            `${(error as Error).message}`,
          { cause: error },
        );
      }
    },
    async render() {
      return context.startRendering();
    },
  };
}

/**
 * Schedule an entire Render Plan onto an engine.
 *
 * Scheduling is fully front-loaded: an OfflineAudioContext advances its clock
 * to the end of the render once `startRendering()` is called, so every event
 * must be queued beforehand.
 */
export function scheduleRenderPlan(engine: EngineHandle, plan: RenderPlan): number {
  let scheduled = 0;
  for (const event of plan.events) {
    if (event.startSeconds > plan.durationSeconds + plan.tailSeconds) continue;
    engine.scheduleEvent(event);
    scheduled++;
  }
  return scheduled;
}

/** Re-export so callers can compute track gain consistently. */
export { dbToGain };
