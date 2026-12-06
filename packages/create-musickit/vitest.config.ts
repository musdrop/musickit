import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // 模板通过 monorepo 根目录的 templates/ 解析，测试需要能读到它。
    include: ['test/**/*.test.js'],
  },
});
