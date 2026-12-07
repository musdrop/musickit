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

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';import type { RenderPlan } from '@musickit/core';
import { filterPlanToTracks } from '@musickit/renderer';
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

/**
 * 确保前端产物存在，必要时现场构建一次。
 *
 * 服务端是源码直跑的，但浏览器无法执行 `.tsx`，前端必须先由 Vite 打成 bundle。
 * 这件事过去由发布流程里的构建步骤保证；去掉构建步骤后就没人做了——表现是
 * `npm run dev` 打开页面 404，而终端一切正常，很难判断问题出在哪。
 *
 * 产物落在 `packages/studio/dist/client`（已 gitignore），只构建一次。
 */
async function ensureStudioAssets(rootDir: string): Promise<string> {
  const studioDir = join(rootDir, 'packages', 'studio');
  const existing = resolveStudioDist();

  if (existing && !isStudioBundleStale(studioDir, existing)) return existing;

  const viteBin = join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');

  if (!existsSync(studioDir) || !existsSync(viteBin)) {
    throw new CliError(ErrorType.INTERNAL_ERROR, 'Studio 前端产物不存在，且无法就地构建。', {
      hint: '在仓库根运行 `npm run build:studio`，或确认 node_modules 已安装。',
    });
  }

  process.stdout.write(
    existing ? '  Studio 前端源码已变化，正在重建…\n' : '  首次启动：正在构建 Studio 前端…\n',
  );

  const { spawnSync } = await import('node:child_process');
  const result = spawnSync(process.execPath, [viteBin, 'build'], {
    cwd: studioDir,
    stdio: 'inherit',
  });

  if (result.status !== 0) {
    throw new CliError(ErrorType.INTERNAL_ERROR, 'Studio 前端构建失败，见上方输出。');
  }

  const built = resolveStudioDist();
  if (!built) {
    throw new CliError(ErrorType.INTERNAL_ERROR, '构建完成但没有找到 dist/client/index.html。');
  }

  return built;
}

/**
 * 判断前端产物是否比源码旧。
 *
 * 只在产物缺失时构建是不够的：改了 `packages/studio/src` 之后产物仍存在，
 * 于是 `npm run dev` 一直提供旧 bundle——界面行为和源码对不上，而且没有任何
 * 提示。这和「改了作品文件界面不更新」是同一类问题，只是发生在框架自己的前端上。
 */
function isStudioBundleStale(studioDir: string, distDir: string): boolean {
  const entry = join(distDir, 'index.html');
  let bundleTime: number;
  try {
    bundleTime = statSync(entry).mtimeMs;
  } catch {
    return true;
  }

  // 只看源码与配置，不遍历 node_modules
  const sources = [join(studioDir, 'src'), join(studioDir, 'index.html')];
  sources.push(join(studioDir, 'vite.config.ts'));

  for (const source of sources) {
    if (!existsSync(source)) continue;

    if (statSync(source).isDirectory()) {
      for (const file of walkFiles(source, 2000)) {
        if (statSync(file).mtimeMs > bundleTime) return true;
      }
    } else if (statSync(source).mtimeMs > bundleTime) {
      return true;
    }
  }

  return false;
}

/** 递归列出文件，带上限以免在异常目录结构上卡住。 */
function walkFiles(dir: string, limit: number): string[] {
  const out: string[] = [];
  const stack = [dir];

  while (stack.length > 0 && out.length < limit) {
    const current = stack.pop()!;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const full = join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else out.push(full);
    }
  }

  return out;
}

