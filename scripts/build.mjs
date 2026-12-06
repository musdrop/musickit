/**
 * Deterministic package build.
 *
 * Why this exists instead of relying on `pnpm -r build`:
 *
 * 1. BUILD ORDER. `tsc` resolves cross-package imports through each package's
 *    `exports`, which point at `dist/`. A dependent package therefore cannot
 *    typecheck until its dependency has emitted. `pnpm -r` parallelises by
 *    default and fails; this script builds in topological order.
 *
 * 2. STALE INCREMENTAL STATE. With `composite: true`, `tsc` skips emit when it
 *    believes nothing changed, tracked in `tsconfig.build.tsbuildinfo`. If
 *    `dist/` is deleted but the buildinfo survives, `tsc` reports success and
 *    emits NOTHING — a published package with no files. We always clear both.
 *
 * Usage: node scripts/build.mjs [--force]
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packagesDir = join(root, 'packages');

/** Build order is dependency order. Keep it explicit and readable. */

import { ORDER, NO_BUILD, assertOrderCoversAllPackages } from './package-order.mjs';

function cleanPackage(name) {
  for (const artefact of ['dist', 'tsconfig.build.tsbuildinfo']) {
    rmSync(join(packagesDir, name, artefact), { recursive: true, force: true });
  }
}

function buildPackage(name) {
  const cwd = join(packagesDir, name);
  const manifest = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));

  // Run the package's own `build` script rather than calling tsc directly.
  //
  // Some packages need more than tsc: @musickit/studio also runs `vite build`
  // to produce its frontend bundle. Hard-coding tsc here silently produced a
  // server-only build, and the Studio UI 404'd with no error anywhere.
  const script = manifest.scripts?.build;
  if (!script) {
    throw new Error(`@musickit/${name} has no "build" script in package.json`);
  }

  execFileSync('pnpm', ['run', 'build'], {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  // A build that "succeeds" without emitting is the silent failure this script
  // exists to prevent, so verify the declared entry actually appeared.
  const declared = manifest.main;
  if (declared) {
    const entry = join(cwd, declared);
    if (!existsSync(entry)) {
      throw new Error(
        `Build of @musickit/${name} produced no ${declared} ` +
          '(the path declared as "main" in package.json). ' +
          'This usually means stale incremental state was not cleared, or outDir changed.',
      );
    }
  }
}

function main() {
  const known = readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  // 统一顺序校验：ORDER 必须覆盖 packages/ 下全部包（create-musickit 除外，
  // 它属于 NO_BUILD 但仍需在 ORDER 里以便发布排序）。
  assertOrderCoversAllPackages();

  for (const name of ORDER) {
    // NO_BUILD 的包直接分发 JS 源码，没有编译步骤，跳过。
    if (!known.includes(name) || NO_BUILD.has(name)) continue;
    process.stdout.write(`\n▸ @musickit/${name}\n`);
    cleanPackage(name);
    buildPackage(name);
  }

  process.stdout.write(`\n✓ built ${ORDER.length} packages\n`);
}

try {
  main();
} catch (error) {
  process.stderr.write(`\n✗ build failed: ${error.message}\n`);
  process.exit(1);
}
