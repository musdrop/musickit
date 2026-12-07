/**
 * 全量验证：提交或报告完成前跑这一条。
 *
 * 顺序刻意从最快反馈到最慢：
 *
 *   1. typecheck — 抓跨包 API 漂移
 *   2. test      — 行为，包括所有已记录的陷阱
 *   3. docs      — 链接、命令、语气、索引
 *   4. render    — 真正渲染一个作品，证明产出音频而不只是能编译
 *
 * 第 4 步是唯一能证明「音频真的能出来」的检查。绿色的测试套件不证明这一点：
 * 渲染链路上的任何一处断掉，测试都可能仍然通过。
 *
 * 用法：
 *   node scripts/verify.mjs             全量
 *   node scripts/verify.mjs --fast      只跑 typecheck + 测试 + 文档
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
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
    execFileSync(command, args, {
      cwd: options.cwd ?? root,
      stdio: 'inherit',
      timeout: options.timeout ?? 900_000,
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
runNode('typecheck', 'typecheck.mjs');

// ------------------------------------------------------------------- 2. tests
// 分两轮：先跑不渲染音频的单元测试，再逐个跑渲染测试（superdough 每进程只能
// 绑定一个 AudioContext，渲染测试必须独占进程）。
/**
 * 测试分两轮跑：先跑不渲染音频的单元测试，再逐个跑渲染测试。
 *
 * 直接调用 vitest 而不经 npm：npm 在不同环境里可能只是被注入的
 * `npm-cli.js`（不在 PATH 上），直接调 node + vitest 更可靠，也少一层进程。
 */
const vitest = join(root, 'node_modules', 'vitest', 'vitest.mjs');
run('tests: unit', process.execPath, [vitest, 'run']);
run('tests: render', process.execPath, [
  vitest,
  'run',
  '--config',
  'vitest.render.config.ts',
  '--maxWorkers=1',
]);

// -------------------------------------------------------------------- 3. docs
// 文档腐烂是静默的：链接指向已删文件、提到不存在的命令、正文写着旧数字。
// 这些都不会让测试变红，但会误导使用者。放在前面因为它最快。
runNode('docs', 'check-docs.mjs');

if (!fast) {
  // ---------------------------------------------------------------- 4. render
  // 真的渲染一个作品。这是唯一证明「能出音频」的一步。
  const cli = join(root, 'packages', 'cli', 'bin', 'musickit.js');
  const workId = findSmokeWork();

  if (workId && existsSync(cli)) {
    const out = join(root, 'out', workId, 'verify-smoke.wav');

    run('smoke: check', process.execPath, [cli, 'check', '--json'], {
      env: { NO_COLOR: '1' },
    });

    run(
      'smoke: render',
      process.execPath,
      [cli, 'render', `${workId}/main`, '-o', out, '--no-analyze'],
      { timeout: 600_000 },
    );

    if (!existsSync(out)) {
      process.stderr.write('\n✗ 冒烟渲染没有产出 WAV 文件\n');
      steps.push({ label: 'smoke: artefact', ok: false });
      failures++;
    } else {
      process.stdout.write('✓ 冒烟渲染产出 WAV\n');
      rmSync(out, { force: true });
    }
  } else {
    process.stdout.write('\n… 冒烟渲染跳过（没有可用的作品或 CLI）\n');
  }

  // ------------------------------------------------------- 5. browser
  // 真实浏览器回归：HTTP 200 证明不了「看到的和听到的是同一版」。
  // 这里验证冷启动能播放并出波形、改一个音符后事件与音频一起更新、
  // 写坏代码后保留旧版并显示报错。本地没有浏览器时脚本自行跳过。
  runNode('browser', 'browser-check.mjs');
}

/** 挑一个用于冒烟渲染的作品：优先 midnight-drive，否则第一个。 */
function findSmokeWork() {
  const worksDir = join(root, 'works');
  if (!existsSync(worksDir)) return undefined;
  if (existsSync(join(worksDir, 'midnight-drive', 'index.ts'))) return 'midnight-drive';

  const first = readdirSync(worksDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map((entry) => entry.name)
    .sort()[0];
  return first;
}

// ------------------------------------------------------------------- 摘要
process.stdout.write(`\n${'─'.repeat(52)}\n`);
for (const step of steps) {
  const time = step.elapsed ? ` (${step.elapsed}s)` : '';
  process.stdout.write(`${step.ok ? '✓' : '✗'} ${step.label}${time}\n`);
}
process.stdout.write(`${'─'.repeat(52)}\n`);

if (failures > 0) {
  process.stderr.write(`\n${failures} 个验证步骤失败。\n`);
  process.exit(1);
}

process.stdout.write('\n全部验证步骤通过。\n');
