/**
 * Rainy Window — Lo-fi 风格。
 *
 * 特点：
 *   - 72 BPM，留出空间感
 *   - 大量 room 混响营造房间感
 *   - 种子化随机掉拍，让节奏不机械
 *   - 七和弦，柔和不刺耳
 *
 * 注意：`.room()` 让 WAV 渲染无法逐字节复现（混响脉冲响应由 `Math.random()`
 * 生成）。参见 docs/music/reproducibility.md。
 */

import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, strudelPattern, withSeed } from '@musickit/strudel';

const SEED = 7;

export default defineComposition({
  id: 'main',
  title: 'Rainy Window',
  bpm: 72,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 12,
  seed: SEED,
  description: 'Lo-fi 循环：慵懒的鼓、温暖的七和弦、低频贝斯。',

  sections: [
    defineSection({ id: 'a', name: 'A 段', startBar: 0, bars: 6, color: '#7C3AED' }),
    defineSection({ id: 'b', name: 'B 段', startBar: 6, bars: 6, color: '#0D9488' }),
  ],

  tracks: [
    // 底鼓：只在 1、3 拍，留白。
    defineTrack({
      id: 'kick',
      name: '底鼓',
      type: 'instrument',
      color: '#DC2626',
      gainDb: -4,
      pattern: strudelPattern(
        note('c2').s('sine').attack(0.001).decay(0.22).sustain(0).gain(0.85).struct('x ~ x ~'),
      ),
    }),

    // 军鼓：2、4 拍。
    defineTrack({
      id: 'snare',
      name: '军鼓',
      type: 'instrument',
      color: '#EA580C',
      gainDb: -15,
      pattern: strudelPattern(
        s('white').attack(0.002).decay(0.11).sustain(0).gain(0.5).room(0.3).struct('~ x ~ x'),
      ),
    }),

    // 踩镲：八分音符，随机掉 30%，这是 Lo-fi 的关键手感。
    defineTrack({
      id: 'hats',
      name: '踩镲',
      type: 'instrument',
      color: '#F59E0B',
      gainDb: -22,
      pattern: strudelPattern(
        withSeed(
          SEED,
          s('white').attack(0.001).decay(0.035).sustain(0).gain(0.4).struct('x*8').degradeBy(0.3),
        ),
      ),
    }),

    // 贝斯：根音为主，长音。
    defineTrack({
      id: 'bass',
      name: '贝斯',
      type: 'instrument',
      color: '#0D9488',
      gainDb: -7,
      pattern: strudelPattern(
        note('f1 ~ ~ ~ a1 ~ ~ ~').s('triangle').lpf(420).attack(0.01).release(0.4),
      ),
    }),

    // 电钢琴：Fmaj7 → Dm7，Lo-fi 常用进行。
    defineTrack({
      id: 'keys',
      name: '电钢琴',
      type: 'instrument',
      color: '#2563EB',
      gainDb: -24,
      pattern: strudelPattern(
        note('[f3,a3,c4,e4] ~ [d3,f3,a3,c4] ~')
          .s('sawtooth')
          .lpf(1400)
          .room(0.5)
          .attack(0.02)
          .release(0.6),
      ),
    }),

    // 环境铺底：非常轻，长包络。
    defineTrack({
      id: 'pad',
      name: '铺底',
      type: 'instrument',
      color: '#7C3AED',
      gainDb: -20,
      pattern: strudelPattern(
        note('[f2,c3,a3] [d2,a2,f3]')
          .s('triangle')
          .attack(1.2)
          .release(2)
          .room(0.7)
          .gain(0.3)
          .slow(2),
      ),
    }),
  ],
});
