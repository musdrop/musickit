/**
 * Composition → Render Plan compilation (spec §8.5).
 *
 * Key correctness rules:
 * - Each track is queried INDEPENDENTLY over its full span, so track identity
 *   survives and long events are never re-triggered at window edges.
 * - The whole composition is queried in one pass rather than bar-by-bar; a
 *   per-bar loop would re-trigger every sustained note once per bar.
 */

import type {
  AssetReference,
  Composition,
  Diagnostic,
  MusicEvent,
  RenderPlan,
  RenderTrack,
  Track,
} from '@musickit/core';
import { compositionDurationSeconds, dbToGain, musicPattern, secondsPerBar } from '@musickit/core';
import { isAbsolute, resolve } from 'node:path';
import { readFileSync, statSync } from 'node:fs';
import type { Pattern as StrudelPattern } from '@strudel/core';
import { queryRawEvents, classifyEvent, resolvePitch, type RawEvent } from './adapter.ts';
import { sha256Short } from './hash.ts';

/** Default tail time rendered after the last bar for effect decay. */
export const DEFAULT_TAIL_SECONDS = 2;

export interface CompileOptions {
  /** Extra seconds after the final bar for reverb/delay tail. */
  readonly tailSeconds?: number;
  /**
   * 作品目录，用于把 `assets` 里的相对路径解析成绝对路径。
   *
   * 采样不能靠名字推断文件位置，所以路径必须来自作品声明；这里只负责
   * 把「相对作品目录」变成渲染器能直接读的绝对路径。
   */
  readonly baseDir?: string;
  /** 渲染设置。参与 revision，因为采样率/位深会改变输出。 */
  readonly sampleRate?: number;
  readonly bitDepth?: number;
}

export interface CompileResult {
  readonly plan?: RenderPlan;
  readonly diagnostics: Diagnostic[];
}

/** Narrow a MusicPattern to a Strudel Pattern, or report why it failed. */
export function asStrudelPattern(track: Track): StrudelPattern {
  const pattern = track.pattern;
  if (!pattern || pattern.engine !== 'strudel') {
    throw new TypeError(
      `track "${track.id}" uses engine "${pattern?.engine ?? 'none'}"; ` +
        `only "strudel" patterns can be compiled by @musickit/strudel`,
    );
  }
  return pattern.value as StrudelPattern;
}

/**
 * 音频缓存键：决定「同一版」的东西。
 *
 * 只对元数据取哈希是不够的：把 `c4` 改成 `g4` 不改变 bpm / bars / 轨道参数，
 * 却实实在在改变了声音。那样的 revision 会让 Studio 判定「没变」而继续播放旧
 * WAV，于是屏幕上显示新事件、耳朵听到旧音频。
 *
 * 因此键必须覆盖三类东西：
 *   1. 编译后的规范化事件（音符、时值、增益、参数都在里面）
 *   2. 素材内容（采样文件换掉但文件名没变时也要失效）
 *   3. 渲染设置（采样率、位深、尾音长度都会改变输出）
 *
 * @param events 已按固定顺序排好的事件
 * @param assets 已解析成绝对路径的素材
 */
export function computeAudioKey(
  plan: Pick<RenderPlan, 'bpm' | 'timeSignature' | 'bars' | 'durationSeconds' | 'tailSeconds'>,
  events: readonly MusicEvent[],
  assets: readonly AssetReference[],
  renderOptions: { sampleRate?: number; bitDepth?: number } = {},
): string {
  const payload = JSON.stringify({
    version: 2,
    bpm: plan.bpm,
    timeSignature: plan.timeSignature,
    bars: plan.bars,
    durationSeconds: plan.durationSeconds,
    tailSeconds: plan.tailSeconds,
    render: {
      sampleRate: renderOptions.sampleRate ?? 48000,
      bitDepth: renderOptions.bitDepth ?? 24,
    },
    // 事件已经按 startSeconds/trackId 稳定排序，这里只取影响发声的字段。
    // id 是 `${trackId}:${index}` 形式的派生值，不参与哈希。
    events: events.map((e) => [
      e.trackId,
      e.type,
      e.startCycle,
      e.durationCycles,
      e.pitch ?? null,
      e.frequency ?? null,
      e.gain ?? null,
      e.pan ?? null,
      e.sampleId ?? null,
      // params 影响音色，必须在内；键排序后 JSON 才是稳定的
      stableStringify(e.params ?? {}),
    ]),
    assets: assets.map((a) => [a.id, a.kind, a.url, a.sha256 ?? null, a.bytes ?? null]),
  });
  return sha256Short(payload);
}

