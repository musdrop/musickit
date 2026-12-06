---
name: musickit
description: 在 MusicKit 项目里创作、修改、验证并渲染音乐（TypeScript + Strudel）。当用户要求写歌、做循环、配乐、做音效，或在包含 music.config.ts 的项目里做任何音乐改动时使用；也适用于提到 MusicKit、Strudel 模式、或从代码渲染 WAV/MIDI 的场合。
---

# MusicKit

这个项目里的音乐是**会编译成 Render Plan、再变成音频的 TypeScript 源码**。
你修改代码，然后用命令验证。没有图形界面要操作，也没有 AI 服务要调用。

## 不可违反的规则

- **音乐源码是唯一事实来源。** 绝不编辑 `out/` 或 `.musickit/cache/`，
  它们都是派生产物。
- **一个 Strudel cycle = 一个小节。** 代码和 CLI 里小节索引从 0 开始；
  只有 Studio 显示从 1 开始。区间是左闭右开 `[from, to)`。
- 每个作品都必须声明 `bars`，没有开放式时长。
- **没有跑完验证流程，就不能说做完了。**

## 验证流程（每次都做）

```bash
npx musickit check                 # 1. 能解析、能校验吗
npx musickit inspect <id>          # 2. 每条轨的事件数对得上吗
npx musickit events <id> --track <t> --from-bar N --to-bar M
npx musickit render <id> --stems   # 3. 能出音频吗
npx musickit analyze out/<id>.wav  # 4. 削波了吗？是静音吗？
```

第 2 步抓最常见的失败：某条轨静默了却**不报错**，事件数为 0。
第 4 步抓第二常见的：和弦轨削波。

## 写一个作品

```ts
import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'my-song', title: '我的歌',
  bpm: 96, timeSignature: { numerator: 4, denominator: 4 },
  bars: 16, seed: 42,
  sections: [defineSection({ id: 'intro', name: '前奏', startBar: 0, bars: 4 })],
  tracks: [
    defineTrack({
      id: 'bass', name: '贝斯', type: 'instrument', gainDb: -6,
      pattern: strudelPattern(note('c2 ~ g2 ~').s('triangle').lpf(600)),
    }),
  ],
});
```

`sections` 只是**元数据**——它不会改变任何音符。要让曲式真正听得出区别，
用 Strudel 的 `arrange([小节数, pattern, ...])` 按轨编排。

## 会真的坑到你的混音规则

- `gainDb` 会和 pattern 里的 `.gain()` **相乘**。
- 三音和弦的峰值比单音高约 **9.5 dB**。
- 别靠猜。渲染分轨并测量：

```bash
npx musickit render my-song --stems
npx musickit analyze out/stems/piano.wav --json
```

每条轨峰值落在 −10 到 −20 dBFS 之间，混音留 2–3 dB 余量。
混音削波时，降**最响的那条轨**，不要把所有轨一起降。

## 可用音色

`musickit instruments` 会列出当前全部可用音色。常规的是：
合成器 `triangle`、`sine`、`sawtooth`、`square`；
噪声 `white`、`pink`、`brown`。

**没有捆绑鼓组采样**——要么用合成器做鼓，要么把 wav 放进 `public/samples/`
再注册。不要臆造采样名。

## 已知陷阱

| 现象 | 原因 |
| --- | --- |
| 某轨 0 事件 | pattern 写错；`withSeed(42, pat)` 传了数字而不是函数（用我们的封装或 `.seed(42)`）；`arrange` 各段小节数加起来不够 |
| 混音削波 | 和弦轨用了单音轨的 gain——降它的 `gainDb` |
| 尾奏没声音 | `arrange` 各段小节数加起来小于 `bars` |
| 出现 `EVENTS_BEYOND_LENGTH` | `arrange` 各段加起来超过 `bars` |
| 两次渲染 WAV 哈希不同 | 正常。用了 `.room()`/`.delay()` 时混响是随机生成的。比较容差，不要比较哈希 |

## 修改一首已有的曲子

只改涉及到的轨道和段落。`id`、`bpm`、`bars` 和无关轨道保持不动。
跑完验证流程，并对比改动前后的事件数。

## 参考

- [composition-api.md](references/composition-api.md) — 每个字段、校验规则、诊断码
- [strudel-patterns.md](references/strudel-patterns.md) — mini-notation、音色、种子化随机
- [arrangement.md](references/arrangement.md) — 段落与 `arrange`、常见曲式 bug
- [cli.md](references/cli.md) — 全部命令、JSON 结构、错误类型
