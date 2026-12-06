/**
 * Studio 服务端。
 *
 * 架构决策（规格 §10.1 render-first）：
 *
 *   Studio 不在浏览器里重新合成音频。它在 Node 侧用同一个渲染器产出 WAV，
 *   浏览器只负责播放这个文件。
 *
 * 为什么：superdough 在浏览器和 Node 里的行为不完全一致，双引擎必然导致
 * 「试听和导出不一样」。更重要的是，一个进程只能绑定一个 AudioContext，
 * 浏览器里每次刷新都要重建整套效果器状态。交给 Node 渲染后，Studio 拿到的
 * 就是最终产物本身。
 *
 * 服务端职责：
 *   GET  /api/project       项目结构 + 全部作品的 Render Plan
 *   GET  /api/render/:id    渲染 WAV（带缓存，按 revision 命中）
 *   GET  /api/analysis/:id  WAV 分析报告
 *   GET  /api/waveform/:id  波形峰值数据（给时间轴画图）
 *   GET  /api/events        SSE：文件变化时推送新 revision
 */

import { existsSync, readFileSync, mkdirSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { RenderPlan } from '@musickit/core';
import { compileComposition } from '@musickit/strudel';
import { analyzeSymbolic } from '@musickit/analyzer';

export interface StudioComposition {
  /** 完整标识 `<work-id>/<composition-id>`。 */
  readonly id: string;
  /** 所属作品目录名。 */
  readonly workId: string;
  readonly title: string;
  readonly bpm: number;
  readonly bars: number;
  readonly durationSeconds: number;
  readonly revision: string;
  readonly sections: ReadonlyArray<{
    id: string;
    name: string;
    startBar: number;
    bars: number;
    color?: string;
  }>;
  readonly tracks: ReadonlyArray<{
    id: string;
    name: string;
    type: string;
    color?: string;
    gainDb?: number;
    pan?: number;
    eventCount: number;
  }>;
  /** 事件数据，前端画钢琴卷帘用。 */
  readonly events: ReadonlyArray<{
    trackId: string;
    startCycle: number;
    durationCycles: number;
    type: string;
    pitch?: number;
    gain?: number;
    sampleId?: string;
  }>;
  readonly plan: RenderPlan;
}

export interface StudioProject {
  readonly rootDir: string;
  readonly compositions: readonly StudioComposition[];
  readonly diagnostics: ReadonlyArray<{
    severity: string;
    code: string;
    message: string;
    trackId?: string;
  }>;
}

/** 缓存目录：属于派生产物，可随时删除。 */
function cacheDir(rootDir: string): string {
  return join(rootDir, '.musickit', 'cache');
}

function ensureDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
}

/** 缓存文件名：作品标识里的 `/` 不能出现在文件名里。 */
function cacheName(compositionId: string, revision: string): string {
  return `${compositionId.replaceAll('/', '-')}-${revision}.wav`;
}

/** 把项目编译成 Studio 需要的结构。 */
export async function loadStudioProject(
  loadProject: () => Promise<{ rootDir: string; project: { compositions: readonly any[] } }>,
): Promise<StudioProject> {
  const loaded = await loadProject();
  const compositions: StudioComposition[] = [];
  const diagnostics: Array<{
    severity: string;
    code: string;
    message: string;
    trackId?: string;
  }> = [];

  for (const composition of loaded.project.compositions) {
    const { plan, diagnostics: compileDiagnostics } = compileComposition(composition);

    for (const d of compileDiagnostics) {
      diagnostics.push({
        severity: d.severity,
        code: d.code,
        message: d.message,
        trackId: d.trackId,
      });
    }

    if (!plan) continue;

    const workId = (composition as { workId?: string }).workId ?? '';
    compositions.push({
      id: workId ? `${workId}/${composition.id}` : composition.id,
      workId,
      title: composition.title,
      bpm: composition.bpm,
      bars: composition.bars,
      durationSeconds: plan.durationSeconds,
      revision: plan.revision,
      sections: (composition.sections ?? []).map((s: any) => ({
        id: s.id,
        name: s.name,
        startBar: s.startBar,
        bars: s.bars,
        color: s.color,
      })),
      tracks: plan.tracks.map((t) => ({
        id: t.id,
        name: t.name,
        type: t.type,
        color: t.color,
        gainDb: t.gainDb,
        pan: t.pan,
        eventCount: t.eventCount,
      })),
      // 前端只需要画图所需字段，不传整个 params 避免传输过大
      events: plan.events.map((e) => ({
        trackId: e.trackId,
        startCycle: e.startCycle,
        durationCycles: e.durationCycles,
        type: e.type,
        pitch: e.pitch,
        gain: e.gain,
        sampleId: e.sampleId,
      })),
      plan,
    });
  }

  return { rootDir: loaded.rootDir, compositions, diagnostics };
}

