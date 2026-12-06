# Licensing

This document records the licensing position. It is engineering diligence, not
legal advice — confirm with counsel before commercial distribution.

## Verified dependency licenses

| Package | Version | License |
| --- | --- | --- |
| `@strudel/core` | 1.3.0 | AGPL-3.0-or-later |
| `@strudel/mini` | 1.3.0 | AGPL-3.0-or-later |
| `superdough` | 1.4.0 | AGPL-3.0-or-later |
| `node-web-audio-api` | 2.3.0 | MIT |
| `commander` | 12.x | MIT |
| `zod` | 3.x | MIT |

License fields read from each package's `package.json` in the installed
dependency tree.

## Why MusicKit is AGPL-3.0-or-later

MusicKit imports Strudel and superdough directly and combines them into a single
program: pattern data from Strudel is compiled into a Render Plan and passed
straight into superdough's synthesis graph, in one process, as one work.

Splitting the code into separate npm packages does **not** by itself remove the
obligation (spec §19.2 makes the same point). Because the combined work is
distributed, the AGPL's source-availability and downstream-licensing terms
apply, and MusicKit therefore adopts the same license rather than attempting a
weaker one.

### What this means in practice

- Redistributing MusicKit, or a product built on it, requires making the
  corresponding source available under the AGPL.
- **Offering it as a network service** triggers AGPL §13: users interacting with
  it remotely must be offered the source. This is the clause most often
  overlooked by hosted products.
- Modifications must be released under the same terms.

If a permissively licensed or closed distribution is required, the realistic
option is to replace the Strudel/superdough layer — which is exactly why the
engine sits behind `PatternAdapter` and the `@musickit/strudel` package boundary
(§8.2). That boundary is a licensing escape hatch as much as an architectural
one; note that it only helps if the Strudel dependency is actually removed, not
merely wrapped.

## Audio assets

Samples, soundfonts and multisample instruments carry their **own** copyright
and distribution terms, independent of the software license. Before adding
anything under `public/samples/`:

- record the source, author and license
- record whether redistribution is permitted
- record a file hash

The asset manifest format anticipated by the spec (§9.4) has fields for
`license`, source and hash. **The first version ships no bundled samples** —
the example project synthesises all percussion — precisely to avoid shipping
audio of uncertain provenance.

## Follow-up

- Add a machine-readable asset license manifest to the scaffold.
- Verify licenses of any Strudel sub-packages added later; the `@strudel/*`
  family is not guaranteed to be uniform.
- Re-check at each dependency upgrade; a license change upstream is silently
  breaking for a project that has not been audited.
