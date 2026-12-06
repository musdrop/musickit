/**
 * 清理可重新生成的产物。
 *
 * 只删派生数据：渲染输出、缓存、构建残留。**不碰源码、不碰 node_modules。**
 */

import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const targets = [join(root, 'out'), join(root, '.musickit', 'cache')];

// 每个作品目录下的 out/ 也一并清理（作品可以自己渲染到本地）
for (const dir of ['works']) {
  const base = join(root, dir);
  if (!existsSync(base)) continue;
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    if (entry.isDirectory()) targets.push(join(base, entry.name, 'out'));
  }
}

let removed = 0;
let bytes = 0;

function sizeOf(path) {
  try {
    const stats = statSync(path);
    if (!stats.isDirectory()) return stats.size;
    return readdirSync(path).reduce((sum, name) => sum + sizeOf(join(path, name)), 0);
  } catch {
    return 0;
  }
}

for (const target of targets) {
  if (!existsSync(target)) continue;
  bytes += sizeOf(target);
  rmSync(target, { recursive: true, force: true });
  removed++;
  process.stdout.write(`  删除 ${target.replace(root, '.')}\n`);
}

process.stdout.write(
  removed === 0
    ? '没有需要清理的产物。\n'
    : `✓ 清理 ${removed} 个目录，${(bytes / 1024 / 1024).toFixed(1)} MiB\n`,
);
