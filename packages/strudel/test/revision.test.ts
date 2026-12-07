/**
 * revision = 音频缓存键。
 *
 * 这一组测试锁住一个已经发生过的事故：revision 只对元数据取哈希，
 * 把 `c4` 改成 `g4` 之后 revision 不变，Studio 判定「没变」而继续播放旧 WAV。
 * 结果是屏幕上显示新事件、耳朵听到旧音频——看到的和听到的不是同一版。
 *
 * 因此 revision 必须覆盖：编译后的事件、素材内容、渲染设置。
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { defineComposition } from '@musickit/core';
import { note, s } from '@strudel/core';
import { compileComposition, strudelPattern } from '../src/compile.ts';

const workDir = mkdtempSync(join(tmpdir(), 'musickit-revision-'));

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

function compositionWith(noteName: 'c4' | 'g4') {
  return defineComposition({
    id: 'rev-test',
    title: 'Rev Test',
    bpm: 120,
    bars: 2,
    tracks: [
      {
        id: 'lead',
        name: 'Lead',
        type: 'instrument',
        pattern: strudelPattern(note(noteName).s('sine')),
      },
    ],
  });
}

describe('revision covers compiled events', () => {
  it('changes when only a note changes', () => {
    const a = compileComposition(compositionWith('c4')).plan!.revision;
    const b = compileComposition(compositionWith('g4')).plan!.revision;

    // 事故现场：这两个值曾经完全相同
    expect(a).not.toBe(b);
  });

  it('is stable for the same composition', () => {
    // 同一个定义编译两次必须同值，否则每次热更新都会重新渲染
    const a = compileComposition(compositionWith('c4')).plan!.revision;
    const b = compileComposition(compositionWith('c4')).plan!.revision;
    expect(a).toBe(b);
  });

  it('changes when only a track gain changes', () => {
    const withGain = (gainDb: number) =>
      compileComposition({
        ...compositionWith('c4'),
        tracks: [
          {
            id: 'lead',
            name: 'Lead',
            type: 'instrument' as const,
            gainDb,
            pattern: strudelPattern(note('c4').s('sine')),
          },
        ],
      }).plan!.revision;

    expect(withGain(-3)).not.toBe(withGain(-6));
  });
});

describe('revision covers render settings', () => {
  it('changes with sample rate', () => {
    const a = compileComposition(compositionWith('c4'), { sampleRate: 48000 }).plan!.revision;
    const b = compileComposition(compositionWith('c4'), { sampleRate: 44100 }).plan!.revision;
    expect(a).not.toBe(b);
  });

  it('changes with bit depth', () => {
    const a = compileComposition(compositionWith('c4'), { bitDepth: 16 }).plan!.revision;
    const b = compileComposition(compositionWith('c4'), { bitDepth: 24 }).plan!.revision;
    expect(a).not.toBe(b);
  });
});

describe('revision covers asset content', () => {
  /** 写一个只有频率不同的最小 WAV；文件大小与时长保持一致。 */
  function writeSine(path: string, frequency: number): void {
    const sampleRate = 48000;
    const frames = Math.floor(sampleRate * 0.2);
    const data = Buffer.alloc(frames * 2);
    for (let i = 0; i < frames; i++) {
      const v = Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 0.5;
      data.writeInt16LE(Math.round(v * 32767), i * 2);
    }
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + data.length, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(data.length, 40);
    writeFileSync(path, Buffer.concat([header, data]));
  }

  function sampleComposition() {
    return defineComposition({
      id: 'sample-rev',
      title: 'Sample Rev',
      bpm: 120,
      bars: 2,
      assets: [{ id: 'blip', kind: 'sample', url: './blip.wav' }],
      tracks: [
        {
          id: 'blip',
          name: 'Blip',
          type: 'sample',
          pattern: strudelPattern(s('blip').struct('x ~ ~ ~')),
        },
      ],
    });
  }

  it('changes when the sample file content changes but its name does not', () => {
    const dir = join(workDir, 'assets');
    mkdirSync(dir, { recursive: true });
    const sample = join(dir, 'blip.wav');

    writeSine(sample, 440);
    const before = compileComposition(sampleComposition(), { baseDir: dir }).plan!.revision;

    // 时长、字节数都不变，只有内容变了——这正是不做内容指纹时会漏掉的情况
    writeSine(sample, 880);
    const after = compileComposition(sampleComposition(), { baseDir: dir }).plan!.revision;

    expect(before).not.toBe(after);
  });

  it('records the asset fingerprint on the plan', () => {
    const dir = join(workDir, 'assets2');
    mkdirSync(dir, { recursive: true });
    const sample = join(dir, 'blip.wav');
    writeSine(sample, 440);

    const plan = compileComposition(sampleComposition(), { baseDir: dir }).plan!;

    expect(plan.assets).toHaveLength(1);
    // 绝对路径 + 内容指纹，渲染器据此加载并在缓存键里区分版本
    expect(plan.assets[0]!.url).toBe(join(dir, 'blip.wav'));
    expect(plan.assets[0]!.sha256).toBeTruthy();
    expect(plan.assets[0]!.bytes).toBeGreaterThan(0);
  });
});
