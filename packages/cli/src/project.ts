/**
 * 作品发现与加载。
 *
 * 仓库里的音乐作品是 `works/<work-id>/` 下的一级目录，每个目录有一个
 * `index.ts` 入口。入口默认导出一个 Project（或单个 Composition）。
 *
 * 发现规则与 Studio 完全一致：
 *   1. `works/` 下的一级子目录
 *   2. 目录内存在 `index.ts`（也接受 .mts / .js / .mjs）
 *   3. 入口能加载成功
 *
 * 没有全局注册表需要人工维护：新增目录即新增作品，删除目录即取消注册。
 * 一个作品加载失败不会影响其他作品（见 loadAllWorks）。
 *
 * 完整作品标识是 `<work-id>/<composition-id>`，所以不同作品可以有同名
 * Composition 而不冲突。
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Composition, Project } from '@musickit/core';
import { CliError, ErrorType } from './output.ts';

/** 作品入口候选文件名，按解析顺序。 */
const WORK_ENTRY_CANDIDATES = ['index.ts', 'index.mts', 'index.js', 'index.mjs'];

/** 一个已加载的作品目录。 */
export interface LoadedWork {
  /** 目录名，同时是作品 ID。 */
  readonly workId: string;
  readonly workDir: string;
  readonly entryPath: string;
  readonly compositions: readonly Composition[];
}

/** 加载失败的作品，用于在列表里如实报告而不是整体崩掉。 */
export interface WorkFailure {
  readonly workId: string;
  readonly workDir: string;
  readonly error: string;
}

export interface WorksSnapshot {
  readonly rootDir: string;
  readonly works: readonly LoadedWork[];
  readonly failures: readonly WorkFailure[];
  /** 扁平化后的全部作品，id 已带上 work 前缀。 */
  readonly compositions: readonly Composition[];
}

/**
 * 向上查找仓库根。
 *
 * 判定依据是 `works/` 目录存在——那是作品的锚点。没有它就不是一个可用的
 * MusicKit 仓库。
 */
