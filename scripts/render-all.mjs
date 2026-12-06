/**
 * 渲染仓库里的每一个作品，并断言音频属性。
 *
 * 为什么单独有这个脚本，而不只是 `npm run verify`：
 *
 * verify 只渲染一个作品做冒烟。那证明「渲染链路没断」，但不证明**每个**作品
 * 都能出声。某个作品写错了（pattern 静默、增益过低、全部小节都在 mask 之外），
 * 单元测试与单个作品的冒烟都不会发现。
 *
 * 断言的是音频属性而不是字节：superdough 用 `Math.random()` 生成混响脉冲响应，
 * 同一个作品两次渲染的字节就不同。见 docs/music/reproducibility.md。
 *
 * 用法：node scripts/render-all.mjs
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const cli = join(root, 'packages', 'cli', 'bin', 'musickit.js');
const outDir = join(root, 'out');

/** 静音阈值：整首曲子峰值低于这个值视为渲染失败。 */
const SILENCE_DBFS = -60;

function run(args, options = {}) {
  return execFileSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: options.timeout ?? 600_000,
  });
}

/**
 * 从混杂的输出里抓出 JSON 结果。
 *
 * CLI 的 `--json` 输出是格式化过的多行 JSON，前面可能混有引擎的启动信息，
 * 所以从第一个以 `{` 开头的行一直取到结尾。
 */
function lastJson(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trimStart().startsWith('{'));
  if (start === -1) throw new Error(`命令没有返回 JSON：${text.slice(0, 200)}`);
  return JSON.parse(lines.slice(start).join('\n'));
}

function main() {
  rmSync(outDir, { recursive: true, force: true });

  const listing = lastJson(run(['list', '--json']));
  const works = listing.data?.works ?? [];
  const ids = works.flatMap((work) => work.compositions.map((c) => c.qualifiedId));

  if (ids.length === 0) {
    process.stderr.write('✗ 没有找到任何作品\n');
    process.exit(1);
  }

  process.stdout.write(`渲染 ${works.length} 个作品目录，共 ${ids.length} 首\n\n`);

  const failures = [];

  for (const id of ids) {
    // 作品标识含 "/"，不能直接当文件名
    const slug = id.replaceAll('/', '-');
    const wavPath = join(outDir, 'ci', `${slug}.wav`);

    try {
      run(['render', id, '-o', wavPath, '--no-analyze']);
      run(['analyze', wavPath]);
    } catch (error) {
      const detail = (error.stderr || error.message || '').toString().trim().split('\n').pop();
      failures.push(`${id}: 渲染或分析失败 — ${detail}`);
      process.stdout.write(`✗ ${id.padEnd(28)} ${detail}\n`);
      continue;
    }

    const reportPath = wavPath.replace(/\.wav$/i, '.analysis.json');
    if (!existsSync(reportPath)) {
      failures.push(`${id}: 没有产出分析报告`);
      continue;
    }

    const report = JSON.parse(readFileSync(reportPath, 'utf8'));
    const peak = report.peakDbfs;
    const clipping = report.clippingSamples ?? 0;

    const silent = peak <= SILENCE_DBFS;
    const clips = clipping > 0;

    process.stdout.write(
      `${silent || clips ? '✗' : '✓'} ${id.padEnd(28)} ` +
        `峰值 ${String(peak).padStart(7)} dBFS  ` +
        `削波 ${String(clipping).padStart(5)}  ` +
        `时长 ${report.durationSeconds}s\n`,
    );

    if (silent) failures.push(`${id}: 峰值 ${peak} dBFS，低于 ${SILENCE_DBFS} dBFS（视为静音）`);
    if (clips) failures.push(`${id}: ${clipping} 个采样削波`);
  }

  process.stdout.write('\n');

  if (failures.length > 0) {
    process.stderr.write(`✗ ${failures.length} 个作品未通过：\n`);
    for (const failure of failures) process.stderr.write(`  - ${failure}\n`);
    process.exit(1);
  }

  process.stdout.write(`✓ 全部 ${ids.length} 首作品均可渲染，无静音、无削波\n`);
}

main();
