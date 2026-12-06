/**
 * `musickit render` / `export` / `analyze` (spec §13.5, §14).
 *
 * Phase 0 constraint: superdough binds one AudioContext per process, so every
 * artifact (mix + each stem) is produced in its own child process. Sharing a
 * process would render silence or throw a cross-context error.
 */

import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RenderPlan } from '@musickit/core';
import { compileComposition, sha256Short } from '@musickit/strudel';
import { filterPlanToTracks } from '@musickit/renderer';
import type { BitDepth } from '@musickit/renderer';
import type { LoadedProject } from '../project.ts';
import { selectComposition } from '../project.ts';
import { CliError, ErrorType } from '../output.ts';

export interface RenderRequest {
  readonly compositionId: string;
  readonly outputPath: string;
  readonly sampleRate: number;
  readonly bitDepth: BitDepth;
  readonly tailSeconds?: number;
  readonly stems: boolean;
  readonly stemTrackIds?: readonly string[];
}

export interface RenderArtifact {
  readonly path: string;
  readonly bytes: number;
  readonly durationSeconds: number;
  readonly eventsScheduled: number;
  readonly trackId?: string;
}

export interface RenderReport {
  readonly compositionId: string;
  readonly revision: string;
  readonly sampleRate: number;
  readonly bitDepth: number;
  readonly durationSeconds: number;
  readonly requestedOutputs: number;
  readonly artifacts: readonly RenderArtifact[];
  readonly failures: ReadonlyArray<{ path: string; error: string }>;
}

/**
 * Locate the render worker module.
 *
 * Resolution order matters:
 *   1. `@musickit/renderer/worker` via its exports map — correct for an
 *      installed package (node_modules layout).
 *   2. Relative paths — the monorepo layout, where exports resolve to dist but
 *      a developer may only have src.
 *
 * Each render must run in its own process, so an unresolvable worker is a hard
 * failure, never a silent in-process fallback.
 */
function resolveWorkerPath(): string {
  // 1. Package exports map (installed layout).
  try {
    const resolved = import.meta.resolve?.('@musickit/renderer/worker');
    if (resolved) {
      const asPath = fileURLToPath(resolved);
      if (existsSync(asPath)) return asPath;
    }
  } catch {
    // Not resolvable in this environment; fall through to relative paths.
  }

  // 2. Relative to this module: packages/cli/{src,dist}/commands/
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, '../../../renderer/dist/render-worker.js'),
    resolve(here, '../../../renderer/src/render-worker.ts'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  throw new CliError(
    ErrorType.INTERNAL_ERROR,
    'Cannot locate the render worker from @musickit/renderer.',
    {
      hint:
        'The worker runs each render in an isolated process, which is required because ' +
        'superdough binds a single AudioContext per process. Try reinstalling the package.',
      details: { lookedIn: candidates },
    },
  );
}

interface WorkerMessage {
  ok: boolean;
  outputPath?: string;
  bytes?: number;
  durationSeconds?: number;
  eventsScheduled?: number;
  error?: string;
}

/**
 * Render one plan in a dedicated process through a worker thread.
 *
 * Each call is fully isolated, which is what superdough requires.
 */
async function renderPlanIsolated(
  plan: RenderPlan,
  outputPath: string,
  options: { sampleRate: number; bitDepth: BitDepth; tailSeconds?: number },
): Promise<WorkerMessage> {
  const { Worker } = await import('node:worker_threads');
  const workerPath = resolveWorkerPath();

  return new Promise<WorkerMessage>((resolvePromise, rejectPromise) => {
    const worker = new Worker(workerPath, {
      workerData: {
        plan,
        outputPath,
        sampleRate: options.sampleRate,
        bitDepth: options.bitDepth,
        tailSeconds: options.tailSeconds,
      },
      // Node can run TypeScript workers natively; no loader juggling required.
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 4096 },
    });

    let settled = false;

    worker.once('message', (message: WorkerMessage) => {
      settled = true;
      void worker.terminate();
      resolvePromise(message);
    });

    worker.once('error', (error) => {
      if (settled) return;
      settled = true;
      rejectPromise(
        new CliError(ErrorType.RENDER_FAILED, `Render worker crashed: ${error.message}`, {
          cause: error,
        } as never),
      );
    });

    worker.once('exit', (code) => {
      if (settled) return;
      settled = true;
      rejectPromise(
        new CliError(
          ErrorType.RENDER_FAILED,
          `Render worker exited with code ${code} before reporting a result.`,
        ),
      );
    });
  });
}

/** Stem output path: `out/stems/<trackId>.wav`. */
export function stemPathFor(mixPath: string, trackId: string): string {
  const dir = dirname(mixPath);
  return join(dir, 'stems', `${trackId}.wav`);
}

