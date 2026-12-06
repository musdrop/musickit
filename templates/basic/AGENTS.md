# AGENTS.md

你在一个 **MusicKit** 音乐项目中工作。音乐是 TypeScript 代码，不是图形界面。
你的任务是读取、编辑、验证代码——和普通代码库一样，只是产物是音频。

## 三条铁律

1. **音乐源码是唯一事实来源。** 绝不编辑 `out/` 或 `.musickit/cache/`，它们是派生产物，会被覆盖。
2. **一个 Strudel cycle = 一个小节。** 代码和 CLI 里小节索引从 **0** 开始；Studio 显示从 **1** 开始。区间是左闭右开 `[from, to)`。
3. **没有验证就不算完成。** 每次改动后必须跑下面的验证流程。

## 验证流程（每次都做）

```bash
npm run check                    # 1. 能解析、能校验吗
npm run inspect                  # 2. 每条轨的事件数对吗
npx musickit events <id> --track <轨道> --from-bar 0 --to-bar 4
npm run render                   # 3. 能出音频吗
npx musickit analyze out/<id>.wav   # 4. 削波了吗 / 是静音吗
```

第 2 步抓住最常见的失败：**某条轨静默了却没有报错**。
第 4 步抓住第二常见的：**和弦轨削波**。

### 排查用的额外命令

```bash
npx musickit instruments         # 有哪些音色可用（改代码前先查，别猜）
npx musickit samples             # 项目里有哪些本地采样（空是正常的）
npx musickit inspect --symbolic  # 哪几小节完全没声音（silentBars）
npm run studio                   # 打开 Web 界面试听和看时间轴
```

## 写作规范

```ts
import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'my-song',                 // 只能是字母数字 . _ -
  title: 'My Song',
  bpm: 96,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 16,                      // 必填，不能开放式时长
  seed: 42,                      // 可选，用于可复现随机
  sections: [defineSection({ id: 'intro', name: '前奏', startBar: 0, bars: 4 })],
  tracks: [
    defineTrack({
      id: 'bass', name: '贝斯', type: 'instrument', gainDb: -6,
      pattern: strudelPattern(note('c2 ~ g2 ~').s('triangle').lpf(600)),
    }),
  ],
});
```

## 混音：改音量前必读

`gainDb` 会和 pattern 里的 `.gain()` **相乘**。而且**三音和弦的峰值比单音高约 9.5 dB**。

不要靠猜。测量：

```bash
npm run render                        # 带分轨
npx musickit analyze out/stems/bass.wav --json
```

每条轨峰值建议落在 −10 到 −20 dBFS，混音留 2–3 dB 余量。
混音削波时，降**最响那条轨**，不要把所有轨一起降。

## 可用音色

合成器：`triangle`、`sine`、`sawtooth`、`square`；噪声：`white`、`pink`、`brown`。
**没有捆绑鼓组采样**，要么用合成器做鼓，要么自己注册采样。不要臆造采样名。

## 已知陷阱

| 现象 | 原因 |
| --- | --- |
| 某轨 0 事件 | pattern 写错；或 `withSeed(42, p)` 传了数字而非函数；或 `arrange` 各段小节数加起来不够 |
| 混音削波 | 和弦轨用了单音轨的 gain，降它的 `gainDb` |
| 尾奏没声音 | `arrange` 各段小节数加起来小于 `bars` |
| 出现 `EVENTS_BEYOND_LENGTH` 警告 | `arrange` 各段加起来超过 `bars` |
| 两次渲染 WAV 哈希不同 | 正常。用了 `.room()`/`.delay()` 时混响是随机生成的，见下 |

**`arrange` 里不能有休止符。** 只要有一段是 `s('~')`，整个 pattern 会返回零事件。
要给某个段落开关音轨，用 `.mask('<0 0 1 1>')`，每个值代表一个小节。

## 修改已有作品

只改需要改的轨道和段落。不要重新生成整首歌。
`id`、`bpm`、`bars` 和无关轨道保持不动，除非用户要求。
改完对比事件数有没有意外变化。

## 约束

- 不要编辑 `out/`、`.musickit/cache/`、`node_modules/`
- 不要新增依赖，除非用户要求
- 作品 `id` 要保持稳定——输出文件名由它决定
- 不要用 WAV 哈希做回归测试（见上表最后一条）
