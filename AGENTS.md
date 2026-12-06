# AGENTS.md

You are working in a **MusicKit** project. Music is written as TypeScript, not
in a GUI. Your job is to read, edit and verify code — exactly like any other
codebase, except the build product is audio.

## Read this first

- **Music source is the single source of truth.** Never edit files in `out/` or
  `.musickit/cache/`; they are derived and will be overwritten.
- **One Strudel cycle = one bar.** Internally and in the CLI, bar indices are
  **0-based**. The Studio shows **1-based** numbers. Ranges are half-open
  `[from, to)`.
- **Every composition must declare `bars`.** There is no open-ended duration.
- **Verify before you finish.** Always run `check`, then `inspect`, then
  `render` (see the workflow below). Never claim a change works without this.

## Project layout

```
music.config.ts or src/index.ts   <- project entry (default-exports defineProject)
src/compositions/*.ts             <- one file per composition
src/tracks/, src/patterns/        <- optional split-out modules
public/samples/                   <- local audio files
out/                              <- render output (NEVER edit)
AGENTS.md                         <- this file
```

A composition may live entirely in one file. Do not split files unless it helps
you reason about them.

## The API in 30 seconds

```ts
import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'my-song',            // ^[a-zA-Z0-9._-]+$
  title: 'My Song',
  bpm: 96,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 16,                 // REQUIRED
  seed: 42,                 // optional, for reproducible randomness
  sections: [defineSection({ id: 'intro', name: 'Intro', startBar: 0, bars: 4 })],
  tracks: [
    defineTrack({
      id: 'bass',
      name: 'Bass',
      type: 'instrument',
      gainDb: -6,           // track level, applied on top of pattern gain
      pattern: strudelPattern(note('c2 ~ g2 ~').s('triangle').lpf(600)),
    }),
  ],
});
```

Full API: [references/composition-api.md](references/composition-api.md)

## Mixing: read this before changing levels

`gainDb` **multiplies** with any `.gain()` in the pattern, and a 3-note chord
peaks about **9.5 dB louder** than one note at the same gain.

Do not guess levels. Measure:

```bash
npx musickit render my-song --stems
npx musickit analyze out/stems/piano.wav --json
```

Details and target levels: [docs/mixing.md](docs/mixing.md)

## Workflow for a new piece

1. **Read the project** — `npx musickit list` and `npx musickit inspect <id>`.
2. **Plan the form** — decide sections, bars and tempo *before* writing patterns.
3. **Write one track at a time.** Keep each track's job singular (kick, bass, pad…).
4. **`npx musickit check`** — fix every error before continuing.
5. **`npx musickit inspect <id>`** — confirm each track has the event count you expect.
   A track with 0 events is usually a typo, not silence by design.
6. **`npx musickit events <id> --track <t> --from-bar 8 --to-bar 12`** — verify the
   notes and timing are actually what you intended.
7. **`npx musickit render <id> --stems`** then **`analyze`** — confirm the audio is
   not clipping, not silent, and at a sane level.
8. **`npx musickit export <id>`** if MIDI is wanted.

## Workflow for a change request

When asked to modify "the chorus" or "the bass":

- Edit **only** the tracks/sections involved. Do not regenerate the whole song.
- Keep `id`, `bpm`, `bars` and unrelated tracks unchanged unless asked.
- Re-run `check` and `inspect`; compare event counts to before.
- If you change a track's chord shape, re-check its level (see mixing above).

## Commands you will use

| Command | Purpose |
| --- | --- |
| `musickit check [--json]` | Validate the whole project |
| `musickit list [--json]` | List compositions |
| `musickit inspect <id> [--json]` | Per-track event counts, pitch ranges, sections |
| `musickit events <id> --track <t> --from-bar N --to-bar M [--json]` | Inspect notes |
| `musickit render <id> [--stems] [-o path] [--json]` | Render WAV |
| `musickit export <id> --format midi [--json]` | Export MIDI |
| `musickit analyze <file.wav> [--json]` | Peak/RMS/clipping/silence report |
| `musickit doctor [--json]` | Environment check |

**All commands support `--json`.** In JSON mode stdout contains only JSON;
logs go to stderr. Errors exit non-zero with a stable `error.type`.

## Hard constraints

- **Do not edit** `out/`, `.musickit/cache/`, or `node_modules/`.
- **Do not invent instruments.** Only built-in Strudel voices are available
  (`sine`, `triangle`, `sawtooth`, `square`, `white`, `pink`, `brown`, …) plus
  sample ids you have actually registered under `public/samples/`.
- **Do not add dependencies** without being asked.
- **Keep composition ids stable** — output filenames derive from them.
- **A WAV render is not byte-reproducible** if you use `.room()` or `.delay()`.
  See [docs/reproducibility.md](docs/reproducibility.md) before writing a
  regression test that hashes audio.

## Verify, don't assume

The failure modes that actually happen, in order:

1. **Silent track** — a pattern typo yields 0 events. `inspect` shows `0 events`.
2. **Ignored level** — a chord track clips. Check `analyze`'s `clippingSamples`.
3. **Wrong length** — `bars` too small truncates your outro; too large adds silence.
4. **Empty randomness** — `withSeed(42, p)` (a number) silently kills the pattern;
   use `withSeed(() => 42, p)` or `.seed(42)`. Our wrapper accepts a number.
5. **Overlapping sections** — `check` reports it; fix `startBar`/`bars`.
6. **`arrange` with a rest silences the whole pattern** — a single `s('~')`
   segment makes every bar return zero events. Gate sections with
   `.mask('<per-bar 0/1>')` instead.

More depth: [references/strudel-patterns.md](references/strudel-patterns.md),
[references/arrangement.md](references/arrangement.md),
[references/cli.md](references/cli.md)
