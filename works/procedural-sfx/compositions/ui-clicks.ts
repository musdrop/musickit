/**
 * UI Clicks — 同一作品目录下的变体版本。
 *
 * 只有 UI 反馈音，去掉环境与转场，方便单独试听这一组。
 *
 * 展示的约定：一个作品目录可以注册多个 Composition，它们的完整标识是
 * `procedural-sfx/main` 与 `procedural-sfx/ui-clicks`。
 */

import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, stack, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'ui-clicks',
  title: 'UI Clicks',
  bpm: 120,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 4,
  description: 'UI 反馈音：点击、确认、悬停、错误。',

  sections: [
    defineSection({ id: 'basic', name: '基础', startBar: 0, bars: 2, color: '#10B981' }),
    defineSection({ id: 'state', name: '状态', startBar: 2, bars: 2, color: '#F59E0B' }),
  ],

  tracks: [
    // 悬停：极轻的高频短音。
    defineTrack({
      id: 'hover',
      name: '悬停',
      type: 'instrument',
      color: '#38BDF8',
      gainDb: -18,
      pattern: strudelPattern(
        note('b6').s('sine').attack(0.001).decay(0.02).sustain(0).gain(0.3).struct('x ~ x ~'),
      ),
    }),

    // 点击：干净的正弦脉冲。
    defineTrack({
      id: 'click',
      name: '点击',
      type: 'instrument',
      color: '#10B981',
      gainDb: -12,
      pattern: strudelPattern(
        note('e6').s('sine').attack(0.001).decay(0.04).sustain(0).gain(0.5).struct('~ x ~ x'),
      ),
    }),

    // 确认：上行两音，正向反馈。
    defineTrack({
      id: 'confirm',
      name: '确认',
      type: 'instrument',
      color: '#F59E0B',
      gainDb: -14,
      pattern: strudelPattern(
        note('c6 e6').s('triangle').attack(0.001).decay(0.12).sustain(0).gain(0.4),
      ),
    }),

    // 错误：低频方波加噪声，明确但不过分刺耳。
    defineTrack({
      id: 'error',
      name: '错误',
      type: 'instrument',
      color: '#DC2626',
      gainDb: -8,
      pattern: strudelPattern(
        stack(
          note('bb2').s('square').attack(0.001).decay(0.18).sustain(0).gain(0.45).lpf(900),
          s('white').attack(0.001).decay(0.06).sustain(0).gain(0.18),
        ).mask('<0 0 1 0>'),
      ),
    }),
  ],
});
