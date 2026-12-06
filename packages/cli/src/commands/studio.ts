/**
 * `musickit studio` — 启动本地 Studio。
 *
 * 职责是把三个东西接起来：
 *   1. 作品发现与加载（works 下每个目录的 index.ts）
 *   2. studio 的数据编译（Render Plan → 前端结构）
 *   3. Node 侧渲染（复用 @musickit/renderer，保证试听与导出同源）
 *
 * 故意不在浏览器里重新合成音频：一个进程只能绑定一个 AudioContext，
 * 而且双引擎会导致「试听和导出不一致」。
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RenderPlan } from '@musickit/core';
import type { WorksSnapshot } from '../project.ts';
import { loadWorkSnapshotInChild } from '../project.ts';
import { CliError, ErrorType } from '../output.ts';

export interface StudioOptions {
  readonly port: number;
  readonly open: boolean;
}

/** 找到 studio 包内前端产物。 */
function resolveStudioDist(): string | undefined {
  // 源码开发时前端由 Vite 单独服务；这里只在存在构建产物时用于生产模式。
  const candidates = [
    join(import.meta.dirname, '..', '..', 'studio', 'dist', 'client'),
    join(import.meta.dirname, '..', '..', '..', 'studio', 'dist', 'client'),
  ];

  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'index.html'))) return candidate;
  }

  try {
    const resolved = import.meta.resolve?.('@musickit/studio/package.json');
    if (resolved) {
      const clientDir = join(import.meta.dirname, '..', 'dist', 'client');
      if (existsSync(join(clientDir, 'index.html'))) return clientDir;
    }
  } catch {
    // 解析不到就返回 undefined，由调用方处理
  }

  return undefined;
}

export async function startStudio(snapshot: WorksSnapshot, options: StudioOptions): Promise<void> {
  // 动态导入：只有真的启动 Studio 时才加载 React 生态的依赖，
  // 不影响 `musickit check` 等命令的启动速度。
  const studioModule = await import('@musickit/studio/server');
  const { createStudioServer } = studioModule;

  const { renderPlan, audioBufferToWav } = await import('@musickit/renderer');

  // 最近一次成功编译的快照。编译失败时保留它，界面不清空。
  let cache = new Map<string, { data: Record<string, unknown>; plan: RenderPlan; durationSeconds: number }>();

  const server = createStudioServer({
    rootDir: snapshot.rootDir,
    port: options.port,

    loadProject: async () => snapshot,

    compile: async () => {
      const result = await loadWorkSnapshotInChild(snapshot.rootDir);

      if (!result.ok) {
        // 抛错让服务端保留上一次有效结果
        throw new Error(result.error ?? '编译失败');
      }

      // 同一份快照里替换掉旧的，未出现在结果里的作品即视为已删除
      const next = new Map<string, { data: Record<string, unknown>; plan: RenderPlan; durationSeconds: number }>();
      for (const item of result.compositions ?? []) {
        const plan = item['plan'] as RenderPlan;
        next.set(item['qualifiedId'] as string, {
          data: item,
          plan,
          durationSeconds: item['durationSeconds'] as number,
        });
      }
      cache = next;

      return {
        compositions: (result.compositions ?? []).map((item) => ({
          id: item['qualifiedId'],
          workId: item['workId'],
          title: item['title'],
          bpm: item['bpm'],
          bars: item['bars'],
          durationSeconds: item['durationSeconds'],
          revision: item['revision'],
          sections: item['sections'],
          tracks: item['tracks'],
          events: item['events'],
        })),
        diagnostics: [
          ...(result.diagnostics ?? []).map((d) => ({ severity: d.severity, message: d.message })),
          // 加载失败的作品作为警告呈现：它们不阻止其他作品播放
          ...(result.failures ?? []).map((f) => ({
            severity: 'error' as const,
            message: `作品 ${f.workId} 加载失败：${f.error}`,
          })),
        ],
      };
    },

    renderWav: async (compositionId: string) => {
      const entry = cache.get(compositionId);
      if (!entry) throw new Error(`作品不存在：${compositionId}`);

      const safeName = compositionId.replaceAll('/', '-');
      const dir = join(snapshot.rootDir, '.musickit', 'cache');
      const wavPath = join(dir, `${safeName}-${entry.data['revision'] as string}.wav`);

      // 同 revision 直接命中缓存
      if (existsSync(wavPath)) return readFileSync(wavPath);

      // 每次渲染都必须在新进程里跑：superdough 每进程只能绑定一个
      // AudioContext。这里用独立子进程完成隔离。
      const wav = await renderInChild(entry.plan, entry.data['durationSeconds'] as number + entry.plan.tailSeconds);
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
      `  仓库    ${snapshot.rootDir}\n` +
      `  作品    ${snapshot.works.length} 个目录，${snapshot.compositions.length} 首\n\n` +
      `  修改 works/ 下的文件后界面会自动更新。\n` +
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
    const { renderPlan, audioBufferToWav } = await import('@musickit/renderer');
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

async function openBrowser(url: string): Promise<void> {
  const { spawn } = await import('node:child_process');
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

/** 启动前的可用性检查。 */
export function assertStudioAvailable(): void {
  try {
    import.meta.resolve?.('@musickit/studio/server');
  } catch {
    throw new CliError(ErrorType.INTERNAL_ERROR, '无法解析 @musickit/studio。', {
      hint: '运行 `npm install` 重建 workspace 链接。',
    });
  }
}
