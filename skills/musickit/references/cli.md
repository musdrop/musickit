# CLI reference

Every command supports `--json`. In JSON mode stdout carries **only** a JSON
document; all logs go to stderr. Failures exit non-zero with a stable
`error.type`.

```
{ "success": true,  "data": { ... }, "warnings": [...] }
{ "success": false, "error": { "type": "...", "message": "...", "hint": "..." } }
```

## Error types

| Type | Meaning |
| --- | --- |
| `PROJECT_NOT_FOUND` | No MusicKit project at or above the working directory |
| `PROJECT_LOAD_FAILED` | The entry module threw while importing |
| `VALIDATION_FAILED` | Composition/pattern validation failed |
| `COMPOSITION_NOT_FOUND` | Unknown composition id |
| `TRACK_NOT_FOUND` | Unknown track id |
| `RENDER_FAILED` | Rendering produced an unusable result |
| `USAGE_ERROR` | Bad arguments |
| `INTERNAL_ERROR` | Unexpected failure |

## `musickit check`

```bash
musickit check --json
```

```json
{ "success": true, "compositions": 1, "tracks": 8, "events": 423,
  "errors": [], "warnings": [] }
```

Exits 1 if any error is present. Reports **all** problems, not just the first.

## `musickit list`

```bash
musickit list --json
```

Lists id, title, bpm, bars, track/section counts and seed.

## `musickit inspect <composition>`

```bash
musickit inspect midnight-drive --json
```

```json
{ "id": "midnight-drive", "bpm": 96, "bars": 16, "durationSeconds": 40,
  "revision": "befcc7725a151646", "totalEvents": 423,
  "sections": [{ "id": "intro", "startBar": 0, "bars": 4, "endBar": 4 }],
  "tracks": [{ "id": "kick", "eventCount": 64, "pitchRange": [36, 36],
               "firstEventBar": 4, "lastEventBar": 15 }] }
```

The fastest way to spot a silent track (`eventCount: 0`).

## `musickit events <composition>`

```bash
musickit events midnight-drive --track piano --from-bar 16 --to-bar 24 --json
```

Bar ranges are **0-based and half-open** `[from, to)`. `--limit` (default 500)
caps output; the response reports `total`, `returned` and `truncated`.

Each event: `bar`, `barDisplay`, `startSeconds`, `durationSeconds`, `type`,
`pitch`, `note`, `sample`, `gain`, `pan`.

## `musickit render <composition>`

```bash
musickit render midnight-drive                        # -> out/midnight-drive.wav
musickit render midnight-drive --stems                # + out/stems/<track>.wav
musickit render midnight-drive --stem piano --stem bass
musickit render midnight-drive --sample-rate 48000 --bit-depth 24 --tail 3
musickit render midnight-drive --no-analyze
```

Also writes `<name>.analysis.json`. Each stem is rendered in its own isolated
processor — this is required, not an optimisation (superdough binds one
AudioContext per process).

Default: 48 kHz, 24-bit, stereo.

## `musickit export <composition>`

```bash
musickit export midnight-drive --format midi
```

Writes `out/<id>.mid`: format 1, 960 PPQ, one track per composition track plus a
conductor track. Only pitched events are exported; sample-only hits and all
effects are omitted, and the command reports how many were skipped.

## `musickit analyze <file.wav>`

```bash
musickit analyze out/midnight-drive.wav --json
```

Reports `peakDbfs`, `rmsDbfs`, `integratedLufs` (**approximate** — unweighted
RMS, not certified BS.1770), `clippingSamples`, `silenceRatio`, `dcOffset`,
`stereoBalanceDb`, plus human-readable `warnings`.

## `musickit doctor`

Checks Node version, the Web Audio implementation, superdough and project
discovery.

## JSON parsing caveat

Strudel prints a banner with `console.log` at import time. The CLI redirects
stray stdout writes to stderr in `--json` mode, so

```bash
musickit check --json | jq .success
```

is safe. If you invoke the library directly rather than via the CLI, install the
same guard (`packages/cli/src/stdout-guard.ts`) before importing Strudel.
