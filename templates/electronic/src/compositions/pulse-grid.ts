/**
 * Pulse Grid — 电子音乐模板。
 *
 * 特点：
 *   - 128 BPM，稳定的四踩底鼓
 *   - 16 分音符的踩镲与琶音
 *   - Euclid 节奏做交叉节奏层
 *   - 段落通过 `.mask()` 开关，避免 `arrange` 里放休止符（会静音整个 pattern）
 */

import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, stack, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'pulse-grid',
  title: 'Pulse Grid',
  bpm: 128,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 16,
  description: '电子循环：四踩底鼓、16 分琶音、Euclid 打击层。',

  sections: [
    defineSection({ id: 'intro', name: '前奏', startBar: 0, bars: 4, color: '#2563EB' }),
    defineSection({ id: 'drop', name: '主段', startBar: 4, bars: 8, color: '#059669' }),
    defineSection({ id: 'outro', name: '尾奏', startBar: 12, bars: 4, color: '#B45309' }),
  ],

  tracks: [
    // 四踩底鼓：每拍一下，全程稳定。
    defineTrack({
      id: 'kick',
      name: '底鼓',
      type: 'instrument',
      color: '#DC2626',
      gainDb: -2,
      pattern: strudelPattern(
        note('c1').s('sine').attack(0.001).decay(0.12).sustain(0).gain(1).struct('x x x x'),
      ),
    }),

    // 拍手：2、4 拍。
    defineTrack({
      id: 'clap',
      name: '拍手',
      type: 'instrument',
      color: '#EA580C',
      gainDb: -14,
      pattern: strudelPattern(
        s('white').attack(0.001).decay(0.08).sustain(0).gain(0.55).struct('~ x ~ x'),
      ),
    }),

    // 踩镲：16 分音符，主段才进。
    defineTrack({
      id: 'hats',
      name: '踩镲',
      type: 'instrument',
      color: '#F59E0B',
      gainDb: -20,
      pattern: strudelPattern(
        s('white')
          .attack(0.001)
          .decay(0.02)
          .sustain(0)
          .gain(0.35)
          .struct('x*16')
          .mask('<0 0 0 0 1 1 1 1 1 1 1 1 1 1 1 1>'),
      ),
    }),

    // 贝斯：16 分推进感。
    defineTrack({
      id: 'bass',
      name: '贝斯',
      type: 'instrument',
      color: '#0D9488',
      gainDb: -6,
      pattern: strudelPattern(
        note('a1 a1 a1 g1 a1 a1 c2 a1').s('sawtooth').lpf(700).decay(0.12).sustain(0.3),
      ),
    }),

    // 琶音：八分音符上行。
    defineTrack({
      id: 'arp',
      name: '琶音',
      type: 'instrument',
      color: '#2563EB',
      gainDb: -18,
      pattern: strudelPattern(
        note('a3 c4 e4 a4 e4 c4 a3 e3')
          .s('square')
          .lpf(2200)
          .delay(0.28)
          .delaytime(0.1875)
          .mask('<0 0 0 0 1 1 1 1 1 1 1 1 0 0 0 0>'),
      ),
    }),

    // Euclid 节奏：3/8 的交叉节奏，制造错位感。
    defineTrack({
      id: 'perc',
      name: '打击',
      type: 'instrument',
      color: '#4B5563',
      gainDb: -16,
      pattern: strudelPattern(
        stack(
          note('e2').s('sine').decay(0.06).sustain(0).gain(0.5).struct('x(3,8)'),
          note('b2').s('sine').decay(0.04).sustain(0).gain(0.35).slow(2).struct('x(5,16)'),
        ),
      ),
    }),
  ],
});
