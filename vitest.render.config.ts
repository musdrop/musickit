/**
 * Vitest 配置：渲染音频的测试。
 *
 * 这个文件必须与根配置分开跑，而且要 `--maxWorkers=1`：superdough 每个进程只能
 * 绑定一个 AudioContext，两个渲染测试共享进程会抛
 * "Attempting to connect nodes from different contexts"。
 *
 * 由 `npm test` 分两轮调用，见 package.json 与 scripts/verify.mjs。
 */

import { defineConfig } from 'vitest/config';
import { RENDER_TEST_FILES } from './vitest.config.ts';

export default defineConfig({
  test: {
    include: RENDER_TEST_FILES,
    pool: 'forks',
    // 一次一个文件、一个进程：隔离由进程边界保证
    poolOptions: { forks: { singleFork: false } },
    fileParallelism: false,
    testTimeout: 60_000,
  },
});
