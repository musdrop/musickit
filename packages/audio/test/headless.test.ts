import { describe, expect, it } from 'vitest';
import { createEmitter, installDomShim, isDomShimInstalled } from '../src/headless/dom-shim.ts';
import { installWebAudioGlobals } from '../src/headless/webaudio-globals.ts';

describe('dom shim', () => {
  it('provides the event methods superdough probes for', () => {
    const emitter = createEmitter();
    expect(typeof emitter.addEventListener).toBe('function');
    expect(typeof emitter.removeEventListener).toBe('function');
    expect(typeof emitter.dispatchEvent).toBe('function');
  });

  it('delivers events to registered listeners', () => {
    const emitter = createEmitter();
    const seen: string[] = [];
    emitter.addEventListener('mousemove', (e) => {
      seen.push((e as { type: string }).type);
    });
    emitter.dispatchEvent({ type: 'mousemove' });
    expect(seen).toEqual(['mousemove']);
  });

  it('stops delivering after removeEventListener', () => {
    const emitter = createEmitter();
    let count = 0;
    const listener = () => {
      count++;
    };
    emitter.addEventListener('message', listener);
    emitter.dispatchEvent({ type: 'message' });
    emitter.removeEventListener('message', listener);
    emitter.dispatchEvent({ type: 'message' });
    expect(count).toBe(1);
  });

  it('is idempotent and exposes window/document globally', () => {
    const first = installDomShim();
    const second = installDomShim();
    expect(first).toBe(second);
    expect(isDomShimInstalled()).toBe(true);

    const g = globalThis as Record<string, unknown>;
    expect(g['window']).toBeDefined();
    expect(g['document']).toBeDefined();
    // @strudel/pattern calls document.addEventListener at import time.
    expect(typeof (g['document'] as { addEventListener?: unknown }).addEventListener).toBe(
      'function',
    );
  });
});

describe('web audio globals', () => {
  it('exposes the constructors superdough constructs directly', () => {
    installWebAudioGlobals();
    const g = globalThis as Record<string, unknown>;
    // These four are the ones superdough/news the most.
    for (const name of ['OfflineAudioContext', 'GainNode', 'ChannelMergerNode', 'BiquadFilterNode']) {
      expect(typeof g[name], `${name} should be a global`).toBe('function');
    }
  });
});
