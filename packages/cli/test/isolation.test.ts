import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { loadWorkSnapshotInChild } from '../src/project.ts';

/**
 * 作品加载的隔离语义。
 *
 * 一个作品写坏了，必须只影响它自己：它从「可编译」变成「加载失败」，
 * 但**不能被当成已删除**。两者在快照里的区别是 works 列表里还有没有它——
 * Studio 靠这个区别决定「移除该作品」还是「保留上一次有效画面并报错」。
 *
 * 这个区别曾经写错：失败的目录不出现在 works 里，Studio 就把它从缓存删掉，
 * 用户改坏一行代码就整首作品消失。
 */

/** 仓库根，用来让临时作品能解析 @musickit/*。 */
const repoRoot = dirname(dirname(dirname(dirname(fileURLToPath(import.meta.url)))));

let root = '';

/**
 * 造一个临时仓库。
 *
 * 作品代码会 import `@musickit/core`，所以临时目录里必须有能解析这些包的东西。
 * 这里软链回真实仓库的 node_modules——比复制快，也比改 NODE_PATH 更贴近实际
 * 运行方式（真实作品就是靠 workspace 链接找到框架的）。
 */
function makeRepo(): void {
  root = mkdtempSync(join(tmpdir(), 'musickit-isolation-'));
  writeFileSync(join(root, 'package.json'), '{"name":"tmp","private":true,"type":"module"}');
  symlinkSync(join(repoRoot, 'node_modules'), join(root, 'node_modules'), 'junction');
}

function writeWork(workId: string, entry: string): void {
  const dir = join(root, 'works', workId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.ts'), entry);
}

function writeHealthyWork(workId: string): void {
  writeWork(
    workId,
    [
      "import { defineProject } from '@musickit/core';",
      "import main from './main.ts';",
      'export default defineProject({ compositions: [main] });',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(root, 'works', workId, 'main.ts'),
    [
      "import { defineComposition, defineTrack } from '@musickit/core';",
      "import { note, strudelPattern } from '@musickit/strudel';",
      'export default defineComposition({',
      `  id: '${workId}',`,
      `  title: '${workId}',`,
      '  bpm: 120,',
      '  bars: 2,',
      '  tracks: [',
      "    defineTrack({ id: 'a', name: 'A', type: 'instrument',",
      "      pattern: strudelPattern(note('c4 e4').s('sine')) }),",
      '  ],',
      '});',
      '',
    ].join('\n'),
  );
}

afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = '';
});

describe('loadWorkSnapshotInChild', () => {
  it('reports a broken work as present but failed, not as deleted', async () => {
    makeRepo();
    writeHealthyWork('good');
    writeWork('bad', 'export default { broken syntax here');

    const snapshot = await loadWorkSnapshotInChild(root, repoRoot);

    expect(snapshot.ok).toBe(true);

    // 健康的作品正常编译
    const ids = (snapshot.compositions ?? []).map((c) => c['qualifiedId']);
    expect(ids).toEqual(['good/good']);

    // 坏掉的作品被记为失败
    expect((snapshot.failures ?? []).map((f) => f.workId)).toEqual(['bad']);

    // 关键断言：它仍然出现在 works 列表里。
    // 少了这一条，Studio 会把它当成「目录已删除」而清空界面。
    const workIds = (snapshot.works ?? []).map((w) => w.workId);
    expect(workIds).toContain('bad');
    expect(workIds).toContain('good');
  }, 60_000);

  it('keeps the healthy work renderable while another work is broken', async () => {
    makeRepo();
    writeHealthyWork('good');
    writeWork('bad', 'export default { broken syntax here');

    const snapshot = await loadWorkSnapshotInChild(root, repoRoot);
    const good = (snapshot.compositions ?? []).find((c) => c['qualifiedId'] === 'good/good');

    expect(good).toBeDefined();
    expect((good!['events'] as unknown[]).length).toBeGreaterThan(0);
  }, 60_000);
});
