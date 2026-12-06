/**
 * First Light — MusicKit 起点作品。
 *
 * 这是一份可以直接改的作品。建议按这个顺序试：
 *   1. 改 `bpm` 和 `bars`，看时长如何变化
 *   2. 改 `bass` 轨的音符
 *   3. 改 `piano` 轨的和弦
 *   4. 加一条新轨道
 *
 * 每次改完运行：npm run verify
 *
 * 重要约定：一个 Strudel cycle = 一个小节。小节索引从 0 开始。
 */

import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'first-light',
  title: 'First Light',
  bpm: 84,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 8,
  seed: 42,
  description: '简单的 8 小节循环：鼓、贝斯、电钢琴。',

  sections: [
    defineSection({ id: 'a', name: 'A 段', startBar: 0, bars: 4, color: '#2563EB' }),
    defineSection({ id: 'b', name: 'B 段', startBar: 4, bars: 4, color: '#059669' }),
  ],

  tracks: [
    // 底鼓：每拍一下。
    defineTrack({
      id: 'kick',
      name: '底鼓',
      type: 'instrument',
      color: '#DC2626',
      gainDb: -1,
      pattern: strudelPattern(
        note('c2').s('sine').attack(0.001).decay(0.16).sustain(0).gain(0.9).struct('x x x x'),
      ),
    }),

    // 军鼓：二、四拍。
    defineTrack({
      id: 'snare',
      name: '军鼓',
      type: 'instrument',
      color: '#EA580C',
      gainDb: -13,
      pattern: strudelPattern(
        s('white').attack(0.001).decay(0.09).sustain(0).gain(0.5).struct('~ x ~ x'),
      ),
    }),

    // 踩镲：八分音符。
    defineTrack({
      id: 'hats',
      name: '踩镲',
      type: 'instrument',
      color: '#F59E0B',
      gainDb: -21,
      pattern: strudelPattern(
        s('white').attack(0.001).decay(0.03).sustain(0).gain(0.4).struct('x*8'),
      ),
    }),

    // 贝斯：根音与五度。
    defineTrack({
      id: 'bass',
      name: '贝斯',
      type: 'instrument',
      color: '#0D9488',
      gainDb: -5,
      pattern: strudelPattern(note('c2 ~ g2 ~ c2 ~ bb1 ~').s('triangle').lpf(500)),
    }),

    // 电钢琴：三音和弦。
    // 注意：三音和弦的峰值比单音高约 9.5 dB，所以 gainDb 要比单音轨低得多。
    defineTrack({
      id: 'piano',
      name: '电钢琴',
      type: 'instrument',
      color: '#2563EB',
      gainDb: -23,
      pattern: strudelPattern(
        note('[c4,eb4,g4] ~ [bb3,d4,f4] ~')
          .s('sawtooth')
          .lpf(1600)
          .room(0.35)
          .attack(0.01)
          .release(0.4),
      ),
    }),
  ],
});
