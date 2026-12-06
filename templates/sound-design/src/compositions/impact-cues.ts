/**
 * Impact Cues — 声音设计模板。
 *
 * 这不是一首歌，而是一组**程序化音效**，演示规格 §16 的能力：
 * 用同一套时间事件系统做游戏音效 / 转场音 / UI 反馈音。
 *
 * 关键技术点：
 *   - 低频冲击：极短 decay 的正弦 + 噪声层
 *   - 噪声扫频：白噪声 + 长 release
 *   - 金属感：高频方波 + 短包络
 *   - 全部用包络塑形，不依赖采样
 *
 * 想加真实采样时，把 wav 放进 public/samples/ 再注册。
 */

import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, stack, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'impact-cues',
  title: 'Impact Cues',
  bpm: 90,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 8,
  description: '程序化音效组：冲击、扫频、金属、上升音。',

  sections: [
    defineSection({ id: 'impacts', name: '冲击', startBar: 0, bars: 2, color: '#DC2626' }),
    defineSection({ id: 'sweeps', name: '扫频', startBar: 2, bars: 2, color: '#2563EB' }),
    defineSection({ id: 'metallic', name: '金属', startBar: 4, bars: 2, color: '#F59E0B' }),
    defineSection({ id: 'risers', name: '上升', startBar: 6, bars: 2, color: '#7C3AED' }),
  ],

  tracks: [
    // 低频冲击：低频正弦 + 噪声瞬态，游戏里常用的 "boom"。
    defineTrack({
      id: 'impact',
      name: '低频冲击',
      type: 'instrument',
      color: '#DC2626',
      gainDb: -4,
      pattern: strudelPattern(
        stack(
          // 极低音，快速衰减出「砰」
          note('c1').s('sine').attack(0.001).decay(0.35).sustain(0).gain(1).slow(4),
          // 噪声瞬态，给冲击加「脆」的边缘
          s('brown').attack(0.001).decay(0.08).sustain(0).gain(0.5).slow(4),
        ),
      ),
    }),

    // 噪声扫频：长 decay 制造「呼」的空气感。
    defineTrack({
      id: 'sweep',
      name: '噪声扫频',
      type: 'instrument',
      color: '#2563EB',
      gainDb: -12,
      pattern: strudelPattern(
        s('white').attack(0.4).decay(1.2).sustain(0).gain(0.6).slow(8),
      ),
    }),

    // 金属感：高频方波 + 极短包络，像金属撞击。
    defineTrack({
      id: 'metallic',
      name: '金属',
      type: 'instrument',
      color: '#F59E0B',
      gainDb: -18,
      pattern: strudelPattern(
        stack(
          note('a5').s('square').attack(0.001).decay(0.12).sustain(0).gain(0.4),
          note('e6').s('square').attack(0.001).decay(0.08).sustain(0).gain(0.25),
        ).struct('~ ~ x ~'),
      ),
    }),

    // 上升音：频率逐拍升高，制造张力。
    defineTrack({
      id: 'riser',
      name: '上升音',
      type: 'instrument',
      color: '#7C3AED',
      gainDb: -16,
      pattern: strudelPattern(
        note('c3 d3 e3 f3 g3 a3 b3 c4')
          .s('sawtooth')
          .lpf(3000)
          .attack(0.02)
          .release(0.15)
          .room(0.4)
          .mask('<0 0 0 0 0 0 1 1>'),
      ),
    }),

    // 反向感：短促高频点缀，模拟「预告」。
    defineTrack({
      id: 'blip',
      name: '点缀',
      type: 'instrument',
      color: '#10B981',
      gainDb: -24,
      pattern: strudelPattern(
        note('c7').s('sine').attack(0.001).decay(0.03).sustain(0).gain(0.3).struct('x ~ ~ ~').fast(2),
      ),
    }),
  ],
});
