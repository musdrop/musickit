/**
 * 类型检查。
 *
 * 为什么不需要 `paths` 映射或分包的 tsconfig：
 *
 * 每个包的 `exports` 直接指向 `src/index.ts`，npm workspaces 把它们链接到
 * `node_modules/@musickit/*`。TypeScript 顺着 exports 解析到真实源码，
 * 跨包类型因此天然一致——不存在「从 dist 的 .d.ts 读类型、与源码不一致」
 * 的可能。整个仓库一份 tsconfig。
 *
 * 用法：node scripts/typecheck.mjs
 */

import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc');

try {
  execFileSync(process.execPath, [tsc, '-p', join(root, 'tsconfig.json')], {
    cwd: root,
    stdio: 'inherit',
  });
} catch {
  process.exit(1);
}