export async function startStudio(snapshot: WorksSnapshot, options: StudioOptions): Promise<void> {
  // 动态导入：只有真的启动 Studio 时才加载 React 生态的依赖，
  // 不影响 `musickit check` 等命令的启动速度。
  const studioModule = await import('@musickit/studio/server');
  const { createStudioServer } = studioModule;

  const { renderPlan, audioBufferToWav } = await import('@musickit/renderer');

  // 最近一次成功编译的快照。编译失败时保留它，界面不清空。
  // 单个作品加载失败时也只替换该作品以外的条目，见 compile()。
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

      // 同一份快照里替换掉旧的。
      //
      // 两条判断必须分开，否则会混淆「编译失败」和「确实删除」：
      //   - 目录整个消失          → 作品确实被删除，清掉
      //   - 目录还在但这一首没有产出：
      //       · 该目录加载失败     → 保留上一次有效数据（用户只是写坏了代码）
      //       · 该目录加载成功     → 这一首已从注册中移除，清掉
      //
      // 按 workId 判断存活是不够的：同一目录里删掉其中一首曲子时目录还在，
      // 那首曲子会永远留在列表里。
      const failedWorkIds = new Set((result.failures ?? []).map((f) => f.workId));
      const presentWorkIds = new Set((result.works ?? []).map((w) => w.workId));
      const freshIds = new Set(
        (result.compositions ?? []).map((item) => item['qualifiedId'] as string),
      );

      const next = new Map(cache);
      for (const [qualifiedId] of next) {
        if (freshIds.has(qualifiedId)) continue;

        const workId = qualifiedId.slice(0, qualifiedId.indexOf('/'));
        const directoryGone = !presentWorkIds.has(workId);
        const loadFailed = failedWorkIds.has(workId);

        // 目录消失，或目录正常但这一首没了 → 确实删除
        if (directoryGone || !loadFailed) next.delete(qualifiedId);
        // 否则：加载失败 → 保留旧快照
      }

      for (const item of result.compositions ?? []) {
        const plan = item['plan'] as RenderPlan;
        next.set(item['qualifiedId'] as string, {
          data: item,
          plan,
          durationSeconds: item['durationSeconds'] as number,
        });
      }

      cache = next;

      // 编译成功的作品来自新快照，加载失败的作品沿用旧数据
      const fresh = new Set(
        (result.compositions ?? []).map((item) => item['qualifiedId'] as string),
      );

      return {
        compositions: [...cache].map(([id, entry]) => ({
          id,
          workId: entry.data['workId'],
          title: entry.data['title'],
          bpm: entry.data['bpm'],
          bars: entry.data['bars'],
          durationSeconds: entry.data['durationSeconds'],
          revision: entry.data['revision'],
          sections: entry.data['sections'],
          tracks: entry.data['tracks'],
          events: entry.data['events'],
          stale: !fresh.has(id),
        })),
        diagnostics: [
          ...(result.diagnostics ?? []).map((d) => ({ severity: d.severity, message: d.message })),
          // 加载失败的作品作为错误呈现：它不阻止其他作品播放
          ...(result.failures ?? []).map((f) => ({
            severity: 'error' as const,
            message: `作品 ${f.workId} 加载失败，界面显示的是它上一次有效版本：${f.error}`,
          })),
        ],
      };
    },

    renderWav: async (compositionId: string, options) => {
      const entry = cache.get(compositionId);
      if (!entry) throw new Error(`作品不存在：${compositionId}`);

      // M/S 试听通过「按选中的轨道子集重渲染同一份 Render Plan」实现，
      // 而不是在浏览器里另做一套音频引擎：后者会让试听和导出不一致。
      // 轨道子集是 Render Plan 的纯函数，所以声音与导出的那份完全同源。
      const audibleTrackIds = options?.audibleTrackIds;
      const isolated =
        audibleTrackIds !== undefined &&
        audibleTrackIds.length < entry.plan.tracks.length;

      const plan = isolated
        ? filterPlanToTracks(entry.plan, audibleTrackIds)
        : entry.plan;

      const revision = (entry.data['revision'] as string) + (isolated ? `-${audibleTrackIds.join('.')}` : '');

      const safeName = compositionId.replaceAll('/', '-');
      const dir = join(snapshot.rootDir, '.musickit', 'cache');
      const wavPath = join(dir, `${safeName}-${revision.replace(/[^a-zA-Z0-9._-]/g, '_')}.wav`);

      // 同 revision 直接命中缓存
      if (existsSync(wavPath)) return readFileSync(wavPath);

      // 每次渲染都必须在新进程里跑：superdough 每进程只能绑定一个
      // AudioContext。这里用独立子进程完成隔离。
      const wav = await renderInChild(
        plan,
        (entry.data['durationSeconds'] as number) + plan.tailSeconds,
      );
      mkdirSync(dir, { recursive: true });
      writeFileSync(wavPath, wav);
      return wav;
    },

    staticDir: await ensureStudioAssets(snapshot.rootDir),

    // 波形取自磁盘上已渲染的 WAV。用与 renderWav 相同的缓存文件名规则，
    // 所以「刚播放过的作品」立刻就有波形，没渲染过的返回 null。
    waveformFor: async (compositionId: string) => {
      const entry = cache.get(compositionId);
      if (!entry) return null;

      const safeName = compositionId.replaceAll('/', '-');
      const wavPath = join(
        snapshot.rootDir,
        '.musickit',
        'cache',
        `${safeName}-${entry.data['revision'] as string}.wav`,
      );
      if (!existsSync(wavPath)) return null;

      const { decodeWav } = await import('@musickit/analyzer');
      const decoded = decodeWav(readFileSync(wavPath));

      // 缩到固定点数：前端只用来画缩略图，传整段采样没有意义。
      const buckets = 800;
      const bucketSize = Math.max(1, Math.ceil(decoded.frames / buckets));
      const points: Array<{ min: number; max: number }> = [];

      for (let b = 0; b < buckets; b++) {
        const start = b * bucketSize;
        if (start >= decoded.frames) break;
        const end = Math.min(decoded.frames, start + bucketSize);
        let min = 0;
        let max = 0;
        for (const channel of decoded.channels) {
          for (let i = start; i < end; i++) {
            const v = channel[i]!;
            if (v < min) min = v;
            if (v > max) max = v;
          }
        }
        points.push({ min, max });
      }

      return points;
    },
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
