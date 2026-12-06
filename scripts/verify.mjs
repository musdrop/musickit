/**
 * One-command project verification.
 *
 * This is the loop a contributor (or an agent) should run before claiming any
 * change is done, and the same loop CI runs. It is deliberately ordered from
 * cheapest/fastest feedback to slowest:
 *
 *   1. typecheck   — catches API drift across packages
 *   2. test        — behaviour, including the documented traps
 *   3. build       — proves the publishable artefacts can actually be produced
 *   4. smoke       — renders the example project end-to-end from the build
 *
 * Step 3 matters more than it looks: earlier in this project, `tsc` reported
 * success while emitting nothing (stale `.tsbuildinfo`), which would have
 * published an empty package. A green test suite does not prove the build works.
 *
 * Usage:
 *   node scripts/verify.mjs            full verification
 *   node scripts/verify.mjs --fast     typecheck + tests only
 */

import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const fast = process.argv.includes('--fast');

const steps = [];
let failures = 0;

function run(label, command, args, options = {}) {
  process.stdout.write(`\n▶ ${label}\n`);
  const started = Date.now();
  try {
    // `pnpm` on Windows is a .cmd shim, which needs a shell; everything else is
    // an absolute executable path and must NOT use one. Passing args with
    // shell:true is unsafe (they are concatenated, not escaped), so the shell
    // is enabled only for the shim case.
    const needsShell = process.platform === 'win32' && command === 'pnpm';
    execFileSync(command, args, {
      cwd: options.cwd ?? root,
      stdio: 'inherit',
      shell: needsShell,
      timeout: options.timeout ?? 600_000,
      env: { ...process.env, ...(options.env ?? {}) },
    });
    const elapsed = ((Date.now() - started) / 1000).toFixed(1);
    process.stdout.write(`✓ ${label} (${elapsed}s)\n`);
    steps.push({ label, ok: true, elapsed });
  } catch {
    process.stdout.write(`✗ ${label}\n`);
    steps.push({ label, ok: false });
    failures++;
  }
}

function runNode(label, script) {
  run(label, process.execPath, [join(root, 'scripts', script)]);
}

// ---------------------------------------------------------------- 1. typecheck
run('typecheck', 'pnpm', ['-r', '--filter', './packages/**', 'typecheck']);

// ------------------------------------------------------------------- 2. tests
run('tests', 'pnpm', ['-r', '--filter', './packages/**', 'test']);

// -------------------------------------------------------------------- 3. docs
// 文档腐烂是静默的：链接指向已删文件、正文写着旧数字、提到不存在的命令。
// 这些都不会让测试变红，但会误导使用者。放在前面因为它最快。
runNode('docs', 'check-docs.mjs');

if (!fast) {
  // ----------------------------------------------------------------- 3. build
  runNode('build', 'build.mjs');

  // ----------------------------------------------------------------- 4. smoke
  // Render the example project through the BUILT CLI, not the source. This is
  // the only step that proves a consumer could actually use what we ship.
  const example = join(root, 'examples', 'multitrack-song');
  const cli = join(root, 'packages', 'cli', 'bin', 'musickit.js');
  const out = join(example, 'out', 'verify-smoke.wav');

  if (existsSync(example) && existsSync(cli)) {
    rmSync(out, { force: true });
    run('smoke: check', process.execPath, [cli, 'check', '--json'], {
      cwd: example,
      env: { NO_COLOR: '1' },
    });
    run('smoke: render', process.execPath, [cli, 'render', 'midnight-drive', '-o', out, '--no-analyze'], {
      cwd: example,
      timeout: 300_000,
    });

    if (!existsSync(out)) {
      process.stderr.write('\n✗ smoke: render produced no WAV file\n');
      steps.push({ label: 'smoke: artefact', ok: false });
      failures++;
    } else {
      process.stdout.write('✓ smoke: WAV produced\n');
      rmSync(out, { force: true });
    }
  } else {
    process.stdout.write('\n… smoke skipped (example or CLI not present)\n');
  }

  // ------------------------------------------------------- 5. scaffold check
  // Proves the thing a USER actually receives works: pack tarballs, create a
  // project from them, and render audio in it. Everything above can pass while
  // `npx create-musickit` hands someone a broken project.
  if (existsSync(join(root, 'packages', 'create-musickit'))) {
    runNode('scaffold-check', 'scaffold-check.mjs');
  }
}

// --------------------------------------------------------------- summary
process.stdout.write(`\n${'─'.repeat(52)}\n`);
for (const step of steps) {
  const time = step.elapsed ? ` (${step.elapsed}s)` : '';
  process.stdout.write(`${step.ok ? '✓' : '✗'} ${step.label}${time}\n`);
}
process.stdout.write(`${'─'.repeat(52)}\n`);

if (failures > 0) {
  process.stderr.write(`\n${failures} verification step(s) failed.\n`);
  process.exit(1);
}

process.stdout.write('\nAll verification steps passed.\n');
