/**
 * Sample registration.
 *
 * Phase 0 finding: superdough's `audioBuffers` cache is NOT exported from its
 * main entry, so `samples()` / `loadBuffer()` cannot be used headlessly without
 * reaching into private module state. MusicKit therefore owns sample decoding
 * and registers its own player via `registerSound()`, which has a stable
 * public signature.
 */

import { readFile } from 'node:fs/promises';
import { resolve as resolvePath } from 'node:path';

export interface SampleDefinition {
  readonly id: string;
  /** Absolute or project-relative path to a decodable audio file. */
  readonly path: string;
  /** Optional gain trim applied before track/mixer gain. */
  readonly gainDb?: number;
  readonly tags?: readonly string[];
}

export interface RegisteredSample {
  readonly id: string;
  readonly buffer: AudioBuffer;
  readonly durationSeconds: number;
}

type SuperdoughRegistry = {
  registerSound: (key: string, onTrigger: (time: number, value: any, onended?: () => void) => void) => void;
};

/**
 * Decode an audio file into an AudioBuffer using the render context.
 * The context is used (not a fresh one) so the buffer is compatible.
 */
export async function decodeSampleFile(
  context: BaseAudioContext,
  path: string,
): Promise<AudioBuffer> {
  const absolute = resolvePath(path);
  let bytes: Buffer;
  try {
    bytes = await readFile(absolute);
  } catch (error) {
    throw new Error(`cannot read sample "${path}": ${(error as Error).message}`, { cause: error });
  }

  // Copy into a standalone ArrayBuffer: decodeAudioData may detach the input,
  // and Node Buffer views share a pooled backing store.
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;

  try {
    return await context.decodeAudioData(arrayBuffer);
  } catch (error) {
    throw new Error(
      `cannot decode sample "${path}": ${(error as Error).message}. ` +
        'MusicKit supports formats the Web Audio implementation can decode (WAV works everywhere).',
      { cause: error },
    );
  }
}

/**
 * Register a decoded buffer with superdough under `id`.
 *
 * Playback honours `speed`, `gain`, `pan` and `begin`/`end` (as fractions),
 * which covers the normalized MusicEvent surface. It deliberately does not
 * attempt to reimplement superdough's full sampler.
 */
export function registerBufferAsSound(
  registry: SuperdoughRegistry,
  context: BaseAudioContext,
  id: string,
  buffer: AudioBuffer,
): RegisteredSample {
  registry.registerSound(id, (time, value: Record<string, unknown> = {}) => {
    const source = context.createBufferSource();
    source.buffer = buffer;

    const speed = typeof value['speed'] === 'number' ? value['speed'] : 1;
    source.playbackRate.value = speed;

    const gainNode = context.createGain();
    const gain = typeof value['gain'] === 'number' ? value['gain'] : 1;
    gainNode.gain.value = gain;

    const panner = context.createStereoPanner();
    panner.pan.value = typeof value['pan'] === 'number' ? value['pan'] : 0;

    source.connect(gainNode);
    gainNode.connect(panner);
    panner.connect(context.destination);

    // Optional slice window, expressed as 0..1 fractions of the buffer.
    const begin = typeof value['begin'] === 'number' ? value['begin'] : 0;
    const end = typeof value['end'] === 'number' ? value['end'] : 1;
    const offset = Math.max(0, Math.min(1, begin)) * buffer.duration;
    const sliceDuration = Math.max(0, Math.min(1, end) - Math.max(0, begin)) * buffer.duration;

    if (sliceDuration > 0) {
      source.start(time, offset, sliceDuration);
    } else {
      source.start(time, offset);
    }
  });

  return { id, buffer, durationSeconds: buffer.duration };
}

/** Load and register a batch of samples. */
export async function loadSamples(
  context: BaseAudioContext,
  registry: SuperdoughRegistry,
  samples: readonly SampleDefinition[],
): Promise<{ loaded: RegisteredSample[]; errors: Array<{ id: string; message: string }> }> {
  const loaded: RegisteredSample[] = [];
  const errors: Array<{ id: string; message: string }> = [];

  for (const sample of samples) {
    try {
      const buffer = await decodeSampleFile(context, sample.path);
      loaded.push(registerBufferAsSound(registry, context, sample.id, buffer));
    } catch (error) {
      errors.push({ id: sample.id, message: (error as Error).message });
    }
  }

  return { loaded, errors };
}
