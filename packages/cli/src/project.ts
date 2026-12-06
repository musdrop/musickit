/**
 * Project discovery and loading.
 *
 * A MusicKit project exposes one entry module that default-exports a Project.
 * We locate it, import it, and normalize the result. Importing user code runs
 * arbitrary TypeScript — this is the documented trust boundary (spec §19.1).
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Composition, Project } from '@musickit/core';
import { CliError, ErrorType } from './output.ts';

export interface LoadedProject {
  readonly rootDir: string;
  readonly entryPath: string;
  readonly project: Project;
}

/** Candidate entry points, in resolution order. */
const ENTRY_CANDIDATES = [
  'src/index.ts',
  'src/index.mts',
  'src/index.js',
  'src/index.mjs',
  'music.config.ts',
  'music.config.js',
];

/** Walk upward looking for a MusicKit project root. */
export function findProjectRoot(startDir: string = process.cwd()): string {
  let dir = resolve(startDir);
  const { root } = { root: resolve('/') };

  while (true) {
    if (existsSync(join(dir, 'music.config.ts')) || existsSync(join(dir, 'musickit.config.ts'))) {
      return dir;
    }
    // A package.json with a musickit dependency also counts.
    const pkgPath = join(dir, 'package.json');
    if (existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
          musickit?: unknown;
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        };
        if (
          pkg.musickit !== undefined ||
          pkg.dependencies?.['@musickit/core'] ||
          pkg.devDependencies?.['@musickit/core']
        ) {
          return dir;
        }
      } catch {
        // Ignore malformed package.json here; `check` reports it later.
      }
    }
    const parent = dirname(dir);
    if (parent === dir || parent === root) break;
    dir = parent;
  }

  throw new CliError(
    ErrorType.PROJECT_NOT_FOUND,
    `No MusicKit project found in "${startDir}" or any parent directory.`,
    {
      hint:
        'Run this command inside a project created with `npx create-musickit@latest`, ' +
        'or create a music.config.ts at the project root.',
    },
  );
}

function resolveEntryPath(rootDir: string): string {
  for (const candidate of ENTRY_CANDIDATES) {
    const full = join(rootDir, candidate);
    if (existsSync(full)) return full;
  }
  throw new CliError(
    ErrorType.PROJECT_NOT_FOUND,
    `No project entry found in "${rootDir}".`,
    {
      hint: `Expected one of: ${ENTRY_CANDIDATES.join(', ')}`,
    },
  );
}

type ProjectModule = {
  default?: unknown;
  project?: unknown;
  compositions?: unknown;
};

function coerceProject(value: unknown): Project {
  if (!value || typeof value !== 'object') {
    throw new CliError(
      ErrorType.PROJECT_LOAD_FAILED,
      'The project entry did not export a project object.',
      { hint: 'Use `export default defineProject({ compositions: [...] })`.' },
    );
  }

  const record = value as Record<string, unknown>;

  if (Array.isArray(record['compositions'])) {
    return record as unknown as Project;
  }
  // Allow a bare Composition as the default export.
  if (typeof record['id'] === 'string' && Array.isArray(record['tracks'])) {
    return { compositions: [record as unknown as Composition] };
  }

  throw new CliError(
    ErrorType.PROJECT_LOAD_FAILED,
    'The project entry exported an object without a `compositions` array.',
    { hint: 'Use `export default defineProject({ compositions: [...] })`.' },
  );
}

/**
 * 在独立子进程中加载项目，返回可 JSON 序列化的结果。
 *
 * 为什么必须用子进程（而不是给 import URL 加时间戳）：
 *
 *   入口模块 `src/index.ts` 里 `import './compositions/song.ts'`。给入口 URL
 *   加时间戳只能让**入口**重新执行，子模块 URL 没变，仍命中 ESM 缓存。
 *   实测结果就是：改了 song.ts，加载出来的还是旧数据；写坏了也不报错。
 *
 * 子进程有全新的模块图，是唯一可靠的方式。代价是一次进程启动（约 100ms），
 * 但热更新本来就只在文件变化时触发。
 *
 * 返回的是纯数据快照：作品结构 + 编译所需的最小信息。Pattern 无法序列化，
 * 因此子进程里直接编译成 Render Plan 一起返回。
 */
