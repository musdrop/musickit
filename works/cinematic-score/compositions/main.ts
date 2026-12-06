/**
 * Cinematic Score — 影视配乐风格。
 *
 * 慢速、长音、段落对比强烈，32 小节用来检验时间轴在长作品上的表现。
 *
 * 段落之间用 `.mask()` 控制进入，不用 `arrange` 的休止符
 * （那会让整个 pattern 静音）。
 */

import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, stack, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'main',
  title: 'Cinematic Score',
  bpm: 68,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 32,
  seed: 11,
  description: '影视配乐：低沉铺底、缓慢推进、大片留白。',

  sections: [
    defineSection({ id: 'opening', name: '开场', startBar: 0, bars: 8, color: '#1E40AF' }),
    defineSection({ id: 'build', name: '推进', startBar: 8, bars: 8, color: '#7C3AED' }),
    defineSection({ id: 'climax', name: '高潮', startBar: 16, bars: 8, color: '#DC2626' }),
    defineSection({ id: 'resolve', name: '收束', startBar: 24, bars: 8, color: '#0D9488' }),
  ],

  tracks: [
    // 低频铺底：整曲贯穿，极长的 attack/release。
    defineTrack({
      id: 'drone',
      name: '低频铺底',
      type: 'instrument',
      color: '#1E40AF',
      gainDb: -14,
      pattern: strudelPattern(
        stack(
          note('d2').s('triangle').attack(2).release(3).gain(0.6).slow(8),
          note('a2').s('triangle').attack(2.5).release(3.5).gain(0.4).slow(8),
        ),
      ),
    }),

    // 弦乐感和弦：开场没有，推进段进入。
    defineTrack({
      id: 'strings',
      name: '弦乐',
      type: 'instrument',
      color: '#7C3AED',
      gainDb: -18,
      pattern: strudelPattern(
        note('[d3,f3,a3] [bb2,d3,f3] [g2,bb2,d3] [a2,c3,e3]')
          .s('sawtooth')
          .lpf(1200)
          .attack(0.8)
          .release(1.5)
          .room(0.6)
          .mask('<0 0 0 0 0 0 0 0 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1>'),
      ),
    }),

    // 定音鼓：高潮段每两小节一下。
    defineTrack({
      id: 'timpani',
      name: '定音鼓',
      type: 'instrument',
      color: '#DC2626',
      gainDb: -8,
      pattern: strudelPattern(
        note('d1')
          .s('sine')
          .attack(0.002)
          .decay(0.6)
          .sustain(0)
          .gain(0.9)
          .struct('x ~ ~ ~ ~ ~ ~ ~')
          .mask('<0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 1 1 1 1 1 1 1 0 0 0 0 0 0 0 0>'),
      ),
    }),

    // 镲片：高潮起点。
    defineTrack({
      id: 'cymbal',
      name: '镲片',
      type: 'instrument',
      color: '#F59E0B',
      gainDb: -16,
      pattern: strudelPattern(
        s('white')
          .attack(0.001)
          .decay(2.5)
          .sustain(0)
          .gain(0.5)
          .room(0.7)
          .mask('<0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0>'),
      ),
    }),

    // 高音旋律：收束段的一小段独奏。
    defineTrack({
      id: 'melody',
      name: '旋律',
      type: 'instrument',
      color: '#0D9488',
      gainDb: -20,
      pattern: strudelPattern(
        note('d5 ~ c5 ~ bb4 ~ a4 ~')
          .s('triangle')
          .attack(0.05)
          .release(0.8)
          .room(0.5)
          .mask('<0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 1 1 1 1 1 1 1>'),
      ),
    }),
  ],
});
