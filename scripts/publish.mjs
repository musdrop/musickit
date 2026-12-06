/**
 * Publish all packages to npm, in dependency order.
 *
 * `pnpm publish` is used — not `npm publish` — because only pnpm rewrites the
 * `workspace:*` dependency specifiers into real version ranges. Publishing with
 * npm ships a tarball that cannot be installed from the registry.
 *
 * Every package is verified first; a partially published release is worse than
 * none, because consumers can install a half-updated set of packages.
 *
 * Usage:
 *   node scripts/publish.mjs --dry-run          full local check, no upload
 *   node scripts/publish.mjs --otp 123456       publish with a 2FA code
 *   node scripts/publish.mjs --tag next         publish under a dist-tag
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packagesDir = join(root, 'packages');

/** Publish order (dependency order) — a dependency must exist first. */
const ORDER = ['core', 'strudel', 'audio', 'analyzer', 'renderer', 'studio', 'cli', 'create-musickit'];

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const otpIndex = argv.indexOf('--otp');
const otp = otpIndex >= 0 ? argv[otpIndex + 1] : undefined;
const tagIndex = argv.indexOf('--tag');
const distTag = tagIndex >= 0 ? argv[tagIndex + 1] : undefined;

function log(message) {
  process.stdout.write(`${message}\n`);
}

function run(command, args, cwd) {
  return execFileSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32' && command !== process.execPath,
    timeout: 600_000,
  });
}

// ------------------------------------------------------------------ preflight
log('Preflight');

// 1. Refuse to publish from a dirty tree: a published artefact must correspond
//    to a commit, otherwise the tarball cannot be reproduced from history.
if (!process.env.MUSICKIT_ALLOW_DIRTY) {
  try {
    const status = execFileSync('git', ['status', '--porcelain'], {
      cwd: root,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    }).trim();
    if (status) {
      log('✗ working tree is dirty; commit or stash first.');
      log('  (set MUSICKIT_ALLOW_DIRTY=1 to override — not recommended for a real release)');
      process.exit(1);
    }
    log('  ✓ working tree clean');
  } catch {
    log('  … git unavailable, skipping cleanliness check');
  }
}

// 2. All packages must share one version — they are released together.
const versions = new Map();
for (const name of ORDER) {
  const manifest = JSON.parse(readFileSync(join(packagesDir, name, 'package.json'), 'utf8'));
  versions.set(name, manifest.version);
}
const uniqueVersions = new Set(versions.values());
if (uniqueVersions.size !== 1) {
  log(`✗ packages have mismatched versions: ${[...uniqueVersions].join(', ')}`);
  log('  run: node scripts/version.mjs <version>');
  process.exit(1);
}
const version = [...uniqueVersions][0];
log(`  ✓ all packages at ${version}`);

// 3. Refuse to overwrite an already-published version.
if (!dryRun) {
  for (const name of ORDER) {
    const manifest = JSON.parse(readFileSync(join(packagesDir, name, 'package.json'), 'utf8'));
    try {
      const published = execFileSync('npm', ['view', `${manifest.name}@${version}`, 'version'], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        shell: process.platform === 'win32' && command !== process.execPath,
      }).trim();
      if (published === version) {
        log(`✗ ${manifest.name}@${version} is already published. Bump the version first.`);
        process.exit(1);
      }
    } catch {
      // Not published yet — expected for a new version.
    }
  }
  log('  ✓ no version conflicts');
}

// 4. The release check must pass before anything is uploaded.
log('\nRelease check');
run(process.execPath, [join(root, 'scripts', 'release-check.mjs')], root);

// -------------------------------------------------------------------- publish
log(`\n${dryRun ? '[dry-run] ' : ''}Publishing ${ORDER.length} packages at ${version}\n`);

for (const name of ORDER) {
  const cwd = join(packagesDir, name);
  const manifest = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));

  // A stale tarball would be picked up by accident; remove before packing.
  for (const file of readdirSync(cwd)) {
    if (file.startsWith('musickit-') && file.endsWith('.tgz')) rmSync(join(cwd, file), { force: true });
  }

  const args = ['publish', '--access', 'public', '--no-git-checks'];
  if (distTag) args.push('--tag', distTag);
  if (otp) args.push('--otp', otp);
  if (dryRun) args.push('--dry-run');

  log(`▸ ${manifest.name}@${manifest.version}`);
  run('pnpm', args, cwd);

  // 校验发布产物确实存在。不同包的入口不同：
  // 编译型包看 dist/index.js，纯 JS 包（create-musickit）看 main 指向的文件。
  const entry = join(cwd, manifest.main ?? 'dist/index.js');
  if (!existsSync(entry)) {
    log(`✗ ${manifest.name}: 入口文件缺失（${manifest.main ?? 'dist/index.js'}）— 中止`);
    process.exit(1);
  }
}

log(`\n✓ ${dryRun ? 'dry-run ' : ''}published ${ORDER.length} packages at ${version}`);
if (!dryRun) {
  log('\nNext:');
  log('  - verify from a clean directory: npm i @musickit/cli && npx musickit doctor');
  log(`  - create a git tag: git tag v${version} && git push --tags`);
}
