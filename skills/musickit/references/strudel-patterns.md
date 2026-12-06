# Strudel patterns in MusicKit

MusicKit does not replace Strudel. Notes, rhythm, harmony, parameters and
sampling are all Strudel's job; MusicKit adds project structure and rendering.

Import from `@musickit/strudel` — it installs the mini-notation parser for you.

```ts
import { note, s, stack, arrange, withSeed, strudelPattern } from '@musickit/strudel';
```

## Mini-notation essentials

| Syntax | Meaning | Example |
| --- | --- | --- |
| space | sequence in one bar | `"c4 e4 g4 b4"` |
| `~` | rest | `"c2 ~ g2 ~"` |
| `[a,b,c]` | chord (simultaneous) | `"[c4,e4,g4]"` |
| `*n` | repeat n times per bar | `"hh*8"` |
| `<a b>` | one per bar, alternating | `"<c4 d4>"` |
| `a(n,m)` | Euclidean rhythm | `"bd(3,8)"` |

## One bar per cycle

A MusicKit pattern is evaluated with **1 cycle = 1 bar**. A 4/4 bar at 96 BPM is
2.5 s. `"c4 e4 g4 b4"` places four quarter notes in bar 1 and repeats.

## Voices available without samples

`triangle`, `sine`, `sawtooth`, `square`, plus noise: `white`, `pink`, `brown`.

```ts
note('c2 ~ g2 ~').s('triangle').lpf(520)     // bass
note('[c4,eb4,g4]').s('sawtooth').lpf(1800)  // keys
s('white').decay(0.09).sustain(0).gain(0.5)  // snare-ish
```

There are **no bundled drum samples** in v1. Either synthesise percussion (as
the example does) or register real files under `public/samples/`.

## Common parameters

`gain`, `pan`, `attack`, `decay`, `sustain`, `release`, `lpf`, `hpf`, `room`,
`roomsize`, `delay`, `delaytime`, `speed`, `velocity`.

## Reproducible randomness

```ts
// Our wrapper accepts a plain number:
withSeed(42, s('hh*4').degradeBy(0.3))

// Strudel's own form needs a FUNCTION:
withSeed(() => 42, pat)      // correct
pat.seed(42)                 // also correct
withSeed(42, pat)            // WRONG: silently yields zero events
```

Always import `withSeed` from `@musickit/strudel`, which normalises this.

Prefer deriving per-track seeds so muting one track does not change another's
randomness:

```ts
import { deriveTrackSeed } from '@musickit/strudel';
```

## Layering

```ts
stack(
  note('c2').s('sine').struct('x ~ ~ ~'),
  note('g1').s('sine').slow(4),
)
```

`stack` plays patterns simultaneously; each keeps its own `whole` span. A note
held by `.slow(4)` lasts four bars and is **one event**, not four — MusicKit
queries the full span, so it is not re-triggered each bar.

## Debugging a pattern

```bash
npx musickit events my-song --track bass --from-bar 0 --to-bar 2
```

If this prints nothing, the pattern is silent. Common causes: a rest covering
the bar, a `withSeed(42, …)` mistake, or `arrange` regions not covering the bar.
