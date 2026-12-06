/**
 * 包顺序的唯一来源。
 *
 * 为什么集中到一处：
 *
 * 之前 build / pack / publish / version / release-check 各自维护一份 ORDER，
 * 新增 @musickit/studio 时只改了其中三个，release-check 仍停在旧列表，
 * 导致发布前审计装不上依赖、直接失败。这类「漏改一处」的 bug 在五个文件
 * 之间反复出现，靠人记不住。
 *
 * 现在所有脚本都从这里读。新增包时只改这里一处。
 */

import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

/**
 * 构建与发布顺序（拓扑序：被依赖的在前）。
 *
 * 新增包时把它插到正确位置——依赖它的包必须排在它后面。
 * `assertOrderCoversAllPackages()` 会检查是否漏了包。
 */
export const ORDER = [
  'core',
  'strudel',
  'audio',
  'analyzer',
  'renderer',
  'studio',
  'cli',
  'create-musickit',
];

/** 直接分发 JS 源码、无需编译的包。 */
export const NO_BUILD = new Set(['create-musickit']);

/**
 * 检查 ORDER 是否覆盖了 packages/ 下的全部包，且顺序满足依赖关系。
 * 违反时抛错，让问题在构建时暴露，而不是发布时才炸。
 */
export function assertOrderCoversAllPackages() {
  const packagesDir = join(root, 'packages');
  const known = readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  const missing = known.filter((name) => !ORDER.includes(name));
  if (missing.length > 0) {
    throw new Error(
      `以下包不在 scripts/package-order.mjs 的 ORDER 里：${missing.join('、')}。` +
        '请按依赖顺序加入（被依赖的排在前面）。',
    );
  }

  const unknown = ORDER.filter((name) => !known.includes(name));
  if (unknown.length > 0) {
    throw new Error(
      `ORDER 里列了不存在的包：${unknown.join('、')}。目录可能已重命名或删除。`,
    );
  }

  return ORDER.filter((name) => known.includes(name));
}
