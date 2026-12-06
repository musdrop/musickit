/**
 * Injection of Node Web Audio constructors into `globalThis`.
 *
 * Phase 0 finding: superdough constructs nodes from bare globals
 * (`new GainNode(...)`, `new ChannelMergerNode(...)`), not through the context.
 * `node-web-audio-api` exports those classes, so exposing them globally makes
 * superdough work unchanged in Node.
 *
 * Must run BEFORE `superdough` is imported, because superdough reads globals at
 * module scope.
 */

import * as nwaa from 'node-web-audio-api';

const injected: string[] = [];

/**
 * Expose node-web-audio-api's Web Audio classes as globals.
 * Only fills in names that are not already defined, so it never clobbers an
 * existing (browser) implementation.
 */
export function installWebAudioGlobals(): readonly string[] {
  const g = globalThis as Record<string, unknown>;
  for (const [name, value] of Object.entries(nwaa)) {
    // Only constructor-like exports (AudioXxxNode, AudioContext, …).
    if (!/^[A-Z]/.test(name)) continue;
    if (g[name] !== undefined) continue;
    g[name] = value;
    injected.push(name);
  }
  return injected;
}

export function getInjectedGlobals(): readonly string[] {
  return injected;
}

export type { OfflineAudioContext } from 'node-web-audio-api';