export function findRepoRoot(startDir: string = process.cwd()): string {
  let dir = resolve(startDir);

  while (true) {
    if (existsSync(join(dir, 'works')) && existsSync(join(dir, 'package.json'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  throw new CliError(
    ErrorType.PROJECT_NOT_FOUND,
    `在 "${startDir}" 及其上级目录都没有找到 MusicKit 仓库（需要同时存在 works/ 和 package.json）。`,
    {
      hint: '请在仓库根目录或其子目录下运行，或在当前目录创建 works/<work-id>/index.ts。',
    },
  );
}

/** 列出所有带有效入口目录的作品，按名字排序。 */
export function discoverWorks(rootDir: string): Array<{ workId: string; workDir: string; entryPath: string }> {
  const worksDir = join(rootDir, 'works');
  if (!existsSync(worksDir)) return [];

  const found: Array<{ workId: string; workDir: string; entryPath: string }> = [];

  for (const entry of readdirSync(worksDir, { withFileTypes: true })) {
    // 跳过隐藏目录与下划线开头的工作目录（编辑器临时目录、草稿）
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name.startsWith('_')) continue;

    const workDir = join(worksDir, entry.name);
    const entryPath = WORK_ENTRY_CANDIDATES.map((name) => join(workDir, name)).find((candidate) =>
      existsSync(candidate),
    );

    if (entryPath) found.push({ workId: entry.name, workDir, entryPath });
  }

  return found.sort((a, b) => a.workId.localeCompare(b.workId));
}

type WorkModule = {
  default?: unknown;
  project?: unknown;
  compositions?: unknown;
};

/** 把入口导出的各种形态统一成 Composition 数组。 */
function coerceCompositions(value: unknown, workId: string, entryPath: string): Composition[] {
  if (!value || typeof value !== 'object') {
    throw new CliError(
      ErrorType.PROJECT_LOAD_FAILED,
      `作品 "${workId}" 的入口没有导出作品对象。`,
      { hint: '使用 `export default defineProject({ compositions: [...] })`。' },
    );
  }

  const record = value as Record<string, unknown>;

  // 批量注册
  if (Array.isArray(record['compositions'])) {
    return record['compositions'] as Composition[];
  }

  // 单个 Composition 直接导出
  if (typeof record['id'] === 'string' && Array.isArray(record['tracks'])) {
    return [record as unknown as Composition];
  }

  throw new CliError(
    ErrorType.PROJECT_LOAD_FAILED,
    `作品 "${workId}" 的入口（${entryPath}）没有 compositions 数组，也不是单个作品。`,
    { hint: '使用 `export default defineProject({ compositions: [...] })`。' },
  );
}

/** 给 Composition 加上 work 前缀，得到全局唯一的完整标识。 */
export function qualifyId(workId: string, compositionId: string): string {
  return `${workId}/${compositionId}`;
}

/** 把完整标识拆回 work 与 composition。 */
export function splitQualifiedId(id: string): { workId?: string; compositionId: string } {
  const slash = id.indexOf('/');
  if (slash === -1) return { compositionId: id };
  return { workId: id.slice(0, slash), compositionId: id.slice(slash + 1) };
}

/**
 * 加载单个作品目录。
 *
 * 一次性命令（check / render）直接用这个即可：进程只跑一次，不存在模块缓存问题。
 * 需要反复加载的场景（Studio 热更新）请用 loadWorkSnapshotInChild。
 */
async function loadOneWork(rootDir: string, workId: string, workDir: string, entryPath: string): Promise<LoadedWork> {
  let module: WorkModule;

  try {
    module = (await import(pathToFileURL(entryPath).href)) as WorkModule;
  } catch (error) {
    const err = error as Error;
    throw new CliError(
      ErrorType.PROJECT_LOAD_FAILED,
      `加载作品 "${workId}" 的入口失败：${err.message}`,
      {
        hint:
          '音乐源码是可执行代码，语法或运行时错误会让整个作品无法加载。' +
          '检查该目录下的模块。',
        details: err.stack?.split('\n').slice(0, 6).join('\n'),
      },
    );
  }

  const raw = module.default ?? module.project ?? (module.compositions ? module : undefined);
  const compositions = coerceCompositions(raw, workId, entryPath);

  if (compositions.length === 0) {
    throw new CliError(
      ErrorType.PROJECT_LOAD_FAILED,
      `作品 "${workId}" 没有注册任何 Composition。`,
    );
  }

  void rootDir;
  return { workId, workDir, entryPath, compositions };
}

/**
 * 加载全部作品。
 *
 * 单个作品失败只记录在 failures 里，不影响其他作品——这是规格要求的隔离：
 * 一个实验作品写坏了，不该让整个仓库都打不开。
 */
export async function loadAllWorks(startDir?: string): Promise<WorksSnapshot> {
  const rootDir = findRepoRoot(startDir);
  const discovered = discoverWorks(rootDir);

  if (discovered.length === 0) {
    throw new CliError(
      ErrorType.PROJECT_NOT_FOUND,
      `在 ${join(rootDir, 'works')} 下没有找到任何作品目录。`,
      {
        hint:
          '每个作品是一个一级子目录，内含 index.ts。' +
          '例如 works/my-song/index.ts 导出 defineProject({ compositions: [...] })。',
      },
    );
  }

  const works: LoadedWork[] = [];
  const failures: WorkFailure[] = [];

  for (const { workId, workDir, entryPath } of discovered) {
    try {
      works.push(await loadOneWork(rootDir, workId, workDir, entryPath));
    } catch (error) {
      failures.push({ workId, workDir, error: (error as Error).message });
    }
  }

  if (works.length === 0) {
    throw new CliError(
      ErrorType.PROJECT_LOAD_FAILED,
      `全部 ${failures.length} 个作品都加载失败。`,
      { details: failures.map((f) => `${f.workId}: ${f.error}`) },
    );
  }

  return {
    rootDir,
    works,
    failures,
    compositions: works.flatMap((work) => work.compositions),
  };
}

/**
 * 在独立子进程中加载全部作品并编译成可 JSON 序列化的快照。
 *
 * 为什么必须用子进程而不是给 import URL 加时间戳：
 *
 *   入口 `works/song/index.ts` 里 `import './compositions/main.ts'`。给入口 URL
 *   加时间戳只能让**入口**重新执行，子模块 URL 没变，仍命中 ESM 缓存。
 *   实测结果是：改了 main.ts，加载出来的还是旧数据；写坏了也不报错。
 *
 * 子进程有全新的模块图，是唯一可靠的方式。代价是一次进程启动（约 100ms），
 * 而热更新本来就只在文件变化时触发。
 *
 * @param rootDir 要扫描 `works/` 的仓库根。
 * @param moduleDir 子进程解析 `@musickit/*` 的基准目录。默认与 rootDir 相同；
 *   分离这两个是为了让「扫描某个目录」不依赖「该目录里有没有 node_modules」，
 *   否则测试或外部工具指向别处时会得到 ERR_MODULE_NOT_FOUND。
 */
export async function loadWorkSnapshotInChild(
  rootDir: string,
  moduleDir: string = rootDir,
): Promise<{
  ok: boolean;
  error?: string;
  works?: Array<{ workId: string; workDir: string; entryPath: string; compositionIds: string[] }>;
  compositions?: Array<Record<string, unknown>>;
  failures?: Array<{ workId: string; error: string }>;
  diagnostics?: Array<{ severity: string; code: string; message: string; trackId?: string }>;
}> {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);

  // 把发现逻辑内联进子进程脚本。子进程的工作目录是仓库根，
  // 所以相对路径与主进程一致。
  const script = `
    const { existsSync, readdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { pathToFileURL } = await import('node:url');
    const { compileComposition } = await import('@musickit/strudel');

    const rootDir = ${JSON.stringify(rootDir)};
    const worksDir = join(rootDir, 'works');
    const ENTRY_CANDIDATES = ['index.ts', 'index.mts', 'index.js', 'index.mjs'];

    const works = [];
    const compositions = [];
    const failures = [];
    const diagnostics = [];

    if (existsSync(worksDir)) {
      const dirs = readdirSync(worksDir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('_'))
        .map((e) => e.name)
        .sort();

      for (const workId of dirs) {
        const workDir = join(worksDir, workId);
        const entryPath = ENTRY_CANDIDATES.map((n) => join(workDir, n))
          .find((p) => existsSync(p));
        if (!entryPath) continue;

        try {
          const mod = await import(pathToFileURL(entryPath).href);
          const raw = mod.default ?? mod.project ?? (mod.compositions ? mod : undefined);
          if (!raw) throw new Error('入口没有导出作品对象');

          const list = Array.isArray(raw.compositions)
            ? raw.compositions
            : (typeof raw.id === 'string' && Array.isArray(raw.tracks) ? [raw] : null);
          if (!list) throw new Error('入口既不是 Project 也不是 Composition');

          const ids = [];
          for (const c of list) {
            const { plan, diagnostics: diags } = compileComposition(c, { baseDir: workDir });
            for (const d of diags) diagnostics.push({
              severity: d.severity, code: d.code, message: d.message, trackId: d.trackId,
            });
            if (!plan) continue;
            ids.push(c.id);
            compositions.push({
              workId,
              id: c.id,
              qualifiedId: workId + '/' + c.id,
              title: c.title,
              bpm: c.bpm,
              bars: c.bars,
              timeSignature: c.timeSignature,
              durationSeconds: plan.durationSeconds,
              revision: plan.revision,
              sections: (c.sections ?? []).map((s) => ({
                id: s.id, name: s.name, startBar: s.startBar, bars: s.bars, color: s.color,
              })),
              tracks: plan.tracks.map((t) => ({
                id: t.id, name: t.name, type: t.type, color: t.color,
                gainDb: t.gainDb, pan: t.pan, eventCount: t.eventCount,
              })),
              events: plan.events.map((e) => ({
                trackId: e.trackId, startCycle: e.startCycle, durationCycles: e.durationCycles,
                type: e.type, pitch: e.pitch, gain: e.gain, sampleId: e.sampleId,
              })),
              plan,
            });
          }
          works.push({ workId, workDir, entryPath, compositionIds: ids });
        } catch (e) {
          // 记录失败，但**仍然把目录本身报上去**：调用方靠 works 列表区分
          // 「作品不存在了」和「作品存在但加载失败」。少了这一条，加载失败的
          // 作品会被误判成已删除，界面上整块消失。
          failures.push({ workId, error: e && e.message ? e.message : String(e) });
          works.push({ workId, workDir, entryPath, compositionIds: [] });
        }
      }
    }

    process.stdout.write(JSON.stringify({ ok: true, works, compositions, failures, diagnostics }));
  `;

  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      ['--input-type=module', '--eval', script],
      { cwd: moduleDir, timeout: 120_000, maxBuffer: 128 * 1024 * 1024 },
    );
    const line = stdout.trim().split('\n').filter((l) => l.startsWith('{')).pop();
    if (!line) return { ok: false, error: '子进程没有返回结果' };
    return JSON.parse(line);
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string; message: string };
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
      error: err.stderr?.trim().split('\n').slice(-5).join('\n') || err.message,
    };
  }
}

