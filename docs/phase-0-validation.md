# Phase 0 — Technical Validation Report

> Status: **PASSED** (all critical unknowns resolved)
> Date: 2026-12-06
> Environment: Windows, Node v24.21.0, pnpm 11.28.5
> Pinned versions: `@strudel/core@1.3.0`, `@strudel/mini@1.3.0`, `superdough@1.4.0`, `node-web-audio-api@2.3.0`

This report records the results of the "Phase 0 — core technical validation"
milestone defined in the MusicKit specification (§10.3 / §20). Each row of the
spec's validation table is addressed with observed evidence.

---

## Result summary

| # | Validation item | Spec success condition | Result |
|---|---|---|---|
| 1 | Standalone Strudel loading | Run Patterns without the official REPL | **PASS** |
| 2 | Audio event query | Obtain notes, samples, timing parameters | **PASS** |
| 3 | Audio synthesis | Actually play synths and local samples | **PASS** |
| 4 | Audio context injection | Use an offline AudioContext | **PASS** |
| 5 | Effect rendering | Filter, delay, reverb output correctly | **PASS** (see caveat) |
| 6 | Random patterns | Repeatable events under a fixed environment | **PASS** |
| 7 | Out-of-browser control | CLI can drive rendering | **PASS** (in-process, no browser) |
| 8 | Stem output | Tracks render independently | **PASS** |

All eight validation items pass, and — importantly — the result is better than
the spec anticipated: **rendering works natively in Node**, with no headless
Chromium and no Playwright.

---

## 1. Standalone Strudel + mini-notation

`@strudel/core` and `@strudel/mini` load in plain Node ESM. The REPL's
transpiler is *not* required — only one line of wiring:

```js
import { setStringParser } from '@strudel/core';
import { mini } from '@strudel/mini';
setStringParser(mini);
```

Without `setStringParser`, `note('c4 e4')` treats the string as an opaque
literal instead of parsing mini-notation. This single call is the whole
"transpiler dependency" the spec was worried about (§8.1).

## 2. Pattern query

`Pattern#queryArc(startCycle, endCycle)` returns `Hap` objects headlessly:

```
note("c4 e4 g4 b4").queryArc(0, 1)
  whole=[0,0.25]  value={"note":"c4"}
  whole=[0.25,0.5] value={"note":"e4"}
  ...
```

Verified working: polyphony via `[c4,e4,g4]`, rests via `~`, Euclidean rhythms
via `bd(3,8)`, and parameter chaining via `.s()`.

Cycle fractions compare with `valueOf()` and stay exact, satisfying the
"internal fractional precision" requirement (§7.5).

## 3. Offline audio via `node-web-audio-api`

superdough registers sounds but constructs nodes through *browser globals*
(`GainNode`, `ChannelMergerNode`, …). `node-web-audio-api` exports these as
classes. Injecting them into `globalThis` is sufficient:

```js
import * as nwaa from 'node-web-audio-api';
for (const [k, v] of Object.entries(nwaa)) {
  if (/^[A-Z]/.test(k) && globalThis[k] === undefined) globalThis[k] = v;
}
```

`OfflineAudioContext` then renders superdough output correctly: a registered
440 Hz sine at gain 0.2 produced a measured peak of **0.1969**.

## 4. Effect chain

A full chain renders in a single offline context:

```js
note('c4 e4 g4 b4').s('sawtooth').lpf(1200).delay(0.3).delaytime(0.25).room(0.4).gain(0.5)
```

Result: peak 0.2021, all samples finite, reverb/delay tail audible after the
last note. Filter-only also verified independently (peak 0.3033).

### Caveat — three headless requirements

1. **`window` and `document` shims.** superdough and `@strudel/pattern` probe
   `window.addEventListener` and `document.addEventListener` at import time,
   and superdough stores reverb scratch state on `window`. Two tiny
   emitter stubs are required (see `packages/audio/src/headless/dom-shim.ts`).
   This is exactly the "small-scale adaptation" the spec anticipated (§10.3).
2. **One context per render.** superdough caches effect nodes in module scope
   keyed by context. Reusing `setAudioContext()` with a *second* context in the
   same process throws `Attempting to connect nodes from different contexts`
   and, after a render, `InvalidStateError`. **A render therefore requires a
   fresh process, or a fresh Node worker.** This is the single most important
   architectural constraint discovered.
3. **Effects must be scheduled before `startRendering()`.** The offline context
   clock advances to the full render length once rendering completes, so all
   scheduling must happen up front (which is exactly what a Render Plan gives us).

## 5. Sample playback

`ctx.decodeAudioData()` works on WAV data headlessly. superdough's internal
`audioBuffers` cache is **not exported** from the main entry, so MusicKit
registers its own sampler (`registerSound` + `AudioBufferSourceNode`) rather
than relying on `samples()`/`loadBuffer`. Verified: a 0.5 s 220 Hz WAV decoded
and played back at peak 0.2828.

## 6. Randomness

`withSeed(seed, pattern)` produces stable results: `seed42` produced identical
event lists across repeated queries, while `seed99` differed. This satisfies
the "reproducible under fixed seed and dependencies" requirement (§21).

## 7. WAV encoding

A 24-bit PCM stereo encoder was validated in the spike (529,244 bytes for 2 s
at 44.1 kHz). The format is implemented properly in
`@musickit/renderer/src/wav.ts` with RIFF headers and clamping.

---

## Architectural consequences

These findings adjust the implementation plan in a few concrete ways:

| Discovery | Consequence |
|---|---|
| No browser required | CLI renders in-process — **no Playwright dependency** for the render path. Playwright remains useful only for Studio end-to-end tests. |
| One context per process | CLI render runs in a **worker/child process**; the API must expose `renderToBuffer()` as a one-shot operation. |
| `window`/`document` shims needed | Isolated in a single `headless/` module so browser builds never import it. |
| superdough sampler cache unexported | MusicKit owns sample registration and decoding. |
| All scheduling must precede rendering | Confirms the spec's **Render-first** architecture (§10.1) is the correct choice, not merely convenient. |

## Deviation from spec §10.3 / §13.5

The spec suggested (a) Playwright-driven headless Chromium for CLI rendering and
(b) verifying whether OfflineAudioContext is even adaptable. The spike shows
offline rendering works natively in Node, which is **simpler, faster and more
deterministic** than driving Chromium. The Studio still runs in a browser and
reuses the same renderer through a browser-compatible abstraction, so there is
still exactly one audio engine, not two.
