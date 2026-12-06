/**
 * @musickit/strudel — Strudel pattern adapter and Render Plan compiler.
 */

export * from './init.ts';
export * from './adapter.ts';
export * from './compile.ts';
export * from './hash.ts';
export * from './seed.ts';

/**
 * 重导出 Strudel 的完整创作 API。
 *
 * 为什么不维护一份精选清单：
 *
 * 之前这里只导出 17 个函数，而 Strudel 有 888 个。清单本意是「够用」，实际
 * 效果是让人误以为框架只支持这些，从而限制音乐表达。规格 §7.1 明确要求
 * 不建立封闭的音乐 DSL，因此这里直接整包重导出。
 *
 * 唯一例外是 `withSeed`：裸 Strudel 版本只接受函数，传数字会静默产出空
 * pattern，所以用我们接受数字的实现覆盖它（见 seed.ts）。
 */
export * from '@strudel/core';
export { withSeed } from './seed.ts';

export type { Pattern, Hap } from '@strudel/core';
