import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

/**
 * Studio 前端构建配置。
 *
 * `base: './'` 很重要：Studio 会被 `musickit studio` 从任意项目目录启动，
 * 资源必须用相对路径，否则在非根路径下会 404。
 *
 * `emptyOutDir: false` 是关键：vite 只负责 dist/client，而 tsc 负责
 * dist/server。若让 vite 清空整个 dist，服务端产物会被删掉（或反之）。
 * 清理工作交给 `pnpm clean`，两个工具各管各的输出目录。
 */
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@musickit/core': fileURLToPath(new URL('../core/src/index.ts', import.meta.url)),
      '@musickit/analyzer': fileURLToPath(new URL('../analyzer/src/index.ts', import.meta.url)),
      '@musickit/strudel': fileURLToPath(new URL('../strudel/src/index.ts', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    sourcemap: true,
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
