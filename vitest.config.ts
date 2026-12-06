/**
 * 单一 Vitest 配置（仓库根）。
 *
 * 为什么不再需要 alias：
 *
 * 以前各包 `exports` 指向 `dist/`，测试若直接 `import '@musickit/core'` 会解析到
 * 构建产物，出现「改了源码、测试还绿」的假象。那时的解法是每个包配一份
 * alias 指向 `src/`。
 *
 * 现在包的 `exports` 直接指向 `src/index.ts`，workspace 链接解析到的就是源码，
 * 别名与构建步骤一并消失。
 *
 * `singleFork` 与 `pool: 'forks'` 仍然必需：superdough 每个进程只能绑定一个
 * AudioContext，音频渲染测试不能共享进程。
 */

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'packages/*/test/**/*.test.tsx'],
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    testTimeout: 30_000,
  },
});
