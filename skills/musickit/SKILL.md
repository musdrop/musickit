---
name: musickit
description: Compose, modify, verify and render music in a MusicKit project (TypeScript + Strudel). Use when the user asks for a song, loop, jingle, score, soundtrack, sound effect or any musical change in a project containing music.config.ts, or when they mention MusicKit, Strudel patterns, or rendering WAV/MIDI from code.
---

# MusicKit

Music in this project is **TypeScript source that compiles to a Render Plan and
then to audio**. You edit code, then verify with commands. There is no GUI to
drive and no AI service to call.

## Non-negotiables

- Music source is the single source of truth. **Never edit `out/` or
  `.musickit/cache/`** — both are derived.
- **One Strudel cycle = one bar.** Bar indices are 0-based in code and CLI,
  1-based only in the Studio. Ranges are half-open `[from, to)`.
- Every composition declares `bars`. There is no open-ended piece.
- **Never claim success without running the verification loop.**

## Verification loop (do this every time)

```bash
npx musickit check                 # 1. does it parse and validate?
npx musickit inspect <id>          # 2. do the tracks have the events you expect?
npx musickit events <id> --track <t> --from-bar N --to-bar M
npx musickit render <id> --stems   # 3. does it produce audio?
npx musickit analyze out/<id>.wav  # 4. is it clipping / silent / sane?
```

Step 2 catches the most common failure: a track that silently produces zero
events. Step 4 catches the second most common: a chord track that clips.

## Writing a composition

```ts
import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'my-song', title: 'My Song',
  bpm: 96, timeSignature: { numerator: 4, denominator: 4 },
  bars: 16, seed: 42,
  sections: [defineSection({ id: 'intro', name: 'Intro', startBar: 0, bars: 4 })],
  tracks: [
    defineTrack({
      id: 'bass', name: 'Bass', type: 'instrument', gainDb: -6,
      pattern: strudelPattern(note('c2 ~ g2 ~').s('triangle').lpf(600)),
    }),
  ],
});
```

Sections are **metadata only** — they do not change what plays. Use Strudel
`arrange([bars, pattern, ...])` per track to make a form audible.

## Mixing rules that actually bite

- `gainDb` **multiplies** with any `.gain()` in the pattern.
- A 3-note chord peaks ~**9.5 dB** hotter than a single note at the same gain.
- Do not guess levels — render stems and measure:

```bash
npx musickit render my-song --stems
npx musickit analyze out/stems/piano.wav --json
```

Aim for peak around −10 to −20 dBFS per track and leave 2–3 dB headroom on the
mix. If the mix clips, lower the loudest track, not all of them.

## Available sounds

Synth voices: `triangle`, `sine`, `sawtooth`, `square`; noise: `white`, `pink`,
`brown`. **No bundled drum samples** — synthesise percussion or register files
under `public/samples/`. Do not invent sample ids.

## Known traps

| Symptom | Cause |
| --- | --- |
| Track has 0 events | Bad pattern; `withSeed(42, pat)` passed a number instead of a function (use our wrapper or `.seed(42)`); `arrange` counts sum short |
| Mix clips | Chord track at single-note gain — lower its `gainDb` |
| Outro is silent | `arrange` bar counts sum to less than `bars` |
| `EVENTS_BEYOND_LENGTH` | `arrange` counts sum to more than `bars` |
| WAV hash differs between renders | Expected if `.room()`/`.delay()` is used — superdough randomises reverb IRs. Compare tolerances, not hashes |

## Editing an existing piece

Change only the tracks and sections involved. Keep `id`, `bpm`, `bars` and
unrelated tracks untouched. Re-run the verification loop and compare event
counts before/after.

## Reference

- [composition-api.md](references/composition-api.md) — every field, validation rules, diagnostic codes
- [strudel-patterns.md](references/strudel-patterns.md) — mini-notation, voices, seeded randomness
- [arrangement.md](references/arrangement.md) — sections vs `arrange`, common form bugs
- [cli.md](references/cli.md) — every command, JSON shapes, error types
