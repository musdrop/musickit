import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { note } from '@strudel/core';
import { defineComposition } from '@musickit/core';
import { compileComposition, strudelPattern } from '@musickit/strudel';
import { renderPlan, peakOf, isSilent } from '../src/render.ts';

/**
 * 采样必须真的加载并播放。
 *
 * 背景：`assets` 曾经是一个恒为空的字段，编译期写成 `assets: []`，
 * 渲染器也从不注册采样。结果任何用采样的作品都在渲染时抛
 * "sound X not found"，而 `npm run samples` 却能正常列出那些文件——
 * 表现为「文件明明在，就是不出声」。
 *
 * NOTE: superdough 每进程只能绑定一个 AudioContext，因此这个文件里
 * 只做一次渲染。
 */

/** 生成一个单声道正弦波 WAV，返回其路径。 */
function writeSineWav(path: string, frequency = 440, seconds = 0.2): void {
  const sampleRate = 48000;
  const frames = Math.floor(sampleRate * seconds);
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

const workDir = mkdtempSync(join(tmpdir(), 'musickit-samples-'));

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

describe('sample assets (end-to-end)', () => {
  it('loads a declared sample and plays it at the scheduled bars', async () => {
    writeSineWav(join(workDir, 'blip.wav'));

    const composition = defineComposition({
      id: 'sample-render',
      title: 'Sample Render',
      bpm: 120,
      bars: 2,
      // 相对路径：编译期应以作品目录为基准解析
      assets: [{ id: 'blip', kind: 'sample', url: './blip.wav' }],
      tracks: [
        {
          id: 'blip',
          name: 'Blip',
          type: 'sample',
          pattern: strudelPattern(note('c4').s('blip').struct('x ~ ~ ~')),
        },
      ],
    });

    const { plan, diagnostics } = compileComposition(composition, { baseDir: workDir });
    expect(diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);

    // 相对路径必须变成绝对路径，否则渲染器不知道该读哪个文件
    expect(plan!.assets).toHaveLength(1);
    expect(plan!.assets[0]!.url).toBe(join(workDir, 'blip.wav'));

    const rendered = await renderPlan(plan!, { sampleRate: 48000 });

    expect(isSilent(rendered.buffer)).toBe(false);
    expect(peakOf(rendered.buffer)).toBeGreaterThan(0.01);
  }, 60_000);
});
