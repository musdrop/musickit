/**
 * Headless DOM shims.
 *
 * Phase 0 finding: superdough and @strudel/pattern probe browser globals at
 * import time. They need:
 *
 *   - `window.addEventListener` / `removeEventListener` (superdough message bus,
 *     @strudel/pattern mousemove wiring)
 *   - `document.addEventListener` (@strudel/pattern)
 *   - `window` as a scratch object for cached reverb impulse responses
 *
 * Nothing else from the DOM is required. This module provides the *minimum*
 * surface, deliberately not a DOM emulation, and is imported only on the
 * headless (Node) path.
 */

type Listener = (event: unknown) => void;

interface Emitter {
  addEventListener(type: string, fn: Listener): void;
  removeEventListener(type: string, fn: Listener): void;
  dispatchEvent(event: { type?: string }): boolean;
}

export interface DomShimInstalled {
  readonly window: Emitter;
  readonly document: Emitter;
}

export function createEmitter(): Emitter {
  const listeners = new Map<string, Listener[]>();
  return {
    addEventListener(type, fn) {
      const existing = listeners.get(type);
      if (existing) existing.push(fn);
      else listeners.set(type, [fn]);
    },
    removeEventListener(type, fn) {
      const existing = listeners.get(type);
      if (!existing) return;
      listeners.set(
        type,
        existing.filter((f) => f !== fn),
      );
    },
    dispatchEvent(event) {
      for (const fn of listeners.get(event?.type ?? '') ?? []) fn(event);
      return true;
    },
  };
}

let installed: DomShimInstalled | undefined;

/**
 * Install the shims. Idempotent: repeated calls return the same emitters, so
 * listeners registered by earlier modules are not orphaned.
 */
export function installDomShim(): DomShimInstalled {
  if (installed) return installed;

  const g = globalThis as Record<string, unknown>;
  const windowEmitter = createEmitter();
  const documentEmitter = createEmitter();

  const win = windowEmitter as Emitter & Record<string, unknown>;
  win['document'] = documentEmitter;
  win['navigator'] = (g['navigator'] as unknown) ?? { userAgent: 'musickit-node' };

  g['window'] = win;
  g['document'] = documentEmitter;
  g['navigator'] ??= { userAgent: 'musickit-node' };

  installed = { window: windowEmitter, document: documentEmitter };
  return installed;
}

export function isDomShimInstalled(): boolean {
  return installed !== undefined;
}
