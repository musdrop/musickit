/**
 * Shared Vitest configuration.
 *
 * Why aliases exist
 * -----------------
 * Each package.json points `main`/`exports` at `dist/`, because that is what
 * must be published — a published package cannot expose TypeScript source.
 *
 * The consequence is that cross-package imports (`@musickit/core` inside
 * `@musickit/strudel`'s tests) would resolve to `dist/`, i.e. to a build
 * artifact. That creates a silent-rot failure mode: you edit `src`, the tests
 * keep passing against a stale `dist`, and the bug escapes.
 *
 * These aliases force every `@musickit/*` import to resolve to the package's
 * `src/index.ts` during tests. Tests therefore always exercise live source.
 */

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pkg = (name) =>
  fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

/** Studio 的服务端入口不在 src/index.ts，单独映射。 */
const studioServer = () =>
  fileURLToPath(new URL('./packages/studio/server/index.ts', import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@musickit/core': pkg('core'),
      '@musickit/strudel': pkg('strudel'),
      '@musickit/audio': pkg('audio'),
      '@musickit/renderer': pkg('renderer'),
      '@musickit/analyzer': pkg('analyzer'),
      // 顺序重要：更具体的子路径必须排在前面，否则会被前缀匹配吞掉
      '@musickit/studio/server': studioServer(),
      '@musickit/studio': studioServer(),
    },
  },
  test: {
    // superdough binds one AudioContext per process, so audio-rendering tests
    // must not share a process with each other.
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    testTimeout: 30_000,
  },
});
