/**
 * `musickit studio` — 启动本地 Studio。
 *
 * 职责是把三个东西接起来：
 *   1. CLI 已有的项目加载逻辑（避免 studio 依赖 cli）
 *   2. studio 的数据编译（Render Plan → 前端结构）
 *   3. Node 侧渲染（复用 @musickit/renderer，保证试听与导出同源）
 *
 * 故意不在浏览器里重新合成音频：一个进程只能绑定一个 AudioContext，
 * 而且双引擎会导致「试听和导出不一致」。
 */

import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RenderPlan } from '@musickit/core';
import { compileComposition } from '@musickit/strudel';
import type { LoadedProject } from '../project.ts';
import { loadCompiledInChild } from '../project.ts';
import { CliError, ErrorType } from '../output.ts';

export interface StudioOptions {
  readonly port: number;
  readonly open: boolean;
}

/** 找到 studio 包内前端产物。 */
function resolveStudioDist(): string | undefined {
  const here = dirname(fileURLToPath(import.meta.url));

  // 候选路径覆盖两种布局：
  //   monorepo:  packages/cli/{src,dist}/commands -> packages/studio/dist/client
  //   installed: node_modules/@musickit/cli/dist/commands -> node_modules/@musickit/studio/dist/client
  const candidates = [
    join(here, '../../../studio/dist/client'),
    join(here, '../../studio/dist/client'),
  ];

  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'index.html'))) return candidate;
  }

  // 最后尝试通过包解析（安装后的真实位置）
  try {
    const resolved = import.meta.resolve?.('@musickit/studio/package.json');
    if (resolved) {
      const pkgDir = dirname(fileURLToPath(resolved));
      const clientDir = join(pkgDir, 'dist', 'client');
      if (existsSync(join(clientDir, 'index.html'))) return clientDir;
    }
  } catch {
    // 解析不到就返回 undefined，由调用方处理
  }

  return undefined;
}

export async function startStudio(
  loaded: LoadedProject,
  options: StudioOptions,
): Promise<void> {
  // 动态导入：只有真的启动 Studio 时才加载 React 生态的依赖，
  // 不影响 `musickit check` 等命令的启动速度。
  const studioModule = await import('@musickit/studio/server');
  const { createStudioServer, renderForStudio } = studioModule;

  // 渲染器只在 Studio 里用，同样延迟加载
  const { renderPlan, audioBufferToWav } = await import('@musickit/renderer');

  // Studio 需要在每次文件变化时重新执行音乐源码。ESM 模块缓存会阻止这一点，
  // 所以编译放在独立子进程里完成（见 loadCompiledInChild 的说明）。
  let cachedCompositions: any[] = [];
  let cachedPlans = new Map<string, RenderPlan>();

  const server = createStudioServer({
    rootDir: loaded.rootDir,
    port: options.port,

    loadProject: async () => loaded,

    compile: async () => {
      const result = await loadCompiledInChild(loaded.rootDir, loaded.entryPath);

      if (!result.ok) {
        // 抛错让服务端保留上一次有效结果（规格 §12）
        throw new Error(result.error ?? '编译失败');
      }

      cachedCompositions = result.compositions ?? [];
      cachedPlans = new Map((result.compositions ?? []).map((c) => [c.id, c.plan as RenderPlan]));

      return {
        compositions: cachedCompositions,
        diagnostics: (result.diagnostics ?? []).map((d) => ({
          severity: d.severity,
          message: d.message,
        })),
      };
    },

    renderWav: async (compositionId: string) => {
      const composition = cachedCompositions.find((c) => c.id === compositionId);
      if (!composition) throw new Error(`作品不存在：${compositionId}`);

      const plan = cachedPlans.get(compositionId);
      if (!plan) throw new Error(`作品 ${compositionId} 尚未编译`);

      const dir = join(loaded.rootDir, '.musickit', 'cache');
      const wavPath = join(dir, `${compositionId}-${composition.revision}.wav`);

      // 同 revision 直接命中缓存
      if (existsSync(wavPath)) {
        const { readFileSync } = await import('node:fs');
        return readFileSync(wavPath);
      }

      // 每次渲染都必须在新进程里跑：superdough 每进程只能绑定一个
      // AudioContext。这里用渲染 worker 完成隔离。
      const wav = await renderInChild(plan, composition.durationSeconds + plan.tailSeconds);
      const { mkdirSync, writeFileSync } = await import('node:fs');
      mkdirSync(dir, { recursive: true });
      writeFileSync(wavPath, wav);
      return wav;
    },

    staticDir: resolveStudioDist(),
  });

  const { url } = await server.listen();

  process.stdout.write(
    `\n  MusicKit Studio\n\n` +
      `  地址    ${url}\n` +
      `  项目    ${loaded.rootDir}\n` +
      `  作品    ${loaded.project.compositions.length} 个\n\n` +
      `  修改 src/ 下的文件后界面会自动更新。\n` +
      `  编译失败时会保留上一次有效版本。\n\n` +
      `  按 Ctrl+C 停止。\n\n`,
  );

  if (options.open) {
    await openBrowser(url);
  }

  // 保持进程存活，直到用户中断
  await new Promise<void>((resolve) => {
    const shutdown = () => {
      void server.close().then(resolve);
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  });
}

/**
 * 在独立子进程里渲染并返回 WAV 字节。
 *
 * 必须隔离：superdough 每个进程只能绑定一个 AudioContext，Studio 里切换作品
 * 需要多次渲染。复用进程会抛 "Attempting to connect nodes from different contexts"。
 */
async function renderInChild(plan: RenderPlan, totalSeconds: number): Promise<Buffer> {
  const { spawn } = await import('node:child_process');

  const script = `
    const { renderPlan } = await import('@musickit/renderer');
    const { audioBufferToWav } = await import('@musickit/renderer');
    const plan = JSON.parse(process.env.MUSICKIT_PLAN);
    const total = Number(process.env.MUSICKIT_TOTAL);
    const rendered = await renderPlan(plan);
    const wav = audioBufferToWav(rendered.buffer, {
      sampleRate: rendered.sampleRate,
      bitDepth: 24,
      maxDurationSeconds: total,
    });
    process.stdout.write(wav.toString('base64'));
  `;

  return new Promise<Buffer>((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '--eval', script], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        MUSICKIT_PLAN: JSON.stringify(plan),
        MUSICKIT_TOTAL: String(totalSeconds),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const chunks: Buffer[] = [];
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.on('exit', (code) => {
      if (code !== 0) {
        reject(new Error(`渲染子进程失败：${stderr.split('\n').slice(-3).join(' ')}`));
        return;
      }
      resolve(Buffer.from(Buffer.concat(chunks).toString('ascii'), 'base64'));
    });

    child.on('error', reject);
  });
}

async function openBrowser(url: string): Promise<void> {  const { spawn } = await import('node:child_process');
  const command =
    process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];

  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.unref();
  } catch {
    // 打不开浏览器不是致命错误，用户手动访问即可
  }
}

/** 编译期校验：确保 studio 包确实安装了。 */
export function assertStudioAvailable(): void {
  try {
    // 只做解析检查，不真正加载
    import.meta.resolve?.('@musickit/studio/server');
  } catch {
    throw new CliError(
      ErrorType.INTERNAL_ERROR,
      '未安装 @musickit/studio，无法启动 Studio。',
      {
        hint:
          'Studio 依赖 React 和 Vite。运行 `npm i @musickit/studio`，' +
          '或在 monorepo 中运行 `pnpm install`。',
      },
    );
  }
}
