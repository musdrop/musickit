import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  normalizeProjectName,
  resolveTemplate,
  writeTemplate,
  createProject,
  ScaffoldError,
} from '../src/scaffold.js';

describe('normalizeProjectName', () => {
  it('keeps a simple name as-is', () => {
    expect(normalizeProjectName('my-music').packageName).toBe('my-music');
  });

  it('lowercases and replaces illegal characters', () => {
    // npm package names must be lowercase without spaces
    expect(normalizeProjectName('My Music!').packageName).toBe('my-music');
  });

  it('takes the last path segment when a path is given', () => {
    const result = normalizeProjectName('/tmp/some/dir/my-song');
    expect(result.dirName).toBe('my-song');
    expect(result.packageName).toBe('my-song');
  });

  it('strips trailing slashes', () => {
    expect(normalizeProjectName('my-song/').dirName).toBe('my-song');
  });

  it('rejects an empty name', () => {
    expect(() => normalizeProjectName('')).toThrow(ScaffoldError);
    expect(() => normalizeProjectName('   ')).toThrow(ScaffoldError);
  });

  it('rejects a name that normalizes to nothing', () => {
    // "!!!" has no legal characters left
    expect(() => normalizeProjectName('!!!')).toThrow(ScaffoldError);
  });
});

describe('resolveTemplate', () => {
  it('resolves the basic template', () => {
    expect(resolveTemplate('basic').name).toBe('basic');
  });

  it('defaults to basic when unspecified', () => {
    expect(resolveTemplate(undefined).name).toBe('basic');
  });

  it('is case-insensitive', () => {
    expect(resolveTemplate('BASIC').name).toBe('basic');
  });

  it('lists available templates in the error for an unknown name', () => {
    try {
      resolveTemplate('nope');
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ScaffoldError);
      expect(error.message).toContain('nope');
      expect(error.hint).toContain('basic');
    }
  });
});

describe('writeTemplate', () => {
  function tempDir() {
    return mkdtempSync(join(tmpdir(), 'musickit-template-test-'));
  }

  it('writes the expected files', () => {
    const dir = tempDir();
    try {
      const target = join(dir, 'proj');
      writeTemplate({
        templateName: 'basic',
        targetDir: target,
        projectName: 'my-proj',
        packageVersion: '0.1.0',
      });

      expect(existsSync(join(target, 'package.json'))).toBe(true);
      expect(existsSync(join(target, 'AGENTS.md'))).toBe(true);
      expect(existsSync(join(target, 'README.md'))).toBe(true);
      expect(existsSync(join(target, 'src', 'index.ts'))).toBe(true);
      expect(existsSync(join(target, 'src', 'compositions', 'first-light.ts'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('strips the .tmpl suffix', () => {
    const dir = tempDir();
    try {
      const target = join(dir, 'proj');
      writeTemplate({
        templateName: 'basic',
        targetDir: target,
        projectName: 'p',
        packageVersion: '0.1.0',
      });
      expect(existsSync(join(target, 'package.json.tmpl'))).toBe(false);
      expect(existsSync(join(target, 'package.json'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('replaces the package name placeholder', () => {
    const dir = tempDir();
    try {
      const target = join(dir, 'proj');
      writeTemplate({
        templateName: 'basic',
        targetDir: target,
        projectName: 'cool-song',
        packageVersion: '9.9.9',
      });

      const manifest = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'));
      expect(manifest.name).toBe('cool-song');
      // The template's own workspace name must not survive.
      expect(manifest.name).not.toBe('musickit-template-basic');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('leaves no unresolved placeholders in generated source', () => {
    const dir = tempDir();
    try {
      const target = join(dir, 'proj');
      writeTemplate({
        templateName: 'basic',
        targetDir: target,
        projectName: 'p',
        packageVersion: '0.1.0',
      });
      const composition = readFileSync(
        join(target, 'src', 'compositions', 'first-light.ts'),
        'utf8',
      );
      expect(composition).not.toContain('{{');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses to overwrite a non-empty directory', () => {
    const dir = tempDir();
    try {
      const target = join(dir, 'proj');
      writeTemplate({
        templateName: 'basic',
        targetDir: target,
        projectName: 'p',
        packageVersion: '0.1.0',
      });
      expect(() =>
        writeTemplate({
          templateName: 'basic',
          targetDir: target,
          projectName: 'p',
          packageVersion: '0.1.0',
        }),
      ).toThrow(/已存在且不为空/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('createProject', () => {
  it('creates files without installing when skipInstall is set', () => {
    const dir = mkdtempSync(join(tmpdir(), 'musickit-create-test-'));
    try {
      const result = createProject({
        name: 'demo',
        cwd: dir,
        skipInstall: true,
        packageVersion: '0.1.0',
      });

      expect(result.mode).toBe('registry');
      expect(existsSync(join(result.targetDir, 'package.json'))).toBe(true);
      expect(result.installNote).toContain('跳过');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