/** 按完整标识选出单个作品；找不到时列出可选项。 */
export function selectComposition(snapshot: WorksSnapshot, id: string): Composition {
  const { workId, compositionId } = splitQualifiedId(id);

  const found = snapshot.compositions.find((composition) => {
    const owner = snapshot.works.find((work) => work.compositions.includes(composition));
    if (!owner) return false;
    if (workId !== undefined && owner.workId !== workId) return false;
    return composition.id === compositionId;
  });

  if (!found) {
    const available = describeAvailableIds(snapshot);
    throw new CliError(ErrorType.COMPOSITION_NOT_FOUND, `没有 id 为 "${id}" 的作品。`, {
      hint: available.length > 0 ? `可用作品：${available.join('、')}` : '当前仓库没有可用作品。',
      details: { available },
    });
  }

  return found;
}

/**
 * 报告某个作品实际具备的能力。
 *
 * 目的不是限制作品，而是让「为什么这个作品不能导出 MIDI / 没有波形」这类问题
 * 有明确答案。不同作品用不同声音生成方式，能力本来就不该一刀切。
 */
export interface WorkCapabilities {
  /** 能提取离散事件（钢琴卷帘、事件查询的前提）。 */
  readonly eventInspection: boolean;
  /** 有带音高的事件，能导出 MIDI。 */
  readonly midiExport: boolean;
  /** 能离线渲染出 WAV。 */
  readonly offlineRender: boolean;
  /** 能分轨导出。 */
  readonly stemExport: boolean;
  /** 能给出波形（需要已渲染的 WAV）。 */
  readonly waveform: boolean;
  /** 使用了采样资源，渲染前必须加载。 */
  readonly samples: readonly string[];
  /** 依赖但不在框架能力内的技术；为空表示完全在框架能力内。 */
  readonly limitations: readonly string[];
}

