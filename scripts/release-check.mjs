/**
 * Release smoke test.
 *
 * Packs every publishable package into a tarball, then installs those tarballs
 * into a throwaway project OUTSIDE the monorepo. This is the only way to catch
 * the class of bug that actually breaks npm releases:
 *
 *   - `main`/`exports` pointing at files excluded by `files`
 *   - TypeScript source mistakenly shipped instead of compiled output
 *   - workspace:* specifiers leaking into a published manifest
 *   - a sibling package resolving to node_modules but not being installed
 *
 * The check is intentionally done from an isolated directory with no access to
 * the workspace, so a green result means a consumer's install would work.
 *
 * Usage: node scripts/release-check.mjs
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packagesDir = join(root, 'packages');

/** Publish order is dependency order — a dependency must publish first. */

import { ORDER, assertOrderCoversAllPackages } from './package-order.mjs';
const results = [];
let failed = false;

function log(message) {
  process.stdout.write(`${message}\n`);
}

function fail(message) {
  failed = true;
  process.stderr.write(`  ✗ ${message}\n`);
}

function pass(message) {
  process.stdout.write(`  ✓ ${message}\n`);
}

/**
 * 判断某个 tgz 文件是否属于指定包。
 *
 * pnpm pack 的产物文件名规则：
 *   @musickit/core        -> musickit-core-0.1.0.tgz   （去掉 @ 和 /）
 *   create-musickit       -> create-musickit-0.1.0.tgz （无 scope，原样）
 *
 * 所以不能统一用 `musickit-` 前缀匹配——create-musickit 会漏掉。
 * 这里从 package.json 的 name 推导真实前缀，避免硬编码。
 */
function isTarballFor(file, packageDirName) {
  if (!file.endsWith('.tgz')) return false;
  try {
    const manifest = JSON.parse(
      readFileSync(join(packagesDir, packageDirName, 'package.json'), 'utf8'),
    );
    // @scope/name -> scope-name ; name -> name
    const expectedPrefix = manifest.name.replace(/^@/, '').replace('/', '-');
    return file.startsWith(`${expectedPrefix}-`);
  } catch {
    return false;
  }
}

/** Pack one package and return the tarball path. */
function pack(name) {
  const cwd = join(packagesDir, name);

  // `pnpm pack` — NOT `npm pack`. pnpm rewrites `workspace:*` dependency
  // specifiers to real version ranges at pack time; npm leaves them verbatim,
  // which produces a tarball that cannot be installed from the registry.
  // Publishing therefore has to go through pnpm, and this check must exercise
  // the same tool the publisher uses.
  execFileSync('pnpm', ['pack'], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });

  const tarball = readdirSync(cwd).find(
    (file) => isTarballFor(file, name),
  );
  if (!tarball) throw new Error('pnpm pack produced no tarball');
  return join(cwd, tarball);
}

