/**
 * Shared Harmony Demo — 验证 shared/ 的跨作品复用真的可用。
 *
 * 这个作品**故意**使用 `@musickit/shared` 而不是本地写死和弦，用来证明：
 *   1. 作品可以按包名导入共享资源
 *   2. 共享工具返回的仍是普通 Pattern，可以继续链式调用 Strudel 方法
 *   3. 提取到 shared/ 的东西确实能被不在自己目录里的作品使用
 *
 * 和弦进行：Cmaj7 → Am7 → Fmaj7 → G7，四小节循环两次。
 */

import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, stack, strudelPattern } from '@musickit/strudel';
import { chord, ducker, fadeIn, progression } from '@musickit/shared';

export default defineComposition({
  id: 'main',
  title: 'Shared Harmony Demo',
  bpm: 100,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 8,
  seed: 5,
  description: '用 shared/ 的和声与塑形工具搭的四小节循环。',

  sections: [
    defineSection({ id: 'a', name: 'A 段', startBar: 0, bars: 4, color: '#2563EB' }),
    defineSection({ id: 'b', name: 'B 段', startBar: 4, bars: 4, color: '#7C3AED' }),
  ],

  tracks: [
    // 底鼓：四踩，用 shared 的 ducker 做 pumping 感。
    defineTrack({
      id: 'kick',
      name: '底鼓',
      type: 'instrument',
      color: '#DC2626',
      gainDb: -2,
      pattern: strudelPattern(
        ducker(
          note('c2').s('sine').attack(0.001).decay(0.16).sustain(0).gain(0.9).struct('x x x x'),
        ),
      ),
    }),

    // 踩镲：八分音符。
    defineTrack({
      id: 'hats',
      name: '踩镲',
      type: 'instrument',
      color: '#F59E0B',
      gainDb: -20,
      pattern: strudelPattern(
        s('white').attack(0.001).decay(0.035).sustain(0).gain(0.4).struct('x*8'),
      ),
    }),

    // 和弦：直接用 shared/patterns/harmony.ts 的 progression()。
    defineTrack({
      id: 'chords',
      name: '和弦',
      type: 'instrument',
      color: '#2563EB',
      gainDb: -16,
      pattern: strudelPattern(
        fadeIn(
          progression([
            ['c3', 'maj'],
            ['a2', 'min'],
            ['f2', 'maj'],
            ['g2', 'maj'],
            ['c3', 'maj'],
            ['a2', 'min'],
            ['f2', 'maj'],
            ['g2', 'maj'],
          ])
            .s('sawtooth')
            .lpf(1500)
            .release(0.5),
          0.05,
        ),
      ),
    }),

    // 贝斯：根音，跟随同一进行。
    defineTrack({
      id: 'bass',
      name: '贝斯',
      type: 'instrument',
      color: '#0D9488',
      gainDb: -7,
      pattern: strudelPattern(note('c2 a1 f1 g1 c2 a1 f1 g1').s('triangle').lpf(480)),
    }),

    // 旋律：单个和弦音的叠加示例，用 chord() 取三音。
    defineTrack({
      id: 'pad',
      name: '铺底',
      type: 'instrument',
      color: '#7C3AED',
      gainDb: -22,
      pattern: strudelPattern(
        note(`[${chord('c4', 'maj')}] [${chord('a3', 'min')}]`)
          .s('triangle')
          .attack(1.2)
          .release(2)
          .room(0.6)
          .gain(0.35)
          .slow(4),
      ),
    }),
  ],
});