/** 从作品定义推断能力。未渲染前无法确定的项保守地报 false。 */
export function describeCapabilities(composition: Composition): WorkCapabilities {
  const tracks = composition.tracks;
  const pitched = tracks.some(
    (track) => track.type === 'instrument' || track.instrument !== undefined,
  );

  const limitations: string[] = [];
  if (tracks.some((track) => track.params?.['engine'] !== undefined)) {
    limitations.push('track 声明了非 strudel 引擎，编译时会被跳过');
  }

  return {
    eventInspection: true,
    // MIDI 只包含有音高的事件；纯采样作品导出的 MIDI 会是空的
    midiExport: pitched,
    offlineRender: true,
    stemExport: tracks.length > 1,
    // 未渲染时没有 WAV，因此拿不到波形
    waveform: false,
    samples: (composition.assets ?? [])
      .filter((asset) => asset.kind === 'sample')
      .map((asset) => asset.id),
    limitations,
  };
}

/** 拼出 `work/composition` 形式的可用标识列表。 */
export function describeAvailableIds(snapshot: WorksSnapshot): string[] {
  return snapshot.works.flatMap((work) =>
    work.compositions.map((composition) => qualifyId(work.workId, composition.id)),
  );
}

/** 找到某个 Composition 所属的作品目录。 */
export function workDirOf(snapshot: WorksSnapshot, composition: Composition): string | undefined {
  return snapshot.works.find((work) => work.compositions.includes(composition))?.workDir;
}

/** 读取作品自带的 README，供列表类命令展示。 */
export function readWorkReadme(workDir: string): string | undefined {
  const path = join(workDir, 'README.md');
  if (!existsSync(path)) return undefined;
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

/** 兼容旧调用：返回当前仓库的 Project 形态。 */
export function asProject(snapshot: WorksSnapshot): Project {
  return { compositions: snapshot.compositions };
}
