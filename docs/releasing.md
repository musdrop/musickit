# Releasing

MusicKit publishes six interlinked packages that are versioned together. A
partial or malformed release is worse than no release, so the process is
scripted and verified rather than remembered.

## One-time setup

1. Create the npm organisation `musickit` (or change the scope in every
   `packages/*/package.json`).
2. Create an npm automation token and add it as the `NPM_TOKEN` repository
   secret.

## The release checklist

```bash
# 0. Clean tree on an up-to-date main
git status --porcelain      # must be empty
git pull

# 1. Verify the whole project
pnpm verify

# 2. Bump every package together (they share one version)
node scripts/version.mjs 0.2.0      # or: patch | minor | major

# 3. Prove the tarballs are installable
node scripts/release-check.mjs

# 4. Rehearse the publish
node scripts/publish.mjs --dry-run

# 5. Publish
node scripts/publish.mjs --otp 123456

# 6. Tag
git tag v0.2.0 && git push --tags
```

Or run the **Release** workflow in GitHub Actions, which does 1–5 with
`NPM_CONFIG_PROVENANCE=true` and creates the tag. It refuses a real publish
unless you both uncheck *dry run* and type `publish` in the confirm field.

## Why the scripts, and not the obvious commands

**`pnpm publish`, never `npm publish`.** Only pnpm rewrites `workspace:*`
dependency specifiers into concrete versions. An npm-packed tarball keeps
`workspace:*` and fails to install from the registry. This was caught by
`release-check.mjs` during development, not by reasoning.

**Publish in dependency order.** `core → strudel → audio → analyzer → renderer →
cli`. Consumers installing `@musickit/cli` resolve the others by version range, so
the dependencies must already exist.

**Verify before uploading, not after.** `release-check.mjs` packs every package,
installs the tarballs into a throwaway project outside the workspace, imports
each one, and runs the `musickit` binary. It catches:
- `main`/`exports` pointing at files excluded by `files`
- TypeScript source shipped instead of compiled output
- leftover `workspace:*` specifiers
- an entry file absent from the tarball

**Never publish from a dirty tree.** The script refuses unless
`MUSICKIT_ALLOW_DIRTY=1` is set. A tarball must correspond to a commit.

## After publishing

```bash
# In a directory unrelated to the repo
mkdir /tmp/mk-check && cd /tmp/mk-check
npm init -y
npm i @musickit/cli
npx musickit doctor
```

Then create the GitHub release from the tag.

## If something goes wrong

npm does not allow republishing a version. If a release is broken:

1. Decide whether to **deprecate** (`npm deprecate`) or **unpublish**. Prefer
   deprecation — unpublish breaks anyone already depending on it.
2. Publish a fixed patch: `node scripts/version.mjs patch`.
3. If only some packages published, they are at a version the others do not
   have. Fix forward with a patch release rather than trying to publish a
   mismatched set — `publish.mjs` refuses mismatched versions precisely so this
   cannot happen silently.

## Version policy

All packages share one version, and internal dependencies are pinned to exact
versions rather than ranges. This trades a little duplication for predictability:
a user installing `@musickit/cli@0.2.0` gets exactly the `@musickit/core@0.2.0`
it was tested against.

Before `1.0.0`, minor versions may include breaking changes; patch releases
should not.
