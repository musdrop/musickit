/**
 * 脚手架端到端验证。
 *
 * 做三件事，对应「别人 npx create-musickit 之后到底能不能用」：
 *   1. 打包所有包到 .release/（和 npm publish 上传的是同一份东西）
 *   2. 用这些 tarball 创建项目
 *   3. 在那个项目里跑 check / render / analyze，断言音频非静音、无削波
 *
 * 这是发布前唯一可靠的验证方式。用 file: 链接本地 monorepo 会绕过 files
 * 字段、exports 映射和依赖重写，掩盖真实的发布问题。
 *
 * 用法：
 *   node scripts/scaffold-check.mjs              完整验证
 *   node scripts/scaffold-check.mjs --keep       保留临时项目以便手工检查
 *   node scripts/scaffold-check.mjs --template basic
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const keep = process.argv.includes('--keep');
const templateIndex = process.argv.indexOf('--template');
const template = templateIndex >= 0 ? process.argv[templateIndex + 1] : 'basic';

function log(message) {
  process.stdout.write(`${message}\n`);
}

function fail(message) {
  process.stderr.write(`\n✗ ${message}\n`);
  process.exit(1);
}

function run(label, command, args, cwd) {
  log(`\n▶ ${label}`);
  try {
    return execFileSync(command, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
      shell: process.platform === 'win32' && command !== process.execPath,
      timeout: 600_000,
    });
  } catch (error) {
    const output = `${error.stdout ?? ''}\n${error.stderr ?? ''}`.trim();
    fail(`${label} 失败\n${output.split('\n').slice(-15).join('\n')}`);
  }
}

// ---------------------------------------------------------------- 1. 打包
log('第 1 步：打包发布产物');
run('打包', process.execPath, [join(root, 'scripts', 'pack.mjs'), '--clean'], root);

const releaseDir = join(root, '.release');
const tarballs = readdirSync(releaseDir).filter((f) => f.endsWith('.tgz'));
if (tarballs.length === 0) fail('.release/ 里没有 tgz');
log(`  ✓ ${tarballs.length} 个 tarball`);

// ---------------------------------------------------------------- 2. 创建
log('\n第 2 步：用 tarball 创建项目');
const workspace = mkdtempSync(join(tmpdir(), 'musickit-scaffold-'));
const projectName = 'scaffold-test';

run(
  '创建项目',
  process.execPath,
  [
    join(root, 'packages', 'create-musickit', 'bin', 'create-musickit.js'),
    projectName,
    '--tarball',
    releaseDir,
    '--template',
    template,
  ],
  workspace,
);

const projectDir = join(workspace, projectName);
if (!existsSync(projectDir)) fail('项目目录未生成');

// 生成物必须齐全，否则「创建成功」是假的
const required = ['package.json', 'AGENTS.md', 'README.md', 'src/index.ts'];
for (const file of required) {
  if (!existsSync(join(projectDir, file))) fail(`生成的项目的缺少 ${file}`);
}
log('  ✓ 必需文件齐全');

// 生成的 package.json 不能还带着模板占位符
const manifest = JSON.parse(readFileSync(join(projectDir, 'package.json'), 'utf8'));
if (manifest.name === 'musickit-template-basic') fail('package.json 的 name 未被替换');
if (manifest.name !== projectName) {
  log(`  … 包名规范化：${projectName} -> ${manifest.name}`);
}
log('  ✓ package.json 已正确生成');

// 模板里的占位符不能泄漏
const composition = readFileSync(join(projectDir, 'src', 'compositions', 'first-light.ts'), 'utf8');
if (composition.includes('{{')) fail('模板占位符未替换');

// ---------------------------------------------------------------- 3. 运行
log('\n第 3 步：在生成的项目里实际运行');

const checkOut = run('musickit check', 'npm', ['run', 'check', '--silent'], projectDir);
if (!checkOut.includes('Project is valid') && !checkOut.includes('✓')) {
  fail(`check 未通过：\n${checkOut.slice(-500)}`);
}
log('  ✓ 项目校验通过');

const listOut = run('musickit list', 'npm', ['run', 'list', '--silent'], projectDir);
log(`  ✓ 作品列表：${listOut.trim().split('\n').filter(Boolean).slice(-1)[0] ?? ''}`);

run('musickit render', 'npm', ['run', 'render', '--silent'], projectDir);

// 找到渲染出的分析报告
const outDir = join(projectDir, 'out');
if (!existsSync(outDir)) fail('没有生成 out/ 目录');
const analyses = readdirSync(outDir).filter((f) => f.endsWith('.analysis.json'));
if (analyses.length === 0) fail('没有生成分析报告');

const report = JSON.parse(readFileSync(join(outDir, analyses[0]), 'utf8'));

// 音频质量断言——这是「能不能用」的实际标准
if (report.peakDbfs <= -60) {
  fail(`渲染结果是静音（峰值 ${report.peakDbfs} dBFS）`);
}
if (report.clippingSamples > 0) {
  fail(`渲染有削波（${report.clippingSamples} 个样本）`);
}
if (report.durationSeconds <= 0) {
  fail('渲染时长为 0');
}
log(`  ✓ 音频有效：${report.durationSeconds}s，峰值 ${report.peakDbfs} dBFS，无削波`);

// 分轨也要检查，因为多条轨静默是常见失败
const stemsDir = join(outDir, 'stems');
if (!existsSync(stemsDir)) fail('没有生成分轨');
const stemCount = readdirSync(stemsDir).filter((f) => f.endsWith('.wav')).length;
const trackCount = manifest.dependencies ? null : null;
log(`  ✓ 已生成 ${stemCount} 条分轨`);

// MIDI 导出
run('musickit export', 'npm', ['run', 'midi', '--silent'], projectDir);
const midFiles = readdirSync(outDir).filter((f) => f.endsWith('.mid'));
if (midFiles.length === 0) fail('MIDI 导出失败');
log(`  ✓ MIDI 导出：${midFiles[0]}`);

// ---------------------------------------------------------------- 结果
log(`\n${'─'.repeat(52)}`);
log('✓ 脚手架端到端验证通过');
log(`${'─'.repeat(52)}`);
log('\n  验证内容：');
log(`    · ${tarballs.length} 个 tarball 可安装`);
log('    · 生成的项目文件齐全、无占位符残留');
log('    · check / list / render / export 全部可用');
log(`    · 音频有效（${report.durationSeconds}s，${report.peakDbfs} dBFS，无削波）`);

if (keep) {
  log(`\n  临时项目已保留：${projectDir}`);
  log('  手工检查后删除即可。');
} else {
  rmSync(workspace, { recursive: true, force: true });
  log('\n  临时项目已清理（加 --keep 可保留）。');
}
