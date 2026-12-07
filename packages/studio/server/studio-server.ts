/**
 * Studio HTTP 服务。
 *
 * 与 Vite 开发服务器配合：Vite 负责前端构建与 HMR，本服务负责数据与音频。
 * 两者由 `musickit studio` 一起启动。
 *
 * 热更新策略（规格 §12）：
 *   - 监听 src/ 下的文件变化，防抖 300ms
 *   - 重新编译；编译失败则保留上一次有效结果，只把错误推给前端
 *   - 编译成功则通过 SSE 推送新 revision，前端自行决定是否切换
 *
 * 关键：**绝不让一次编译失败清空界面**。最后一次有效作品必须一直在。
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { watch } from 'node:fs';

export interface StudioServerOptions {
  readonly rootDir: string;
  readonly port: number;
  readonly host?: string;
  /** 重新加载项目（由 CLI 注入，避免 studio 包依赖 cli 的加载逻辑）。 */
  readonly loadProject: () => Promise<unknown>;
  /** 编译项目；失败时应抛出，服务会保留旧结果。 */
  readonly compile: (loaded: unknown) => Promise<StudioPayload>;
  /**
   * 渲染指定作品为 WAV。
   *
   * `audibleTrackIds` 是 M/S 试听的实现方式：把「哪些轨在响」交给渲染器，
   * 用同一份 Render Plan 重渲染一个子集。为空或未提供时渲染整首混音。
   */
  readonly renderWav: (
    compositionId: string,
    options?: { audibleTrackIds?: readonly string[] },
  ) => Promise<Uint8Array>;
  /**
   * 波形峰值点（可选）。
   *
   * 不作为必填项：自定义后端可能只有「能出声」而没有波形能力。缺失时路由返回
   * 501 而不是让整个 Studio 起不来——这正是能力降级的要求。
   */
  readonly waveformFor?: (
    compositionId: string,
  ) => Promise<ReadonlyArray<{ min: number; max: number }> | null>;
  /** 可选：前端静态资源目录（生产模式）。 */
  readonly staticDir?: string;
}

export interface StudioPayload {
  readonly compositions: readonly unknown[];
  readonly diagnostics: ReadonlyArray<{ severity: string; message: string }>;
}

interface SseClient {
  res: ServerResponse;
}

/** 最近一次成功编译的结果。编译失败时不清空。 */
let lastGood: StudioPayload | null = null;
let lastError: string | null = null;
let currentRevision = 0;

const sseClients = new Set<SseClient>();

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
  });
  res.end(payload);
}

function sendBytes(res: ServerResponse, status: number, body: Uint8Array, type: string): void {
  res.writeHead(status, {
    'content-type': type,
    'content-length': body.byteLength,
    'cache-control': 'no-store',
  });
  res.end(Buffer.from(body));
}

