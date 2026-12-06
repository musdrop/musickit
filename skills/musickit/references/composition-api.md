# Composition API reference

Source: `@musickit/core` (types, validation) and `@musickit/strudel` (engine).

## `defineComposition(input)`

Validates and returns a `Composition`. Throws `CompositionValidationError` with
a full list of issues, so one bad field does not hide the next.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | `string` | yes | `^[a-zA-Z0-9._-]+$`; used in output filenames |
| `title` | `string` | yes | Display name |
| `bpm` | `number` | yes | > 0, ≤ 1000. Fixed for the whole piece in v1 |
| `timeSignature` | `{numerator, denominator}` | no | Defaults to 4/4 |
| `bars` | `number` | **yes** | Positive integer. Total musical length |
| `seed` | `number` | no | Composition-level seed for reproducibility |
| `description` | `string` | no | Shown in the Studio |
| `tracks` | `Track[]` | yes | At least one |
| `sections` | `Section[]` | no | Metadata + visualization only |

Validation beyond Zod: duplicate track ids, duplicate section ids, a section
extending past `bars`, and overlapping sections are all rejected.

## `defineTrack(input)`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Unique within the composition |
| `name` | `string` | Display name |
| `type` | `"instrument" \| "sample"` | Determines Studio inspector (piano roll vs waveform) |
| `color` | `string` | Hex, e.g. `"#2563EB"` |
| `instrument` | `string` | Optional logical instrument name |
| `gainDb` | `number` | −96…24. **Multiplies** with pattern `.gain()` |
| `pan` | `number` | −1…1 |
| `pattern` | `MusicPattern` | Wrap with `strudelPattern(...)` |
| `params` | `Record<string, unknown>` | Merged into every event of this track |

## `defineSection(input)`

`{ id, name, startBar, bars, color? }`. `startBar` is 0-based.

**Sections are metadata.** They draw the arrangement ruler and describe form;
they do **not** change what a pattern plays. To make a section musically
different, write different patterns per region — see
[arrangement.md](arrangement.md) and Strudel's `arrange`.

## `defineProject(input)`

`{ compositions: Composition[] }`. A project may hold many compositions; the
Studio lists all of them. Composition ids must be unique.

## Patterns

`strudelPattern(...)` wraps a Strudel pattern into MusicKit's engine-agnostic
handle. Import Strudel helpers from `@musickit/strudel`, not from
`@strudel/core` directly, so the mini-notation parser is installed for you.

```ts
import { note, s, stack, arrange, withSeed, strudelPattern } from '@musickit/strudel';
```

## Time units (`@musickit/core`)

```ts
secondsPerBar(96)                        // 2.5
compositionDurationSeconds(64, 96)       // 160
barRangeToSeconds(8, 16, 96)             // { startSeconds: 20, endSeconds: 40 }
displayBar(0)                            // 1
```

One Strudel cycle is one bar. Internal timing keeps exact fractions; seconds are
computed only when producing a Render Plan or an export.

## Gain helpers

```ts
dbToGain(-6)    // 0.501...
gainToDb(0.5)   // -6.02...
clampPan(2)     // 1
```

## The Render Plan

`compileComposition(composition)` returns `{ plan?, diagnostics }`. It never
throws for a broken track — it records a diagnostic and continues, so the Studio
can keep the last good revision.

```ts
{
  compositionId, revision, bpm, timeSignature, bars,
  durationSeconds,   // musical length, excludes tail
  tailSeconds,       // extra rendered time for effect decay
  tracks: [{ id, name, type, color, instrument, gainDb, pan, eventCount }],
  assets: [],
  events: [{
    id, trackId, type: 'note'|'sample'|'control',
    startCycle, durationCycles, startSeconds, durationSeconds,
    pitch?, frequency?, gain?, pan?, instrumentId?, sampleId?,
    params   // raw engine parameters, preserved verbatim
  }]
}
```

`revision` is a content hash of the musical definition. It changes when bpm,
bars, time signature, seed, tracks or their levels change.

### Diagnostic codes

| Code | Severity | Meaning |
| --- | --- | --- |
| `TRACK_PATTERN_FAILED` | error | Pattern threw during evaluation |
| `TRACK_EMPTY` | warning | Track produced 0 events |
| `EVENTS_BEYOND_LENGTH` | warning | Events start after the declared `bars` |
| `COMPOSITION_STRUCTURE` | error | Structural problem found by `check` |
