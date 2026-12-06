/**
 * 构建 Studio 前端 bundle。
 *
 * 只有前端需要构建：服务端与各包都直接以源码运行。浏览器无法执行 `.tsx`，
 * 所以这条链是唯一必须有构建步骤的地方。
 *
 * `musickit studio` 在产物缺失时会自动调用等价的构建，这个脚本是显式入口，
 * 用于 CI 或想提前构建的场景。
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const studioDir = join(root, 'packages', 'studio');
const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');

if (!existsSync(viteBin)) {
  process.stderr.write('✗ 找不到 vite。先运行 npm install。\n');
  process.exit(1);
}

try {
  execFileSync(process.execPath, [viteBin, 'build'], { cwd: studioDir, stdio: 'inherit' });
} catch {
  process.exit(1);
}

const entry = join(studioDir, 'dist', 'client', 'index.html');
if (!existsSync(entry)) {
  process.stderr.write('✗ 构建完成但没有产出 dist/client/index.html\n');
  process.exit(1);
}

process.stdout.write('✓ Studio 前端已构建到 packages/studio/dist/client\n');