export async function renderComposition(
  loaded: LoadedProject,
  request: RenderRequest,
): Promise<RenderReport> {
  const composition = selectComposition(loaded.project, request.compositionId);
  const { plan, diagnostics } = compileComposition(composition);

  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    throw new CliError(
      ErrorType.VALIDATION_FAILED,
      `Cannot render "${request.compositionId}": ${errors.map((e) => e.message).join('; ')}`,
      { details: errors },
    );
  }

  if (plan!.events.length === 0) {
    throw new CliError(
      ErrorType.RENDER_FAILED,
      `Composition "${request.compositionId}" produced no events; refusing to write a silent file.`,
      { hint: 'Run `musickit inspect` to confirm the tracks actually generate events.' },
    );
  }

  const outputPath = resolve(request.outputPath);
  mkdirSync(dirname(outputPath), { recursive: true });

  const artifacts: RenderArtifact[] = [];
  const failures: Array<{ path: string; error: string }> = [];

  // 1. Full mix.
  const mixResult = await renderPlanIsolated(plan!, outputPath, {
    sampleRate: request.sampleRate,
    bitDepth: request.bitDepth,
    tailSeconds: request.tailSeconds,
  });

  if (!mixResult.ok) {
    throw new CliError(
      ErrorType.RENDER_FAILED,
      `Render failed for "${request.compositionId}": ${mixResult.error ?? 'unknown error'}`,
    );
  }

  artifacts.push({
    path: outputPath,
    bytes: mixResult.bytes ?? 0,
    durationSeconds: mixResult.durationSeconds ?? 0,
    eventsScheduled: mixResult.eventsScheduled ?? 0,
  });

  // 2. Stems, each in its own worker.
  if (request.stems) {
    const trackIds = request.stemTrackIds?.length
      ? request.stemTrackIds
      : plan!.tracks.map((t) => t.id);

    for (const trackId of trackIds) {
      if (!plan!.tracks.some((t) => t.id === trackId)) {
        failures.push({ path: trackId, error: `unknown track id "${trackId}"` });
        continue;
      }

      let stemPlan: RenderPlan;
      try {
        stemPlan = filterPlanToTracks(plan!, [trackId]);
      } catch (error) {
        failures.push({ path: trackId, error: (error as Error).message });
        continue;
      }

      const stemPath = stemPathFor(outputPath, trackId);
      const stemResult = await renderPlanIsolated(stemPlan, stemPath, {
        sampleRate: request.sampleRate,
        bitDepth: request.bitDepth,
        tailSeconds: request.tailSeconds,
      });

      if (!stemResult.ok) {
        failures.push({ path: stemPath, error: stemResult.error ?? 'unknown error' });
        continue;
      }

      artifacts.push({
        path: stemPath,
        bytes: stemResult.bytes ?? 0,
        durationSeconds: stemResult.durationSeconds ?? 0,
        eventsScheduled: stemResult.eventsScheduled ?? 0,
        trackId,
      });
    }
  }

  return {
    compositionId: request.compositionId,
    revision: plan!.revision,
    sampleRate: request.sampleRate,
    bitDepth: request.bitDepth,
    durationSeconds: plan!.durationSeconds,
    requestedOutputs: request.stems ? 1 + (request.stemTrackIds?.length ?? plan!.tracks.length) : 1,
    artifacts,
    failures,
  };
}

/**
 * Analyze a rendered WAV and write `<name>.analysis.json` beside it.
 *
 * Runs in-process: decoding a WAV needs no AudioContext, so it cannot collide
 * with superdough's single binding.
 */
export async function writeAnalysis(
  wavPath: string,
  reportPath: string,
): Promise<{ ok: boolean; error?: string; report?: unknown }> {
  const { readFileSync, mkdirSync } = await import('node:fs');
  const { decodeWav, analyzeDecodedWav } = await import('@musickit/analyzer');

  try {
    const bytes = readFileSync(wavPath);
    const decoded = decodeWav(bytes);
    const analysis = analyzeDecodedWav(decoded);

    const payload = {
      file: wavPath,
      generatedAt: new Date().toISOString(),
      ...analysis,
    };

    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, `${JSON.stringify(payload, null, 2)}\n`);
    return { ok: true, report: payload };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

/** Convenience: sha of a file, used for cache keys. */
export function fileRevision(path: string): string | undefined {
  if (!existsSync(path)) return undefined;
  const stat = statSync(path);
  return sha256Short(`${path}:${stat.size}:${stat.mtimeMs}`);
}

export { writeFileSync };
