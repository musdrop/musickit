# MusicKit

**Make music with code.** A framework for composing, previewing and rendering
music with coding agents.

MusicKit lets you describe a complete piece — tracks, form, instruments,
effects — as TypeScript, then verify it, preview it and render it to WAV/MIDI.
It ships no AI service of its own: it is designed so Claude Code, Codex, Cursor
or any coding agent can create and change music by reading and editing files.

Think of it as Remotion, but for music.

---

## Status: Phase 0–3 complete

| Phase | Scope | State |
| --- | --- | --- |
| 0 | Core technical validation (Strudel, offline rendering) | **done** |
| 1 | Composition SDK + Strudel adapter + Render Plan | **done** |
| 2 | Music Studio (timeline, piano roll, transport) | not started |
| 3 | Rendering, WAV, MIDI, stems, analysis | **done** |
| 4 | Agent toolchain (AGENTS.md, Skill, docs) | **done** |

The CLI, SDK, renderer and analyzer are working and tested. The web Studio is
not built yet — see [docs/phase-0-validation.md](docs/phase-0-validation.md) and
the roadmap note below.

## Quick start

```bash
pnpm install

# from an example project
cd examples/multitrack-song
node ../../packages/cli/bin/musickit.js check
node ../../packages/cli/bin/musickit.js inspect midnight-drive
node ../../packages/cli/bin/musickit.js render midnight-drive --stems
```

## Writing a composition

```ts
import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'midnight-drive',
  title: 'Midnight Drive',
  bpm: 96,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 16,
  seed: 42,

  sections: [
    defineSection({ id: 'intro', name: 'Intro', startBar: 0, bars: 4 }),
    defineSection({ id: 'verse', name: 'Verse', startBar: 4, bars: 4 }),
  ],

  tracks: [
    defineTrack({
      id: 'bass',
      name: 'Bass',
      type: 'instrument',
      color: '#0D9488',
      gainDb: -4.7,
      pattern: strudelPattern(note('c2 ~ g2 ~').s('triangle').lpf(520)),
    }),
  ],
});
```

Strudel owns notes, rhythm, harmony, parameters and sampling. MusicKit owns
registration, track identity, finite length, form metadata, assets and
rendering.

## CLI

```
musickit check                 validate the project
musickit list                  list compositions
musickit inspect <id>          per-track event counts, pitch ranges, sections
musickit events <id>           query notes in a bar range
musickit render <id>           render WAV (+ --stems)
musickit export <id>           export MIDI
musickit analyze <file.wav>    peak / RMS / clipping / silence
musickit doctor                environment check
```

Every command supports `--json`: stdout carries only JSON, logs go to stderr,
and failures exit non-zero with a stable `error.type`. That contract is what
makes the CLI reliable for an agent to parse.

## Architecture

```
packages/
  core/       project types, Composition SDK, time units, validation
  strudel/    Strudel adapter: pattern queries, event conversion, seeds
  audio/      headless Web Audio bootstrap, samples, analysis primitives
  renderer/   offline rendering, WAV encoding, stem export
  analyzer/   symbolic + audio analysis
  cli/        command line interface
types/        type declarations for Strudel / superdough (they ship none)
docs/         validation findings and behavioural notes
skills/       Agent Skill
examples/     runnable example projects
```

Data flow:

```
Composition (TS)  ->  Render Plan (events)  ->  Audio (WAV)  ->  Analysis
                          |                        |
                     Studio timeline          MIDI export
```

The **Render Plan** is the derived, immutable description of one revision. The
Studio, renderer, analyzer and exporters all consume the same revision so audio
and visuals cannot drift apart.

## Design notes worth knowing

These came out of Phase 0 measurement, not guesswork. They are the things most
likely to surprise someone:

- **Rendering runs natively in Node.** No headless Chromium, no Playwright.
  `node-web-audio-api` plus small `window`/`document` shims are enough to run
  superdough through `OfflineAudioContext`.
- **One AudioContext per process.** superdough caches effect nodes per context,
  so each render (mix or stem) runs in its own worker. This is a hard
  constraint, not an optimisation.
- **Strudel's `withSeed(n, pat)` takes a function.** Passing a number silently
  produces an empty pattern. Our wrapper accepts a number; the trap is pinned by
  a test.
- **`arrange` with a rest silences everything.** A single `s('~')` segment makes
  the whole pattern return zero events. Use `.mask('<0 0 1 1>')` to gate.
- **`gainDb` multiplies pattern `.gain()`.** A three-note chord peaks ~9.5 dB
  hotter than one note at the same gain.
- **WAV output is not byte-reproducible.** superdough generates reverb impulse
  responses with `Math.random()`. The Render Plan *is* fully deterministic.

Read more: [mixing](docs/mixing.md), [reproducibility](docs/reproducibility.md),
[Phase 0 validation](docs/phase-0-validation.md).

## Development

```bash
pnpm install
pnpm typecheck       # all packages
pnpm test            # all packages (99 tests)
```

Node 22+ is required: the source runs directly via native TypeScript stripping,
so there is no build step during development.

## Roadmap

- **Music Studio** (Phase 2) — browser timeline, piano roll, waveform, transport.
  The Render Plan and analysis primitives it needs already exist.
- **Sample registration UI** — `public/samples/` loading is implemented in
  `@musickit/audio` but not yet wired to a project-level manifest.
- **Seeded reverb IRs** — to make WAV renders byte-reproducible.
- **Content-addressed cache** — `.musickit/cache/` keyed by revision.

## License

Strudel and superdough are **AGPL-3.0-or-later**. MusicKit integrates them
directly and is therefore licensed **AGPL-3.0-or-later**. See
[docs/licensing.md](docs/licensing.md) — this is a real obligation, not a
formality, and it affects how this project can be distributed or offered as a
networked service.
