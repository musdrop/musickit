/**
 * Worker-thread render entry point.
 *
 * superdough allows exactly one AudioContext per process, so a worker thread is
 * the lightest isolation unit that still shares the same V8 isolate type. The
 * CLI uses this for stems and batch renders.
 */

import { parentPort, workerData } from 'node:worker_threads';
import type { RenderPlan } from '@musickit/core';
import { renderPlan } from './render.ts';
import { audioBufferToWav } from './wav.ts';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { BitDepth } from './wav.ts';

export interface RenderWorkerInput {
  readonly plan: RenderPlan;
  readonly outputPath: string;
  readonly sampleRate?: number;
  readonly bitDepth?: BitDepth;
  readonly tailSeconds?: number;
}

export interface RenderWorkerOutput {
  readonly ok: boolean;
  readonly outputPath?: string;
  readonly bytes?: number;
  readonly durationSeconds?: number;
  readonly eventsScheduled?: number;
  readonly peak?: number;
  readonly error?: string;
}

async function run(input: RenderWorkerInput): Promise<RenderWorkerOutput> {
  const rendered = await renderPlan(input.plan, {
    sampleRate: input.sampleRate,
    tailSeconds: input.tailSeconds,
    channels: 2,
  });

  const wav = audioBufferToWav(rendered.buffer, {
    sampleRate: rendered.sampleRate,
    bitDepth: input.bitDepth ?? 24,
    maxDurationSeconds: input.tailSeconds !== undefined
      ? input.plan.durationSeconds + input.tailSeconds
      : undefined,
  });

  mkdirSync(dirname(input.outputPath), { recursive: true });
  writeFileSync(input.outputPath, wav);

  return {
    ok: true,
    outputPath: input.outputPath,
    bytes: wav.length,
    durationSeconds: rendered.durationSeconds,
    eventsScheduled: rendered.eventsScheduled,
  };
}

if (parentPort && workerData) {
  const port = parentPort;
  run(workerData as RenderWorkerInput)
    .then((result) => port.postMessage(result))
    .catch((error: Error) => {
      port.postMessage({ ok: false, error: error.message } satisfies RenderWorkerOutput);
    });
}
