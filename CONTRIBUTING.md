# Contributing to MusicKit

Thanks for helping. This project has one unusual property: **the build product
is audio**, so "it compiles" is not the same as "it works".

## Setup

```bash
pnpm install     # Node 22+ required (native TypeScript execution)
pnpm verify      # typecheck → tests → build → render smoke test
```

`pnpm verify` is the single command that proves the project is healthy. Run it
before opening a PR. CI runs the same script on Linux and Windows, Node 22 and 24.

## The three rules worth knowing

**1. Test behaviour, not bytes.** Rendered WAV output is *not* byte-reproducible
when a composition uses reverb or delay — superdough generates impulse responses
with `Math.random()`. Assert on the event list, or on audio properties
(peak/RMS/duration/clipping), never on a hash. See
[docs/reproducibility.md](docs/reproducibility.md).

**2. Each render needs its own process.** superdough binds a single
`AudioContext` per process. A second render in the same process throws. That is
why stems run in workers; do not "optimise" that away.

**3. Document the traps you hit.** This stack has several silent-failure modes
(`withSeed(42, p)`, `arrange` with a rest, `gainDb` compounding with `.gain()`).
Each one is pinned by a regression test and explained in
[AGENTS.md](AGENTS.md). If you find a new one, add both.

## Where to make changes

| Area | Package | Notes |
| --- | --- | --- |
| Composition API, validation, time | `@musickit/core` | Keep engine-agnostic |
| Strudel integration | `@musickit/strudel` | The only place that may know `Pattern`/`Hap` |
| Web Audio bootstrap, samples | `@musickit/audio` | Headless shims live in `src/headless/` |
| WAV, stems, worker | `@musickit/renderer` | Stems must stay isolated per process |
| Analysis | `@musickit/analyzer` | Pure functions, no audio context |
| Commands | `@musickit/cli` | Every command needs `--json` |

Adding a dependency requires a reason. The stack is deliberately small.

## Cross-package imports (worth reading)

Package `exports` point at `dist/`, because that is what must be published. Two
consequences:

- **Typecheck** uses `tsconfig.typecheck.json`, which maps `@musickit/*` to
  source, so a fresh clone typechecks before anything is built.
- **Tests** use `vitest.shared.ts` aliases for the same reason. Without them,
  tests would silently exercise a stale `dist/`.

Do not add paths to `tsconfig.base.json`: build configs inherit it, and mapping
to a sibling package's `src` puts files outside `rootDir`.

## Committing

```
<area>: <what changed>

<why it changed, and what you verified>
```

Use `pnpm verify` output as your evidence. Avoid claiming a fix works without it.

## Releasing

Maintainers only. See [docs/releasing.md](docs/releasing.md). In short:

```bash
node scripts/version.mjs 0.2.0
node scripts/release-check.mjs   # packs + installs into a clean project
node scripts/publish.mjs --dry-run
node scripts/publish.mjs
```

Publishing **must** go through `pnpm publish`; `npm publish` leaves
`workspace:*` specifiers in the tarball and produces an uninstallable package.

## Licensing

MusicKit is AGPL-3.0-or-later, because it integrates Strudel and superdough
(also AGPL). Contributions are accepted under the same license. See
[docs/licensing.md](docs/licensing.md) — read it before proposing a change to
the dependency structure.

Do not add audio samples unless you can document their origin and redistribution
terms.