export async function loadCompiledInChild(
  rootDir: string,
  entryPath: string,
): Promise<{
  ok: boolean;
  error?: string;
  compositions?: Array<{
    id: string;
    title: string;
    bpm: number;
    bars: number;
    timeSignature: { numerator: number; denominator: number };
    durationSeconds: number;
    revision: string;
    sections: Array<{ id: string; name: string; startBar: number; bars: number; color?: string }>;
    tracks: Array<{
      id: string;
      name: string;
      type: string;
      color?: string;
      gainDb?: number;
      pan?: number;
      eventCount: number;
    }>;
    events: Array<{
      trackId: string;
      startCycle: number;
      durationCycles: number;
      type: string;
      pitch?: number;
      gain?: number;
      sampleId?: string;
    }>;
    plan: unknown;
  }>;
  diagnostics?: Array<{ severity: string; code: string; message: string; trackId?: string }>;
}> {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);

  // 子进程脚本：加载入口 → 编译每个作品 → 输出 JSON
  const script = `
    const { pathToFileURL } = await import('node:url');
    const { compileComposition } = await import('@musickit/strudel');
    try {
      const mod = await import(pathToFileURL(${JSON.stringify(entryPath)}).href);
      const raw = mod.default ?? mod.project ?? (mod.compositions ? mod : undefined);
      if (!raw) throw new Error('入口没有导出项目或作品');
      const compositions = Array.isArray(raw.compositions) ? raw.compositions : [raw];

      const out = [];
      const diagnostics = [];
      for (const c of compositions) {
        const { plan, diagnostics: diags } = compileComposition(c);
        for (const d of diags) diagnostics.push({
          severity: d.severity, code: d.code, message: d.message, trackId: d.trackId,
        });
        if (!plan) continue;
        out.push({
          id: c.id, title: c.title, bpm: c.bpm, bars: c.bars,
          timeSignature: c.timeSignature,
          durationSeconds: plan.durationSeconds,
          revision: plan.revision,
          sections: (c.sections ?? []).map(s => ({
            id: s.id, name: s.name, startBar: s.startBar, bars: s.bars, color: s.color,
          })),
          tracks: plan.tracks.map(t => ({
            id: t.id, name: t.name, type: t.type, color: t.color,
            gainDb: t.gainDb, pan: t.pan, eventCount: t.eventCount,
          })),
          events: plan.events.map(e => ({
            trackId: e.trackId, startCycle: e.startCycle, durationCycles: e.durationCycles,
            type: e.type, pitch: e.pitch, gain: e.gain, sampleId: e.sampleId,
          })),
          plan,
        });
      }
      process.stdout.write(JSON.stringify({ ok: true, compositions: out, diagnostics }));
    } catch (e) {
      process.stdout.write(JSON.stringify({ ok: false, error: e.message, diagnostics: [] }));
    }
  `;

  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      ['--input-type=module', '--eval', script],
      { cwd: rootDir, timeout: 60_000, maxBuffer: 64 * 1024 * 1024 },
    );
    const parsedLine = stdout.trim().split('\n').filter((l) => l.startsWith('{')).pop();
    if (!parsedLine) return { ok: false, error: '子进程没有返回结果' };
    return JSON.parse(parsedLine);
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string; message: string };
    // 子进程可能已经输出了结构化的错误信息
    const line = err.stdout?.trim().split('\n').filter((l) => l.startsWith('{')).pop();
    if (line) {
      try {
        return JSON.parse(line);
      } catch {
        // 落到下面的通用错误
      }
    }
    return {
      ok: false,
      error: err.stderr?.trim().split('\n').slice(-3).join('\n') || err.message,
    };
  }
}

/**
 * 加载项目入口模块。
 *
 * 一次性命令（check/render）用这个即可：进程只跑一次，不存在缓存问题。
 * 需要反复加载请用 loadCompiledInChild。
 */
export async function loadProject(startDir?: string): Promise<LoadedProject> {
  const rootDir = findProjectRoot(startDir);
  const entryPath = resolveEntryPath(rootDir);

  let module: ProjectModule;
  try {
    module = (await import(pathToFileURL(entryPath).href)) as ProjectModule;
  } catch (error) {
    const err = error as Error & { stack?: string };
    throw new CliError(
      ErrorType.PROJECT_LOAD_FAILED,
      `Failed to import the project entry "${entryPath}": ${err.message}`,
      {
        hint:
          'Fix the error in the entry module. Music source is executable code, so a ' +
          'syntax or runtime error prevents the whole project from loading.',
        details: err.stack?.split('\n').slice(0, 6).join('\n'),
      },
    );
  }

  const raw = module.default ?? module.project ?? (module.compositions ? module : undefined);
  return { rootDir, entryPath, project: coerceProject(raw) };
}

/** Pick one composition by id, with a helpful error listing alternatives. */
export function selectComposition(project: Project, id: string): Composition {
  const found = project.compositions.find((c) => c.id === id);
  if (!found) {
    throw new CliError(ErrorType.COMPOSITION_NOT_FOUND, `No composition with id "${id}".`, {
      hint: `Available compositions: ${project.compositions.map((c) => c.id).join(', ') || '(none)'}`,
      details: { available: project.compositions.map((c) => c.id) },
    });
  }
  return found;
}

export function isAbsolutePath(value: string): boolean {
  return isAbsolute(value);
}
