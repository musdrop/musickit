/**
 * 单一 Vitest 配置（仓库根）。
 *
 * 为什么不需要 alias：
 *
 * 包的 `exports` 直接指向 `src/index.ts`，workspace 链接解析到的就是源码，
 * 不存在「测试跑旧的 dist」的假象，因此也不需要 per-package 的别名映射。
 *
 * 为什么渲染测试要单独跑：
 *
 * superdough 每个进程只能绑定一个 AudioContext，同进程内的第二次离线渲染会抛
 * "Attempting to connect nodes from different contexts"。因此真正渲染音频的测试
 * 文件必须各自独占进程。
 *
 * `npm test` 会跑两轮：先跑不渲染音频的单元测试（快、可并行），再用
 * `--maxWorkers=1` 逐个跑渲染测试。`scripts/verify.mjs` 与 CI 都调用 `npm test`。
 */

import { defineConfig } from 'vitest/config';

/**
 * 使用 superdough 真正渲染音频的测试文件。
 *
 * 新增此类文件时加到这里，否则它会和别的渲染测试抢同一个 AudioContext，
 * 表现为一串 "different contexts" 错误——而真正的原因是被加进来的那个文件。
 */
export const RENDER_TEST_FILES = [
  'packages/renderer/test/render.test.ts',
  'packages/renderer/test/samples.test.ts',
  'packages/audio/test/headless.test.ts',
];

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'packages/*/test/**/*.test.tsx'],
    exclude: ['node_modules', 'works/**', ...RENDER_TEST_FILES],
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    testTimeout: 30_000,
  },
});
