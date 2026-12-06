/**
 * 创作表面上限的回归测试。
 *
 * 背景：`@musickit/strudel` 曾经只手挑重导出 17 个 Strudel 函数，而 Strudel
 * 有 900 多个。后果不只是「少了几个函数」——它让人（和 Agent）以为框架只
 * 支持那 17 个，从而主动限制了自己的音乐表达。
 *
 * 这些测试锁住两件事：
 *   1. `@strudel/core` 的完整导出都可达，只覆盖 `withSeed`。
 *   2. 链式方法不因缺少类型声明而在类型层面被挡住。
 */

import { describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as musickit from '@musickit/strudel';

/** 导出名集合，忽略 `default`。 */
function exportedNames(mod: Record<string, unknown>): string[] {
  return Object.keys(mod).filter((name) => name !== 'default');
}

describe('strudel re-export surface', () => {
  it('re-exports every @strudel/core export', () => {
    const missing = exportedNames(core as Record<string, unknown>).filter(
      (name) => !(name in musickit),
    );
    expect(missing).toEqual([]);
  });

  it('does not shrink the surface below the engine it wraps', () => {
    // 手挑清单只有 17 个；这里要求明显多于那个数量级
    expect(exportedNames(musickit as Record<string, unknown>).length).toBeGreaterThan(500);
  });

  it('exposes commonly needed high-level combinators', () => {
    for (const name of ['every', 'jux', 'rev', 'sometimesBy', 'degradeBy', 'off', 'ply']) {
      expect(typeof (musickit as Record<string, unknown>)[name]).toBe('function');
    }
  });

  it('keeps the numeric-seed withSeed wrapper rather than the raw one', () => {
    // 裸 Strudel 版本只接受函数，传数字静默产出空 pattern；我们的版本接受数字。
    // 用同一个模式直接产出事件即可区分两者。
    const pat = musickit.withSeed(42, musickit.note('c4 e4'));
    expect(pat.queryArc(0, 1).length).toBeGreaterThan(0);
  });
});

describe('pattern chaining is open', () => {
  it('accepts Strudel methods that are not declared in the type file', () => {
    // `.struct()` 一度因缺少声明而报类型错。这类方法有几百个，
    // 逐个声明等于把「可用函数」变成白名单。
    const pattern = musickit.note('c4').s('triangle').struct('x ~ x ~');
    expect(pattern.queryArc(0, 1).length).toBeGreaterThan(0);
  });

  it('accepts arbitrary chained parameters at runtime', () => {
    // 未声明的参数方法必须能原样传给引擎，否则表达被框架吃掉
    const pattern = musickit.s('white').decay(0.05).sustain(0).struct('x x');
    const haps = pattern.queryArc(0, 1);
    expect(haps.length).toBeGreaterThan(0);
    expect(haps[0]!.value).toMatchObject({ s: 'white' });
  });
});
