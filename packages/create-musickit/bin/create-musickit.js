#!/usr/bin/env node
/**
 * create-musickit — 创建 MusicKit 音乐项目。
 *
 * 用法：
 *   npx create-musickit my-music
 *   npx create-musickit my-music --template basic
 *
 * 维护者本地测试（三种方式，见 docs/local-development.md）：
 *   npx create-musickit my-music --local ./          安装本地 monorepo
 *   npx create-musickit my-music --tarball ./.release  安装打包产物（最接近发布）
 *   npx create-musickit my-music --skip-install     只生成文件
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProject, ScaffoldError, TEMPLATES } from '../src/scaffold.js';

const here = dirname(fileURLToPath(import.meta.url));

function readVersion() {
  try {
    const manifest = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8'));
    return manifest.version ?? '0.1.0';
  } catch {
    return '0.1.0';
  }
}

function parseArgs(argv) {
  const args = { name: undefined, template: 'basic', localDir: undefined, tarballDir: undefined, skipInstall: false, help: false, version: false };

  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    switch (arg) {
      case '--help':
      case '-h':
        args.help = true;
        break;
      case '--version':
      case '-v':
        args.version = true;
        break;
      case '--template':
      case '-t':
        args.template = rest[++i];
        break;
      case '--local':
        args.localDir = rest[++i];
        break;
      case '--tarball':
        args.tarballDir = rest[++i];
        break;
      case '--skip-install':
        args.skipInstall = true;
        break;
      default:
        if (!arg.startsWith('-') && !args.name) args.name = arg;
        break;
    }
  }
  return args;
}

function printHelp() {
  const templates = Object.values(TEMPLATES)
    .map((t) => `    ${t.name.padEnd(10)} ${t.description}`)
    .join('\n');

  process.stdout.write(
    `create-musickit — 创建一个 MusicKit 音乐项目

用法：
  npx create-musickit <项目名> [选项]

选项：
  -t, --template <名称>   选择模板（默认 basic）
  --local <路径>          链接本地 monorepo（维护者开发用）
  --tarball <路径>        安装本地打包产物（最接近真实发布）
  --skip-install          只生成文件，不安装依赖
  -h, --help              显示帮助
  -v, --version           显示版本

模板：
${templates}

示例：
  npx create-musickit my-music
  npx create-musickit my-music --local .

创建完成后：
  cd my-music
  npm run check
  npm run render
`,
  );
}

async function main() {
  const args = parseArgs(process.argv);

  if (args.help) {
    printHelp();
    return;
  }
  if (args.version) {
    process.stdout.write(`${readVersion()}\n`);
    return;
  }
  if (!args.name) {
    process.stderr.write('✗ 缺少项目名。\n\n');
    printHelp();
    process.exitCode = 2;
    return;
  }

  try {
    const result = createProject({
      name: args.name,
      template: args.template,
      localDir: args.localDir,
      tarballDir: args.tarballDir,
      skipInstall: args.skipInstall,
      packageVersion: readVersion(),
    });

    process.stdout.write(
      `\n✓ 项目已创建\n\n` +
        `  位置  ${result.targetDir}\n` +
        `  模板  ${result.template.label} — ${result.template.description}\n` +
        `  依赖  ${result.installNote}\n\n` +
        `  接下来：\n\n` +
        `    cd ${args.name}\n` +
        `    npm run check      校验项目\n` +
        `    npm run render     渲染音频\n` +
        `    npm run verify     校验 + 渲染 + 分析\n\n`,
    );
  } catch (error) {
    if (error instanceof ScaffoldError) {
      process.stderr.write(`\n✗ ${error.message}\n`);
      if (error.hint) process.stderr.write(`\n  ${error.hint}\n`);
      process.exitCode = 1;
      return;
    }
    process.stderr.write(`\n✗ 创建失败：${error.message}\n`);
    if (error.stack) process.stderr.write(`${error.stack.split('\n').slice(0, 6).join('\n')}\n`);
    process.exitCode = 1;
  }
}

await main();