/** 渲染 WAV 并缓存。同一个 revision 只渲染一次。 */
export async function renderForStudio(
  project: StudioProject,
  compositionId: string,
  renderPlan: (plan: RenderPlan) => Promise<{ buffer: AudioBuffer; sampleRate: number }>,
  encodeWav: (buffer: AudioBuffer, opts: { sampleRate: number }) => Buffer,
): Promise<{ wav: Buffer; cached: boolean; revision: string }> {
  const composition = project.compositions.find((c) => c.id === compositionId);
  if (!composition) throw new Error(`作品不存在：${compositionId}`);

  const dir = cacheDir(project.rootDir);
  ensureDir(dir);
  const wavPath = join(dir, cacheName(compositionId, composition.revision));

  if (existsSync(wavPath)) {
    return { wav: readFileSync(wavPath), cached: true, revision: composition.revision };
  }

  const rendered = await renderPlan(composition.plan);
  const wav = encodeWav(rendered.buffer, { sampleRate: rendered.sampleRate });
  writeFileSync(wavPath, wav);

  return { wav, cached: false, revision: composition.revision };
}

/** 波形峰值，给时间轴画缩略波形。 */
export async function waveformFor(
  project: StudioProject,
  compositionId: string,
  buckets = 1200,
): Promise<Array<{ min: number; max: number }> | null> {
  const composition = project.compositions.find((c) => c.id === compositionId);
  if (!composition) return null;

  const dir = cacheDir(project.rootDir);
  const wavPath = join(dir, cacheName(compositionId, composition.revision));
  if (!existsSync(wavPath)) return null;

  // 动态导入：只在确实需要波形时才加载解码器。
  const { decodeWav } = await import('@musickit/analyzer');
  const decoded = decodeWav(readFileSync(wavPath));

  const frames = decoded.frames;
  const bucketSize = Math.max(1, Math.ceil(frames / buckets));
  const result: Array<{ min: number; max: number }> = [];
  const channels = decoded.channels;

  for (let b = 0; b < buckets; b++) {
    const start = b * bucketSize;
    if (start >= frames) break;
    const end = Math.min(frames, start + bucketSize);
    let min = 0;
    let max = 0;
    for (const channel of channels) {
      for (let i = start; i < end; i++) {
        const v = channel[i]!;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    result.push({ min, max });
  }

  return result;
}

/** 分析报告（符号分析不需要渲染，随时可用）。 */
export function analysisFor(
  project: StudioProject,
  compositionId: string,
): ReturnType<typeof analyzeSymbolic> | null {
  const composition = project.compositions.find((c) => c.id === compositionId);
  if (!composition) return null;
  return analyzeSymbolic(composition.plan);
}

/** 缓存目录里某作品的全部文件大小，用于诊断面板。 */
export function cacheStats(rootDir: string): { files: number; bytes: number } {
  const dir = cacheDir(rootDir);
  if (!existsSync(dir)) return { files: 0, bytes: 0 };

  let files = 0;
  let bytes = 0;
  for (const name of readdirSync(dir)) {
    const stats = statSync(join(dir, name));
    files++;
    bytes += stats.size;
  }
  return { files, bytes };
}

/** 内容哈希，用于判断是否需要重新渲染。 */
export function hashContent(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
}
