/**
 * Procedural SFX — 程序化音效示例。
 *
 * 单个作品内包含一组独立的音效单元，每个单元是一种「声音配方」：
 * UI 反馈、技能释放、环境循环、转场。
 *
 * 这类内容和音乐的区别在于：不追求和声进行，而是关注**包络形状**和
 * **噪声/音调的配比**。同一套时间事件系统足够表达。
 */

import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, stack, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'procedural-sfx',
  title: 'Procedural SFX',
  bpm: 120,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 8,
  description: '程序化音效：UI 点击、技能释放、环境循环、转场。',

  sections: [
    defineSection({ id: 'ui', name: 'UI 反馈', startBar: 0, bars: 2, color: '#10B981' }),
    defineSection({ id: 'skill', name: '技能释放', startBar: 2, bars: 2, color: '#DC2626' }),
    defineSection({ id: 'ambient', name: '环境循环', startBar: 4, bars: 2, color: '#2563EB' }),
    defineSection({ id: 'transition', name: '转场', startBar: 6, bars: 2, color: '#7C3AED' }),
  ],

  tracks: [
    // UI 点击：极短的音调脉冲，干净利落。
    defineTrack({
      id: 'ui-click',
      name: 'UI 点击',
      type: 'instrument',
      color: '#10B981',
      gainDb: -20,
      pattern: strudelPattern(
        note('e6').s('sine').attack(0.001).decay(0.04).sustain(0).gain(0.5)
          .mask('<1 1 0 0 0 0 0 0>'),
      ),
    }),

    // 技能释放：低频冲击 + 高频嘶声，起手有爆发感。
    defineTrack({
      id: 'skill',
      name: '技能释放',
      type: 'instrument',
      color: '#DC2626',
      gainDb: -6,
      pattern: strudelPattern(
        stack(
          note('g1').s('sine').attack(0.001).decay(0.5).sustain(0).gain(1),
          s('white').attack(0.001).decay(0.2).sustain(0).gain(0.4),
          note('g4').s('sawtooth').attack(0.001).decay(0.15).sustain(0).gain(0.3).lpf(4000),
        ).mask('<0 0 1 0 0 0 0 0>'),
      ),
    }),

    // 环境循环：粉红噪声 + 缓慢起伏，模拟风/水。
    defineTrack({
      id: 'ambient',
      name: '环境',
      type: 'instrument',
      color: '#2563EB',
      gainDb: -22,
      pattern: strudelPattern(
        stack(
          s('pink').attack(1.5).decay(2).sustain(0.4).release(2).gain(0.5),
          note('a2').s('triangle').attack(1).release(1.5).gain(0.2).slow(2),
        ).mask('<0 0 0 0 1 1 0 0>'),
      ),
    }),

    // 转场：上升噪声 + 音高上扬。
    defineTrack({
      id: 'transition',
      name: '转场',
      type: 'instrument',
      color: '#7C3AED',
      gainDb: -10,
      pattern: strudelPattern(
        stack(
          s('white').attack(1.2).decay(0.3).sustain(0).gain(0.45),
          note('c4 d4 e4 f4 g4 a4 b4 c5').s('sawtooth').lpf(3500).attack(0.05).release(0.1),
        ).mask('<0 0 0 0 0 0 1 1>'),
      ),
    }),

    // 确认音：两个音的短琶音，游戏里常见的「成功」提示。
    defineTrack({
      id: 'confirm',
      name: '确认音',
      type: 'instrument',
      color: '#F59E0B',
      gainDb: -22,
      pattern: strudelPattern(
        note('c6 e6').s('triangle').attack(0.001).decay(0.12).sustain(0).gain(0.4)
          .mask('<0 0 0 0 0 0 0 0>'),
      ),
    }),
  ],
});