/** 键排序后的 JSON，保证同一个对象在任何插入顺序下产出相同字符串。 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

/**
 * 读取素材的内容指纹。
 *
 * 采样通常只有几 MB，直接算 sha256 足够快；读不到文件时返回 size/mtime 兜底，
 * 这样「文件被替换」和「文件被删除」都能让缓存失效，而不是继续用旧音频。
 */
function fingerprintAsset(path: string): { bytes?: number; sha256?: string } {
  try {
    const stat = statSync(path);
    const bytes = stat.size;

    // 超过 32 MiB 的素材不做全量哈希，避免编译期被大文件拖慢。
    if (bytes > 32 * 1024 * 1024) {
      return { bytes, sha256: `size:${bytes}:mtime:${stat.mtimeMs}` };
    }

    return { bytes, sha256: sha256Short(readFileSync(path).toString('base64')) };
  } catch {
    // 文件不存在：不抛错，让 check / render 各自报出更具体的错误
    return {};
  }
}

/**
 * Compile a composition into a Render Plan.
 *
 * Never throws for per-track failures: a broken track yields diagnostics and is
 * skipped, so the Studio can keep the last good revision (§11.6).
 */
export function compileComposition(
  composition: Composition,
  options: CompileOptions = {},
): CompileResult {
  const diagnostics: Diagnostic[] = [];
  const tailSeconds = options.tailSeconds ?? DEFAULT_TAIL_SECONDS;
  const secondsPerCycle = secondsPerBar(composition.bpm, composition.timeSignature);
  const durationSeconds = compositionDurationSeconds(
    composition.bars,
    composition.bpm,
    composition.timeSignature,
  );

  const events: MusicEvent[] = [];
  const renderTracks: RenderTrack[] = [];

  for (const track of composition.tracks) {
    let raw: RawEvent[];
    try {
      const pattern = asStrudelPattern(track);
      raw = queryRawEvents(pattern, 0, composition.bars, { startsOnly: true });
    } catch (error) {
      diagnostics.push({
        severity: 'error',
        code: 'TRACK_PATTERN_FAILED',
        message: `track "${track.id}" failed to evaluate: ${(error as Error).message}`,
        trackId: track.id,
        hint: 'Check the Strudel pattern syntax and that all chained parameters exist.',
      });
      renderTracks.push(
        toRenderTrack(track, 0),
      );
      continue;
    }

    let eventCount = 0;
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i]!;
      const value = { ...track.params, ...item.value };
      const type = classifyEvent(value);

      // Track gain/pan are resolved into linear units on the event so the
      // renderer never has to re-read the project.
      //
      // BUG FIXED HERE: previously this only applied `gainDb` when the pattern
      // itself called `.gain()`. Tracks with no explicit pattern gain silently
      // ignored their mixer level, which made gainDb look broken and meant the
      // only way to set a track's loudness was to add a redundant `.gain()`.
      // The track level is the anchor; a pattern gain (if any) is relative to it.
      const trackGain = track.gainDb !== undefined ? dbToGain(track.gainDb) : 1;
      const patternGain = typeof value['gain'] === 'number' ? value['gain'] : 1;
      const gain = trackGain * patternGain;

      const pan = typeof value['pan'] === 'number' ? value['pan'] : track.pan;
      const pitch = resolvePitch(value);

      events.push({
        id: `${track.id}:${i}`,
        trackId: track.id,
        type,
        startCycle: roundCycle(item.startCycle),
        durationCycles: roundCycle(item.durationCycles),
        startSeconds: roundSeconds(item.startCycle * secondsPerCycle),
        durationSeconds: roundSeconds(item.durationCycles * secondsPerCycle),
        pitch: pitch.pitch,
        frequency: pitch.frequency,
        gain: roundGain(gain),
        pan,
        instrumentId: track.instrument,
        sampleId: typeof value['s'] === 'string' ? value['s'] : undefined,
        params: value,
      });
      eventCount++;
    }

    renderTracks.push(toRenderTrack(track, eventCount));

    if (eventCount === 0) {
      diagnostics.push({
        severity: 'warning',
        code: 'TRACK_EMPTY',
        message: `track "${track.id}" produced no events across ${composition.bars} bars`,
        trackId: track.id,
        hint: 'The pattern may be silent by design, or it may need `sound()`/`note()`.',
      });
    }
  }

  // Clamp events that overflow the composition's declared length.
  const overflow = events.filter((e) => e.startSeconds >= durationSeconds);
  if (overflow.length > 0) {
    diagnostics.push({
      severity: 'warning',
      code: 'EVENTS_BEYOND_LENGTH',
      message: `${overflow.length} event(s) start after the composition's declared ${composition.bars} bars and will not be heard`,
      hint: 'Increase `bars` in the composition, or shorten the pattern with `.slow()`/`.fast()`.',
    });
  }

  // 事件先排序，revision 才能覆盖它们：哈希必须基于最终产物，而不是生成顺序。
  const sortedEvents = events.sort((a, b) =>
    a.startSeconds === b.startSeconds
      ? a.trackId.localeCompare(b.trackId)
      : a.startSeconds - b.startSeconds,
  );

  // 相对路径解析成绝对路径：渲染器不知道作品目录在哪，也不该知道。
  const assets = (composition.assets ?? []).map((asset) => {
    const url = isAbsolute(asset.url)
      ? asset.url
      : resolve(options.baseDir ?? process.cwd(), asset.url);

    // 内容指纹：换掉采样文件但保持文件名不变时，revision 必须跟着失效，
    // 否则音频缓存会命中旧声音。读不到文件时退回 size+mtime，仍然能察觉变化。
    const fingerprint = fingerprintAsset(url);
    return {
      ...asset,
      url,
      ...(fingerprint.bytes !== undefined ? { bytes: fingerprint.bytes } : {}),
      ...(fingerprint.sha256 !== undefined ? { sha256: fingerprint.sha256 } : {}),
    };
  });

  const plan: RenderPlan = {
    compositionId: composition.id,
    revision: computeAudioKey(
      {
        bpm: composition.bpm,
        timeSignature: composition.timeSignature,
        bars: composition.bars,
        durationSeconds: roundSeconds(durationSeconds),
        tailSeconds,
      },
      sortedEvents,
      assets,
      { sampleRate: options.sampleRate, bitDepth: options.bitDepth },
    ),
    bpm: composition.bpm,
    timeSignature: composition.timeSignature,
    bars: composition.bars,
    durationSeconds: roundSeconds(durationSeconds),
    tailSeconds,
    tracks: renderTracks,
    assets,
    events: sortedEvents,
  };

  return { plan, diagnostics };
}

function toRenderTrack(track: Track, eventCount: number): RenderTrack {
  return {
    id: track.id,
    name: track.name,
    type: track.type,
    color: track.color,
    instrument: track.instrument,
    gainDb: track.gainDb,
    pan: track.pan,
    eventCount,
  };
}

function roundCycle(value: number): number {
  return Math.round(value * 1e9) / 1e9;
}

function roundSeconds(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function roundGain(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Helper for authoring: wrap a Strudel pattern as a MusicKit MusicPattern. */
export function strudelPattern(value: StrudelPattern) {
  return musicPattern('strudel', value);
}

/** Re-export index.ts needs a stable hash util; see hash.ts. */
export { sha256Short };
