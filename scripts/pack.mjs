/**
 * 打包发布产物到 .release/
 *
 * 维护者本地验证脚手架时用它：把 monorepo 打成一组 .tgz，
 * 然后 `create-musickit --tarball .release` 就能装出「和真实发布一模一样」的项目。
 *
 * 为什么需要这个：只链接本地 monorepo（file: 指向 packages/*）会掩盖问题——
 * 它绕过了 `files` 字段、`exports` 映射和依赖重写。只有装 tarball 才能证明
 * 发布出去的东西是可用的。
 *
 * 用法：
 *   node scripts/pack.mjs            打包到 .release/
 *   node scripts/pack.mjs --clean    先清空再打包
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, cpSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packagesDir = join(root, 'packages');
const templatesDir = join(root, 'templates');
const outDir = join(root, '.release');

const ORDER = ['core', 'strudel', 'audio', 'analyzer', 'renderer', 'studio', 'cli', 'create-musickit'];

function log(message) {
  process.stdout.write(`${message}\n`);
}

/**
 * 把仓库根的 templates/ 复制进 create-musickit 包内。
 *
 * 脚手架发布后要能独立工作，模板必须随包分发。仓库根放模板是为了让
 * `pnpm-workspace.yaml` 不把模板当成 workspace 成员（模板的 package.json
 * 指向发布版本，不是 workspace:*）。
 */
function copyTemplatesIntoPackage() {
  const target = join(packagesDir, 'create-musickit', 'templates');
  rmSync(target, { recursive: true, force: true });
  cpSync(templatesDir, target, { recursive: true });
  log(`  模板已复制到 packages/create-musickit/templates`);
}

function main() {
  if (process.argv.includes('--clean') && existsSync(outDir)) {
    rmSync(outDir, { recursive: true, force: true });
  }
  mkdirSync(outDir, { recursive: true });

  // 构建必须在打包前完成，否则 tarball 里是旧产物或空目录。
  log('构建 packages…');
  execFileSync(process.execPath, [join(root, 'scripts', 'build.mjs')], { stdio: 'inherit' });

  log('\n准备模板…');
  copyTemplatesIntoPackage();

  log('\n打包…');
  const produced = [];

  for (const name of ORDER) {
    const cwd = join(packagesDir, name);
    if (!existsSync(join(cwd, 'package.json'))) continue;

    // 清掉可能残留的 tgz，避免 pack 选错文件
    for (const file of readdirSync(cwd)) {
      if (file.endsWith('.tgz')) rmSync(join(cwd, file), { force: true });
    }

    // 必须用 pnpm pack：只有它会把 workspace:* 重写成真实版本号。
    execFileSync('pnpm', ['pack', '--pack-destination', outDir], {
      cwd,
      stdio: ['ignore', 'ignore', 'inherit'],
      shell: process.platform === 'win32',
    });
    produced.push(name);
    log(`  ✓ ${name}`);
  }

  log(`\n✓ 已打包 ${produced.length} 个包到 ${outDir}`);
  log('\n用打包产物测试脚手架（推荐，最接近真实发布）：');
  log('  node packages/create-musickit/bin/create-musickit.js /tmp/my-music --tarball .release');
  log('\n或直接发布：');
  log('  node scripts/publish.mjs');
}

try {
  main();
} catch (error) {
  process.stderr.write(`\n✗ 打包失败：${error.message}\n`);
  process.exit(1);
}
