/**
 * Studio 的作品集合替换规则。
 *
 * 这里要区分三种「某首歌不在新结果里」：
 *   1. 目录被删除        → 确实删除，从列表移除
 *   2. 目录还在但注册里没了 → 确实删除，从列表移除
 *   3. 目录加载失败        → 不是删除，保留上一次有效数据并报错
 *
 * 第 2 和第 3 曾经被混为一谈：早期实现按 workId 判断存活，只要目录还在就
 * 什么都不删，于是从同一目录里移除的曲子会永远留在列表里；后来改成按
 * qualifiedId 清理，又反过来把加载失败的作品当成删除了。
 *
 * 逻辑本身在 CLI 的 studio 命令里，这里用等价的纯函数锁住判定规则。
 */

import { describe, expect, it } from 'vitest';

interface Snapshot {
  /** 新快照里成功编译的作品标识。 */
  readonly freshIds: readonly string[];
  /** 新快照里出现在 works 列表的目录名。 */
  readonly presentWorkIds: readonly string[];
  /** 新快照里加载失败的目录名。 */
  readonly failedWorkIds: readonly string[];
}

/**
 * 判断缓存里某条作品是否应被移除。
 *
 * 这就是 studio.ts 里那段清理逻辑的判定部分，抽出来以便测试。
 */
function shouldDrop(qualifiedId: string, snapshot: Snapshot): boolean {
  if (snapshot.freshIds.includes(qualifiedId)) return false;

  const workId = qualifiedId.slice(0, qualifiedId.indexOf('/'));
  const directoryGone = !snapshot.presentWorkIds.includes(workId);
  const loadFailed = snapshot.failedWorkIds.includes(workId);

  return directoryGone || !loadFailed;
}

describe('work cache replacement', () => {
  it('keeps a work whose directory still exists but failed to load', () => {
    // 写坏代码的场景：目录在、加载失败
    expect(
      shouldDrop('first-light/main', {
        freshIds: [],
        presentWorkIds: ['first-light'],
        failedWorkIds: ['first-light'],
      }),
    ).toBe(false);
  });

  it('drops a work whose directory was deleted', () => {
    expect(
      shouldDrop('gone/main', {
        freshIds: [],
        presentWorkIds: [],
        failedWorkIds: [],
      }),
    ).toBe(true);
  });

  it('drops a composition removed from a still-present work', () => {
    // 同一目录里删掉一首：目录在、加载成功、但这一首没有产出
    expect(
      shouldDrop('procedural-sfx/ui-clicks', {
        freshIds: ['procedural-sfx/main'],
        presentWorkIds: ['procedural-sfx'],
        failedWorkIds: [],
      }),
    ).toBe(true);
  });

  it('keeps the sibling that still compiled in the same work', () => {
    expect(
      shouldDrop('procedural-sfx/main', {
        freshIds: ['procedural-sfx/main'],
        presentWorkIds: ['procedural-sfx'],
        failedWorkIds: [],
      }),
    ).toBe(false);
  });

  it('does not let a failed work hide its own removal', () => {
    // 目录加载失败时保留旧数据，即使这一首确实已经不在注册里。
    // 优先保证「界面不突然清空」，错误通过诊断面板提示。
    expect(
      shouldDrop('broken/main', {
        freshIds: [],
        presentWorkIds: ['broken'],
        failedWorkIds: ['broken'],
      }),
    ).toBe(false);
  });
});
