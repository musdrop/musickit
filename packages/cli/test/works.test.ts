/**
 * 作品发现与标识解析。
 *
 * 这些是「新增目录即注册」的实现基础：如果发现规则或 ID 规则错，作品会
 * 静默地不出现在列表里，或者不同作品互相覆盖。因此单独锁住。
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { discoverWorks, findRepoRoot, qualifyId, splitQualifiedId } from '../src/project.ts';

let root = '';

/** 造一个最小的仓库骨架：works/<id>/index.ts。 */
function makeRepo(workIds: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'musickit-works-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'tmp', private: true }));
  mkdirSync(join(dir, 'works'), { recursive: true });

  for (const id of workIds) {
    const workDir = join(dir, 'works', id);
    mkdirSync(workDir, { recursive: true });
    writeFileSync(
      join(workDir, 'index.ts'),
      'export default { compositions: [] };\n',
    );
  }

  return dir;
}

beforeEach(() => {
  root = '';
});

afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe('discoverWorks', () => {
  it('finds one work per top-level directory with an entry file', () => {
    root = makeRepo(['alpha', 'beta']);
    const found = discoverWorks(root);
    expect(found.map((item) => item.workId)).toEqual(['alpha', 'beta']);
  });

  it('skips directories without an entry file', () => {
    root = makeRepo(['alpha']);
    mkdirSync(join(root, 'works', 'not-a-work'), { recursive: true });
    expect(discoverWorks(root).map((item) => item.workId)).toEqual(['alpha']);
  });

  it('skips hidden and underscore-prefixed scratch directories', () => {
    root = makeRepo(['alpha']);
    // 编辑器临时目录与草稿不应该出现在作品列表里
    for (const name of ['.scratch', '_draft']) {
      mkdirSync(join(root, 'works', name), { recursive: true });
      writeFileSync(join(root, 'works', name, 'index.ts'), 'export default {};\n');
    }
    expect(discoverWorks(root).map((item) => item.workId)).toEqual(['alpha']);
  });

  it('accepts .js and .mjs entries as well as .ts', () => {
    const dir = mkdtempSync(join(tmpdir(), 'musickit-works-'));
    writeFileSync(join(dir, 'package.json'), '{"name":"tmp"}');
    mkdirSync(join(dir, 'works', 'js-work'), { recursive: true });
    writeFileSync(join(dir, 'works', 'js-work', 'index.js'), 'export default {};\n');
    try {
      expect(discoverWorks(dir).map((item) => item.workId)).toEqual(['js-work']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns an empty list when works/ does not exist', () => {
    root = mkdtempSync(join(tmpdir(), 'musickit-noworks-'));
    writeFileSync(join(root, 'package.json'), '{"name":"tmp"}');
    expect(discoverWorks(root)).toEqual([]);
  });
});

describe('findRepoRoot', () => {
  it('walks upward to the directory containing works/', () => {
    root = makeRepo(['alpha']);
    const nested = join(root, 'works', 'alpha', 'compositions');
    mkdirSync(nested, { recursive: true });
    expect(findRepoRoot(nested)).toBe(root);
  });

  it('rejects a directory tree without works/', () => {
    root = mkdtempSync(join(tmpdir(), 'musickit-bare-'));
    writeFileSync(join(root, 'package.json'), '{"name":"tmp"}');
    expect(() => findRepoRoot(root)).toThrow(/works/);
  });
});

describe('work-qualified composition ids', () => {
  it('joins work and composition with a slash', () => {
    expect(qualifyId('midnight-drive', 'main')).toBe('midnight-drive/main');
  });

  it('treats a bare composition id as having no work prefix', () => {
    expect(splitQualifiedId('main')).toEqual({ compositionId: 'main' });
  });

  it('splits a qualified id at the first slash', () => {
    expect(splitQualifiedId('procedural-sfx/ui-clicks')).toEqual({
      workId: 'procedural-sfx',
      compositionId: 'ui-clicks',
    });
  });

  it('allows the same composition id in different works', () => {
    // 这是加 work 前缀的全部理由：不同作品可以有同名 Composition
    const a = qualifyId('alpha', 'main');
    const b = qualifyId('beta', 'main');
    expect(a).not.toBe(b);
    expect(splitQualifiedId(a).compositionId).toBe(splitQualifiedId(b).compositionId);
  });
});
