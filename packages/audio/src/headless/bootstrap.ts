/**
 * Headless audio runtime.
 *
 * Establishes the process-wide preconditions superdough needs in Node:
 *
 *   1. Web Audio constructors on `globalThis`  (before superdough import)
 *   2. minimal `window` / `document` emitters
 *   3. mini-notation parser installed
 *   4. synth voices registered
 *
 * IMPORTANT (Phase 0): superdough caches effect nodes in module scope, keyed by
 * the AudioContext. Reusing the process with a second OfflineAudioContext
 * throws `Attempting to connect nodes from different contexts`. Therefore:
 *
 *   - `createRuntime()` may be called once per process.
 *   - For multiple renders, use a worker/child process per render.
 *
 * The renderer enforces this by tracking context creation.
 */

import { installWebAudioGlobals } from './webaudio-globals.ts';
import { installDomShim } from './dom-shim.ts';

let bootstrapped = false;

/**
 * Must be called before importing superdough for the first time.
 * Safe to call repeatedly.
 */
export function bootstrapHeadlessAudio(): void {
  if (bootstrapped) return;

  // Order matters: globals first, then DOM shims, then dynamic imports of
  // anything that touches browser APIs at module scope.
  installWebAudioGlobals();
  installDomShim();

  bootstrapped = true;
}

export function isHeadlessAudioBootstrapped(): boolean {
  return bootstrapped;
}
