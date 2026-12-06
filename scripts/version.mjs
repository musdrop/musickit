/**
 * Version bump across all publishable packages.
 *
 * MusicKit's packages are released together and depend on each other, so they
 * must share one version. Independent versions would allow
 * `@musickit/cli@0.2.0` to require `@musickit/core@0.1.0` while `core@0.1.1`
 * floats in the registry — a classic source of "works locally, breaks on
 * install" bugs in monorepos.
 *
 * Usage:
 *   node scripts/version.mjs 0.2.0            set an explicit version
 *   node scripts/version.mjs patch            patch/minor/major bump
 *   node scripts/version.mjs --dry-run 0.2.0  preview without writing
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packagesDir = join(root, 'packages');

/** Publish order (dependency order). */
const ORDER = ['core', 'strudel', 'audio', 'analyzer', 'renderer', 'studio', 'cli', 'create-musickit'];

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const target = args.find((arg) => !arg.startsWith('--'));

if (!target) {
  process.stderr.write('usage: node scripts/version.mjs <version|patch|minor|major> [--dry-run]\n');
  process.exit(2);
}

/** Parse a semver string. Rejects anything more complex than x.y.z. */
function parse(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`not a simple semver version: ${version}`);
  return { major: +match[1], minor: +match[2], patch: +match[3] };
}

function bump(current, kind) {
  const { major, minor, patch } = parse(current);
  switch (kind) {
    case 'patch':
      return `${major}.${minor}.${patch + 1}`;
    case 'minor':
      return `${major}.${minor + 1}.0`;
    case 'major':
      return `${major + 1}.0.0`;
    default:
      return null;
  }
}

const coreManifest = JSON.parse(readFileSync(join(packagesDir, 'core', 'package.json'), 'utf8'));
const currentVersion = coreManifest.version;

const nextVersion =
  bump(currentVersion, target) ?? (parse(target), target);

if (nextVersion === currentVersion) {
  process.stdout.write(`Already at ${currentVersion}; nothing to do.\n`);
  process.exit(0);
}

process.stdout.write(`${dryRun ? '[dry-run] ' : ''}Bumping ${currentVersion} -> ${nextVersion}\n`);

for (const name of ORDER) {
  const manifestPath = join(packagesDir, name, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const before = manifest.version;
  manifest.version = nextVersion;

  if (!dryRun) writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(`  ${manifest.name}: ${before} -> ${nextVersion}\n`);
}

// Keep the root manifest label in sync for tooling that reads it.
const rootManifestPath = join(root, 'package.json');
const rootManifest = JSON.parse(readFileSync(rootManifestPath, 'utf8'));
rootManifest.version = nextVersion;
if (!dryRun) {
  writeFileSync(rootManifestPath, `${JSON.stringify(rootManifest, null, 2)}\n`);
}

if (!dryRun) {
  process.stdout.write('\nUpdating lockfile…\n');
  execFileSync('pnpm', ['install', '--lockfile-only'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32' && command !== process.execPath,
  });
  process.stdout.write(`\n✓ versioned to ${nextVersion}\n`);
} else {
  process.stdout.write('\n[dry-run] no files written\n');
}
