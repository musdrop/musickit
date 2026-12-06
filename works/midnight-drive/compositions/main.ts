/**
 * Midnight Drive — 8 轨多段落曲，覆盖框架的主要能力。
 *
 * 演示：显式段落（intro / verse / chorus / outro）、用合成器做鼓组（不依赖
 * 采样）、固定种子下的可复现随机、以及 `mask` 控制段落进出。
 *
 * 一个 Strudel cycle = 一个小节。小节索引从 0 开始。
 *
 * 混音说明（实测所得，见 docs/music/mixing.md）：
 * `gainDb` 是叠加在 pattern 自带 `gain()` 之上的乘数，且三音和弦在同等增益下
 * 比单音高约 9.5 dB。下面的数值是对每条分轨渲染后测峰值定出来的，
 * 不要凭听感在代码里调。
 */

import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { arrange, note, s, stack, strudelPattern, withSeed } from '@musickit/strudel';

const SEED = 42;

export default defineComposition({
  id: 'main',
  title: 'Midnight Drive',
  bpm: 96,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 16,
  seed: SEED,
  description: 'Lo-fi 律动：底鼓、军鼓、踩镲、贝斯、电钢琴、铺底与点缀旋律。',

  sections: [
    defineSection({ id: 'intro', name: '前奏', startBar: 0, bars: 4, color: '#7C3AED' }),
    defineSection({ id: 'verse', name: '主歌', startBar: 4, bars: 4, color: '#2563EB' }),
    defineSection({ id: 'chorus', name: '副歌', startBar: 8, bars: 4, color: '#059669' }),
    defineSection({ id: 'outro', name: '尾奏', startBar: 12, bars: 4, color: '#B45309' }),
  ],

  tracks: [
    // 1. 底鼓：四踩。目标峰值 -12 dBFS。
    defineTrack({
      id: 'kick',
      name: '底鼓',
      type: 'instrument',
      color: '#DC2626',
      gainDb: -4.5,
      pattern: strudelPattern(
        arrange([
          4,
          note('c2').s('sine').attack(0.001).decay(0.18).sustain(0).gain(0.9).struct('x x x x'),
          12,
          note('c2').s('sine').attack(0.001).decay(0.14).sustain(0).gain(1).struct('x x x x'),
        ]),
      ),
    }),

    // 2. 军鼓：二、四拍的噪声瞬态。目标峰值 -18 dBFS。
    defineTrack({
      id: 'snare',
      name: '军鼓',
      type: 'instrument',
      color: '#EA580C',
      gainDb: -3,
      pattern: strudelPattern(
        s('white').attack(0.001).decay(0.09).sustain(0).gain(0.5).struct('~ x ~ x'),
      ),
    }),

    // 3. 踩镲：十六分音符 + 种子化随机掉拍。目标峰值 -26 dBFS。
    defineTrack({
      id: 'hats',
      name: '踩镲',
      type: 'instrument',
      color: '#F59E0B',
      gainDb: -7,
      pattern: strudelPattern(
        withSeed(
          SEED,
          s('white').attack(0.001).decay(0.03).sustain(0).gain(0.35).struct('x*4').degradeBy(0.25),
        ),
      ),
    }),

    // 4. 贝斯：根音与五度。目标峰值 -14 dBFS。
    defineTrack({
      id: 'bass',
      name: '贝斯',
      type: 'instrument',
      color: '#0D9488',
      gainDb: -4.7,
      pattern: strudelPattern(note('c2 ~ g2 ~ c2 ~ eb2 ~').s('triangle').lpf(520)),
    }),

    // 5. 电钢琴：三音和弦。目标峰值 -16 dBFS。
    // 三音和弦比单音热约 9.5 dB，所以这里的增益明显更低。
    defineTrack({
      id: 'piano',
      name: '电钢琴',
      type: 'instrument',
      color: '#2563EB',
      gainDb: -10,
      pattern: strudelPattern(
        note('[c4,eb4,g4] ~ [bb3,d4,f4] ~')
          .s('sawtooth')
          .lpf(1800)
          .room(0.35)
          .attack(0.01)
          .release(0.4),
      ),
    }),

    // 6. 铺底：跨两小节的长音三和弦。目标峰值 -24 dBFS。
    defineTrack({
      id: 'pad',
      name: '铺底',
      type: 'instrument',
      color: '#7C3AED',
      gainDb: -8.3,
      pattern: strudelPattern(
        note('[c3,g3,eb4] [bb2,f3,d4]')
          .s('triangle')
          .attack(0.6)
          .release(1.2)
          .room(0.6)
          .gain(0.4)
          .slow(2),
      ),
    }),

    // 7. 点缀旋律：只在副歌（第 8-12 小节）出声。
    //
    // 用 `.mask()` 而不是 `arrange([8, s('~'), 4, lead, 4, s('~')])`：
    // `arrange` 只要有一段是 `s('~')`，整个 pattern 会静默返回零事件
    // （Strudel 1.3.0 实测）。`.mask()` 按小节开关是可靠的。
    defineTrack({
      id: 'lead',
      name: '旋律',
      type: 'instrument',
      color: '#DB2777',
      gainDb: -12.6,
      pattern: strudelPattern(
        note('g4 e4 c5 ~')
          .s('triangle')
          .delay(0.3)
          .delaytime(0.25)
          .mask('<0 0 0 0 0 0 0 0 1 1 1 1 0 0 0 0>'),
      ),
    }),

    // 8. 打击点缀：段落边界上的低音鼓。目标峰值 -22 dBFS。
    defineTrack({
      id: 'perc',
      name: '打击',
      type: 'instrument',
      color: '#4B5563',
      gainDb: -6.8,
      pattern: strudelPattern(
        stack(
          note('c2').s('sine').decay(0.3).sustain(0).gain(0.4).struct('x ~ ~ ~'),
          note('g1').s('sine').decay(0.4).sustain(0).gain(0.35).slow(4),
        ),
      ),
    }),
  ],
});