/** Inspect a tarball's manifest without installing it. */
function inspectTarball(tarballPath, name) {
  const raw = execFileSync('tar', ['-xzOf', tarballPath, 'package/package.json'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  const manifest = JSON.parse(raw);

  // 1. Entry points must not point at TypeScript source.
  //
  // Exception: a package that ships plain JavaScript really does publish its
  // source — `create-musickit` is JS with no build step, so `./src/index.js`
  // is its final artefact, not an unbuilt file. Only .ts (and .tsx/.mts) are
  // disqualifying.
  const entry = manifest.main ?? manifest.exports?.['.']?.import ?? '';
  const pointsAtTypeScript = /\.(ts|tsx|mts|cts)$/.test(entry);
  if (pointsAtTypeScript) {
    fail(`${name}: main/exports points at TypeScript source (${entry}) — consumers cannot import this`);
  }

  // 2. No workspace protocol may survive into a published manifest.
  for (const [dep, version] of Object.entries(manifest.dependencies ?? {})) {
    if (String(version).startsWith('workspace:')) {
      fail(`${name}: dependency "${dep}" still uses workspace:* — npm install would fail`);
    }
  }

  // 3. The declared entry file must actually be in the tarball.
  if (entry) {
    const members = execFileSync('tar', ['-tzf', tarballPath], {
      encoding: 'utf8',
      shell: process.platform === 'win32',
    })
      .split('\n')
      .map((line) => line.trim().replace(/^package\//, ''));

    const normalised = entry.replace(/^\.\//, '');
    if (!members.includes(normalised)) {
      fail(`${name}: declared entry "${entry}" is not present in the tarball`);
    }
  }

  return manifest;
}

function main() {
  log('MusicKit release check\n');

  // The tarball must contain what a build produced, not leftover output.
  log('Building packages');
  execFileSync(process.execPath, [join(root, 'scripts', 'build.mjs')], {
    stdio: 'inherit',
  });

  const tarballs = new Map();

  // Stale tarballs from a previous failed run would be picked up by pack().
  for (const name of ORDER) {
    const dir = join(packagesDir, name);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (isTarballFor(file, name)) {
        rmSync(join(dir, file), { force: true });
      }
    }
  }

  log('\nPacking packages');
  for (const name of ORDER) {
    if (!existsSync(join(packagesDir, name, 'package.json'))) continue;
    try {
      const tarball = pack(name);
      tarballs.set(name, tarball);
      inspectTarball(tarball, name);
      const manifest = JSON.parse(readFileSync(join(packagesDir, name, 'package.json'), 'utf8'));
      pass(`${manifest.name}@${manifest.version}`);
    } catch (error) {
      fail(`${name}: packing failed — ${error.message}`);
    }
  }

  if (failed) {
    summarise(tarballs);
    return;
  }

  // Install the tarballs into a directory with no link back to the workspace.
  log('\nInstalling into a clean consumer project');
  const temp = mkdtempSync(join(tmpdir(), 'musickit-release-'));

  try {
    writeFileSync(
      join(temp, 'package.json'),
      JSON.stringify({ name: 'release-consumer', private: true, type: 'module' }, null, 2),
    );

    // Install from the local tarballs. pnpm already rewrote `workspace:*` to
    // concrete versions, so npm resolves the graph exactly as it would from the
    // registry — the only substitution is tarball URL -> local file.
    const specs = [];
    const overrides = {};
    for (const [name, tarball] of tarballs) {
      const manifest = JSON.parse(readFileSync(join(packagesDir, name, 'package.json'), 'utf8'));
      overrides[manifest.name] = `file:${tarball.replace(/\\/g, '/')}`;
      specs.push(`${manifest.name}@${manifest.version}`);
    }

    // Overrides force every internal dependency to the local tarball, which is
    // what makes an otherwise-registry install resolvable offline.
    const consumerManifest = JSON.parse(readFileSync(join(temp, 'package.json'), 'utf8'));
    consumerManifest.dependencies = Object.fromEntries(
      Object.entries(overrides).map(([pkgName, spec]) => [pkgName, spec]),
    );
    consumerManifest.overrides = overrides;
    writeFileSync(join(temp, 'package.json'), JSON.stringify(consumerManifest, null, 2));

    execFileSync('npm', ['install', '--no-audit', '--no-fund'], {
      cwd: temp,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
      timeout: 300_000,
    });
    pass('npm install succeeded');

    // Import each package the way a consumer would.
    for (const name of ORDER) {
      const manifest = JSON.parse(readFileSync(join(packagesDir, name, 'package.json'), 'utf8'));
      const probe = `import('${manifest.name}').then(()=>console.log('ok')).catch(e=>{console.error(e.message);process.exit(1)})`;
      try {
        execFileSync(process.execPath, ['--input-type=module', '-e', probe], {
          cwd: temp,
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 120_000,
        });
        pass(`import ${manifest.name}`);
      } catch (error) {
        fail(`import ${manifest.name} failed — ${String(error.stderr ?? error.message).split('\n')[0]}`);
      }
    }

    // The CLI binary is the primary consumer-facing entry point.
    const binProbe = process.platform === 'win32'
      ? join(temp, 'node_modules', '.bin', 'musickit.cmd')
      : join(temp, 'node_modules', '.bin', 'musickit');
    if (existsSync(binProbe)) {
      try {
        execFileSync(binProbe, ['--version'], {
          cwd: temp,
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: process.platform === 'win32',
          timeout: 120_000,
        });
        pass('musickit binary runs (--version)');
      } catch (error) {
        fail(`musickit binary failed — ${String(error.stdout ?? error.message).split('\n')[0]}`);
      }
    } else {
      fail('musickit binary was not installed into node_modules/.bin');
    }
  } catch (error) {
    fail(`installation failed — ${String(error.stderr ?? error.message).split('\n')[0]}`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }

  summarise(tarballs);
}

function summarise(tarballs) {
  log('');
  if (failed) {
    log('✗ release check FAILED — these packages are not publishable as-is.');
  } else {
    log(`✓ release check passed — ${tarballs.size} packages install and import cleanly.`);
  }
  // Leave tarballs for inspection on failure, remove them on success.
  if (!failed) {
    for (const tarball of tarballs.values()) {
      rmSync(tarball, { force: true });
    }
  } else {
    log(`  tarballs kept for inspection in packages/*/`);
  }
  process.exit(failed ? 1 : 0);
}

main();