function broadcast(event: string, data: unknown): void {
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.res.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wav': 'audio/wav',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

export function createStudioServer(options: StudioServerOptions) {
  const { rootDir, loadProject, compile, renderWav, waveformFor, staticDir } = options;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const path = url.pathname;

    try {
      // ---------------------------------------------------------- API
      if (path === '/api/project') {
        // 前端 store 期望 data 直接是作品数组，诊断单独一个字段。
        // 这里做这层解包，而不是让前端去猜包装结构。
        sendJson(res, 200, {
          ok: true,
          revision: currentRevision,
          data: lastGood?.compositions ?? null,
          diagnostics: lastGood?.diagnostics ?? [],
          // 有错误时同时返回最后一次有效数据和错误，前端两者都要用
          error: lastError,
        });
        return;
      }

      if (path.startsWith('/api/render/')) {
        const id = decodeURIComponent(path.slice('/api/render/'.length));
        // M/S 试听：`?tracks=a,b` 只渲染这些轨。未提供则渲染整首。
        const tracksParam = url.searchParams.get('tracks');
        const audibleTrackIds = tracksParam
          ? tracksParam.split(',').map((t) => t.trim()).filter(Boolean)
          : undefined;

        const wav = await renderWav(id, audibleTrackIds ? { audibleTrackIds } : undefined);
        sendBytes(res, 200, wav, 'audio/wav');
        return;
      }

      // 波形峰值：时间轴上给采样轨画缩略波形。
      //
      // 401 个点的数组比整段 WAV 小三个数量级，前端不需要下载音频就能画图。
      // 返回值属于某个 revision，前端据此判断是否与当前事件数据同源。
      if (path.startsWith('/api/waveform/')) {
        if (!waveformFor) {
          sendJson(res, 501, { ok: false, error: '该后端未提供波形能力' });
          return;
        }
        const id = decodeURIComponent(path.slice('/api/waveform/'.length));
        const points = await waveformFor(id);
        if (!points) {
          // 还没有渲染过该作品：这不是错误，只是暂时没有波形
          sendJson(res, 404, { ok: false, error: '尚未渲染，暂无波形数据' });
          return;
        }
        sendJson(res, 200, { ok: true, revision: currentRevision, data: points });
        return;
      }

      if (path === '/api/events') {
        // SSE：保持连接，推送文件变化
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        res.write(`event: ready\ndata: {"revision":${currentRevision}}\n\n`);
        const client: SseClient = { res };
        sseClients.add(client);
        req.on('close', () => sseClients.delete(client));
        return;
      }

      if (path === '/api/health') {
        sendJson(res, 200, { ok: true, revision: currentRevision });
        return;
      }

      // ------------------------------------------------- static (生产模式)
      if (staticDir && existsSync(staticDir)) {
        const safe = path === '/' ? '/index.html' : path;
        const file = join(staticDir, safe.replace(/\.\./g, ''));
        if (existsSync(file)) {
          const type = MIME[extname(file)] ?? 'application/octet-stream';
          sendBytes(res, 200, readFileSync(file), type);
          return;
        }
        // SPA 回退
        const index = join(staticDir, 'index.html');
        if (existsSync(index)) {
          sendBytes(res, 200, readFileSync(index), MIME['.html']!);
          return;
        }
      }

      sendJson(res, 404, { ok: false, error: '未找到该路径' });
    } catch (error) {
      sendJson(res, 500, {
        ok: false,
        error: (error as Error).message,
      });
    }
  });

  // ---------------------------------------------------------- 初始编译
  async function recompile(reason: string): Promise<void> {
    try {
      const loaded = await loadProject();
      const payload = await compile(loaded);
      lastGood = payload;
      lastError = null;
      currentRevision++;
      broadcast('update', { revision: currentRevision, reason, diagnostics: payload.diagnostics });
    } catch (error) {
      // 保留 lastGood —— 这是「无效代码不破坏最后一次有效作品」的实现
      lastError = (error as Error).message;
      broadcast('error', { revision: currentRevision, reason, message: lastError });
    }
  }

  // ---------------------------------------------------------- 文件监听
  let debounce: NodeJS.Timeout | undefined;
  function startWatching(): () => void {
    // 监听范围必须覆盖创作实际会改的东西：作品目录、共享资源、入口配置。
    // 只监听 src/ 与 public/ 是旧的单工程布局，会让改了作品却界面不更新，
    // 而错误又只在「看起来没反应」时才发现。
    const watchDirs = [
      join(rootDir, 'works'),
      join(rootDir, 'shared'),
      join(rootDir, 'music.config.ts'),
    ].filter((p) => existsSync(p));

    if (watchDirs.length === 0) {
      // 不静默跳过：监听不到任何东西时热更新根本没生效，必须让人看见
      process.stderr.write(
        `! 没有可监听的目录（已查找 works/、shared/、music.config.ts）。热更新不可用。\n`,
      );
    }

    const watchers = watchDirs.map((dir) =>
      watch(dir, { recursive: true }, () => {
        // 防抖：agent 连续写多个文件时只触发一次
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => void recompile('file-change'), 300);
      }),
    );

    return () => {
      for (const watcher of watchers) watcher.close();
      if (debounce) clearTimeout(debounce);
    };
  }

  return {
    server,
    async listen(): Promise<{ port: number; url: string }> {
      await recompile('initial');
      const stopWatching = startWatching();

      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(options.port, options.host ?? '127.0.0.1', () => resolve());
      });

      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : options.port;

      // 关闭时清理，避免进程挂住
      const shutdown = () => {
        stopWatching();
        for (const client of sseClients) client.res.end();
        sseClients.clear();
        server.close();
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);

      return {
        port: actualPort,
        url: `http://${options.host ?? '127.0.0.1'}:${actualPort}`,
      };
    },
    close(): Promise<void> {
      for (const client of sseClients) client.res.end();
      sseClients.clear();
      return new Promise((resolve) => server.close(() => resolve()));
    },
    getState() {
      return { lastGood, lastError, currentRevision };
    },
  };
}

/** 供测试使用：重置模块级状态。 */
export function __resetStudioState(): void {
  lastGood = null;
  lastError = null;
  currentRevision = 0;
  sseClients.clear();
}
