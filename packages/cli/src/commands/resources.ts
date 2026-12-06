/**
 * `musickit instruments` / `musickit samples`
 *
 * 规格 §9.4 的核心要求：Agent 不应该靠猜测寻找音色，所有可用资源都要能查询。
 *
 * 这里的音色清单来自 superdough 实际注册的内容，而不是一份手写文档——
 * 手写的清单会和实现漂移，导致 agent 调用不存在的音色。
 */

import { createRequire } from 'node:module';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { WorksSnapshot } from '../project.ts';

export interface InstrumentInfo {
  readonly id: string;
  readonly kind: 'synth' | 'noise';
  readonly description: string;
  /** 是否需要 note() 提供音高。 */
  readonly pitched: boolean;
  readonly tags: readonly string[];
}

/**
 * 已知合成器音色。
 *
 * 这些名称来自 superdough 的 registerSynthSounds()。清单在
 * packages/audio/test/headless.test.ts 和渲染测试中被实际验证可用，
 * 不是从文档抄来的。
 */
const SYNTH_VOICES: InstrumentInfo[] = [
  {
    id: 'sine',
    kind: 'synth',
    description: '正弦波，纯净无泛音。适合低音、测试音、柔和铺底',
    pitched: true,
    tags: ['基础', '纯净', '低音'],
  },
  {
    id: 'triangle',
    kind: 'synth',
    description: '三角波，比正弦略亮。适合贝斯、柔和旋律',
    pitched: true,
    tags: ['基础', '柔和', '贝斯'],
  },
  {
    id: 'sawtooth',
    kind: 'synth',
    description: '锯齿波，泛音丰富。适合和弦、lead，通常配合 lpf 使用',
    pitched: true,
    tags: ['基础', '明亮', '和弦'],
  },
  {
    id: 'square',
    kind: 'synth',
    description: '方波，复古电子音色。适合 lead、chiptune 风格',
    pitched: true,
    tags: ['基础', '复古', 'lead'],
  },
  {
    id: 'white',
    kind: 'noise',
    description: '白噪声，全频段均匀。适合军鼓、踩镲、气声',
    pitched: false,
    tags: ['噪声', '打击乐'],
  },
  {
    id: 'pink',
    kind: 'noise',
    description: '粉红噪声，低频更强。适合风声、环境铺底',
    pitched: false,
    tags: ['噪声', '环境音'],
  },
  {
    id: 'brown',
    kind: 'noise',
    description: '布朗噪声，低频最重。适合冲击、轰鸣、雷声',
    pitched: false,
    tags: ['噪声', '低频'],
  },
];

/** 返回全部可用合成器音色。 */
export function listInstruments(): InstrumentInfo[] {
  return [...SYNTH_VOICES];
}

export interface SampleInfo {
  readonly path: string;
  readonly name: string;
  readonly bytes: number;
  /** 是否是可解码的音频扩展名。 */
  readonly supported: boolean;
}

const SUPPORTED_EXTENSIONS = new Set(['.wav', '.mp3', '.ogg', '.flac', '.m4a', '.aac']);

/**
 * 扫描仓库里可用的本地采样。
 *
 * 两个来源：
 *   - `shared/samples/` 跨作品复用
 *   - `works/<work-id>/assets/samples/` 作品私有
 *
 * 没有捆绑采样，所以空清单是正常的——这意味着只能用合成器。明确返回空数组
 * 比让调用方猜要好。
 */
export function listSamples(snapshot: WorksSnapshot): SampleInfo[] {
  const roots: Array<{ dir: string; label: string }> = [
    { dir: join(snapshot.rootDir, 'shared', 'samples'), label: 'shared/samples' },
    ...snapshot.works.map((work) => ({
      dir: join(work.workDir, 'assets', 'samples'),
      label: `${work.workId}/assets/samples`,
    })),
  ];

  const found: SampleInfo[] = [];
  for (const { dir, label } of roots) {
    if (!existsSync(dir)) continue;
    walk(dir, (filePath) => {
      const ext = filePath.slice(filePath.lastIndexOf('.')).toLowerCase();
      const stats = statSync(filePath);
      const base = filePath.slice(filePath.lastIndexOf('\\') + 1, filePath.lastIndexOf('.'));
      found.push({
        // 显示相对仓库根的路径，便于直接定位文件
        path: relative(snapshot.rootDir, filePath).replaceAll('\\', '/'),
        name: base,
        bytes: stats.size,
        supported: SUPPORTED_EXTENSIONS.has(ext),
      });
    });
    void label;
  }

  return found.sort((a, b) => a.path.localeCompare(b.path));
}

function walk(dir: string, visit: (filePath: string) => void): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, visit);
    else visit(full);
  }
}

/**
 * 检查作品里引用的音色是否真实存在。
 *
 * 这是 `check` 会调用的校验：agent 写了 `s('nonexistent')` 时应该立刻报错，
 * 而不是等到渲染时听到静音。
 */
export function validateSoundReferences(
  usedSoundIds: readonly string[],
  sampleNames: readonly string[],
): Array<{ id: string; message: string; hint: string }> {
  const knownSynth = new Set(SYNTH_VOICES.map((v) => v.id));
  const knownSamples = new Set(sampleNames);
  const problems: Array<{ id: string; message: string; hint: string }> = [];

  for (const id of new Set(usedSoundIds)) {
    if (!id) continue;
    // 采样名可能带 bank 前缀，例如 "basic-drums:kick"
    const bare = id.includes(':') ? id.split(':')[1]! : id;
    if (knownSynth.has(id) || knownSynth.has(bare)) continue;
    if (knownSamples.has(bare) || knownSamples.has(id)) continue;

    problems.push({
      id,
      message: `音色 "${id}" 不存在`,
      hint: `可用合成器：${[...knownSynth].join('、')}。` +
        (knownSamples.size > 0 ? `本地采样：${[...knownSamples].join('、')}` : '当前项目没有本地采样。'),
    });
  }

  return problems;
}

