# Reproducibility: what is and is not byte-exact

The spec (§1.2, §21) asks for reproducible output "under fixed dependencies,
sound sources, random seeds and rendering environment". This document states
precisely what is guaranteed, because the honest answer is narrower than
"identical WAV bytes".

## Guaranteed reproducible

**The Render Plan is fully deterministic.** For a fixed composition and fixed
seeds, these are identical across runs and machines:

- the set and order of musical events
- each event's start cycle, duration, pitch, velocity/gain and parameters
- the `revision` hash
- the MIDI export (byte-identical)

Verified: compiling the same composition twice produces byte-identical
`JSON.stringify(events)`, including patterns using `.room()`, `.delay()` and
seed-based randomness such as `degradeBy`.

**Seeded randomness is stable.** `withSeed(42, ...)` yields the same event list
on every run and on every machine; a different seed yields a different list.
See `packages/strudel/src/seed.ts` — note Strudel's `withSeed` takes a
*function*, and passing a number silently produces an empty pattern.

## NOT byte-exact

**Rendered WAV output varies run to run.** Measured on the example project: two
renders of the same revision differed in ~11.5M of 12.1M data bytes, with peak
levels moving between −1.73 and −2.51 dBFS.

Root cause: superdough synthesises its reverb impulse response with
`Math.random()` (`superdough/dist/index.mjs:557`, inside `generateReverb`).
Every render therefore convolves with a different random tail. Any composition
using `.room()` (or `.roomsize()`, `.delay()` with feedback) inherits this.

This is a dependency-level property, not a MusicKit bug, and it is not
something the first version should paper over by shipping a fake
"deterministic" flag.

### What to do when reproducible audio matters

1. **Compare within tolerance, not by hash.** Peak/RMS within ~1 dB, and an
   identical event list, is a meaningful regression test. Byte comparison is not.
2. **Avoid `.room()`/`.delay()` for strict renders.** A dry composition renders
   considerably closer to deterministic (only floating-point summation order
   varies).
3. **Treat the Render Plan as the artifact of record.** Version-control the
   source and the plan; treat WAVs as derived output (spec §17).

## Implications for tests

`packages/renderer/test/render.test.ts` asserts musical properties (audible,
finite, correct duration, expected event count) rather than exact samples. That
is deliberate: a byte-equality assertion here would be flaky.

If strict determinism becomes a requirement, the options are to inject a seeded
PRNG into superdough's reverb generation, or to precompute and ship a fixed
impulse response. Both are tracked as follow-up work rather than silently
attempted.
