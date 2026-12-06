# Mixing: how `gainDb` actually behaves

This document records behaviour that was **measured**, not assumed. It exists
because an agent tuning a mix from the source alone will otherwise get it wrong
in a specific, repeatable way.

## The rule

```
event gain = dbToGain(track.gainDb ?? 0) × (pattern .gain() ?? 1)
```

Both factors multiply. Consequences:

1. **A track's `gainDb` applies even if the pattern never calls `.gain()`.**
   (This was a real bug during development: `gainDb` was silently ignored
   unless the pattern happened to set a gain. It is fixed and covered by a
   regression test.)
2. **A pattern `.gain()` on top of `gainDb` compounds.** Setting
   `gainDb: -6` *and* `.gain(0.5)` yields quarter amplitude, i.e. −12 dB,
   not −6 dB.

## Polyphony costs about 9.5 dB per tripled voice

A three-note chord is not three times louder *per note* — the peak roughly
triples, which is **+9.5 dB** versus a single voice at the same gain.

Measured in `examples/multitrack-song`: the piano track (a triad) needed
`gainDb: -10` to sit at a −10 dBFS peak, while the kick (one voice) needed only
`gainDb: -3` for a comparable peak.

When an agent adds a chord to a track that previously played single notes,
expect the peak to jump ~9.5 dB and compensate.

## Do not tune by ear in code — measure

Guessing gains produced a mix at **0 dBFS with 679 clipping samples**. The
reliable loop is:

```bash
musickit render my-song --stems      # one WAV per track
musickit analyze out/stems/piano.wav --json
```

Target peaks used in the example project (a reasonable starting point):

| Track role      | Target peak |
| --------------- | ----------- |
| kick            | −14 dBFS    |
| snare           | −19 dBFS    |
| hats            | −26 dBFS    |
| bass            | −15 dBFS    |
| chordal keys    | −10 dBFS    |
| pad             | −15 dBFS    |
| lead            | −20 dBFS    |
| percussion      | −20 dBFS    |

This left the full mix at **−2 dBFS peak, 0 clipping samples**.

## Stems are not the mix

Summing all eight stem peaks above would exceed 0 dBFS even though the mix
peaks at −2 dBFS, because the peaks do not coincide in time. Two rules follow:

- A stem peak is a guide to that stem's headroom, not to the mix's level.
- Do not expect `sum(stems) == mix`. Per spec §10.6, stems carry the same event
  data but no shared bus processing.

## Where the target should live

There is no master bus limiter in the first version. Headroom is the
composition's responsibility, so leave ~2–3 dB of peak headroom in the mix.
If the mix clips, lower the loudest stem's `gainDb` — not every track's.
