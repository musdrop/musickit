# Arrangement: making sections actually sound different

`defineSection` is **metadata**. It draws the ruler and records intent; it does
not modify any track. To change what a track plays across a form, gate the
pattern.

## CRITICAL: `arrange` silently drops everything when a segment is silent

This was measured against Strudel 1.3.0 and is the single most surprising
behaviour in this stack:

```ts
arrange([8, s('~'), 4, note('c5 e5'), 4, s('~')])
// ^ queryArc over ANY bar returns ZERO events, including bars 8-11
```

A silent segment (`s('~')` or `silence`) makes the **entire** pattern return no
events. It does not error; the track just goes quiet everywhere.

| Pattern | Events per bar, 16 bars |
| --- | --- |
| `arrange([8, s('~'), 4, note(...), 4, s('~')])` | `[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]` |
| `arrange([8, silence, 8, note(...)])` | `[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]` |
| `arrange([4, note(...), 12, note(...)])` | all bars non-empty |

**Conclusion: never put a rest in an `arrange` segment.** `arrange` is only safe
when every segment actually plays.

## Use `.mask()` to gate sections instead

`mask` takes a per-bar 0/1 pattern and reliably mutes the 0 bars:

```ts
note('g4 e4 c5 ~')
  .s('triangle')
  .mask('<0 0 0 0 0 0 0 0 1 1 1 1 0 0 0 0>')   // only bars 8-11
```

Each `<...>` value is **one bar**. Verified event counts for the line above:

```
bars [ 0, 4) ->  0 events
bars [ 4, 8) ->  0 events
bars [ 8,12) -> 12 events
bars [12,16) ->  0 events
```

Masks can also mutate gain-style parameters, and `mask` composes with effects in
any order (`...delay().mask()` and `...mask().delay()` both work).

## Two valid arrangement strategies

**A. `arrange` with all segments playing** — for continuous variation:

```ts
arrange([
  8, note('g4 e4 c5 ~').s('triangle'),
  8, note('c5 b4 a4 ~').s('triangle'),
])
```

Bar counts **must sum to `bars`**. Fewer leaves the tail silent; more triggers
the `EVENTS_BEYOND_LENGTH` warning.

**B. Repeating pattern + `mask`** — for "instrument enters in the chorus":

```ts
note('hh*8').mask('<0 0 1 1>')   // silent intro, then plays
```

Prefer (B) when a track is a loop that switches on and off; prefer (A) when the
content itself changes.

## Combining `stack` and `mask`

Layered parts gate independently:

```ts
stack(
  note('c2').mask('<0 1 1 1>'),      // bass enters bar 2
  note('hh*4').mask('<0 0 1 1>'),    // hats enter bar 3
)
```

## Verify the form

```bash
npx musickit events my-song --track lead --from-bar 0 --to-bar 8    # expect 0
npx musickit events my-song --track lead --from-bar 8 --to-bar 12   # expect notes
```

`npx musickit inspect my-song` also reports `firstEventBar` / `lastEventBar` per
track, which catches a pattern that is silent when it should not be.

## Common mistakes

| Symptom | Cause |
| --- | --- |
| Whole track silent | An `arrange` segment contains a rest — see above |
| Everything silent after bar N | `arrange` bar counts sum to less than `bars` |
| `EVENTS_BEYOND_LENGTH` warning | `arrange` counts sum to more than `bars` |
| Mask blocks the wrong bars | `<...>` gives one value per **bar**, not per beat |
| Section "changes" but audio does not | Only `defineSection` metadata was edited |
