---
name: musickit
description: 在 MusicKit 仓库里创作、修改、验证并渲染音乐（TypeScript + Strudel）。当用户要求写歌、做循环、配乐、做音效、做声音设计，或在包含 works/ 目录的仓库里做任何音乐改动时使用；也适用于提到 MusicKit、Strudel 模式、或从代码渲染 WAV/MIDI 的场合。
---

# MusicKit

音乐是**编译成 Render Plan、再变成音频的 TypeScript 源码**。改代码，跑命令验证。
没有图形界面要操作。

这个 Skill 讲**方法**；字段、命令、陷阱的权威说明在 `references/`，不在这里重复。

## 创作是开放的，原生支持有边界

**MusicKit 的 API 是便利工具，不是创作上限。** 可以自由使用原生 Strudel 全部
函数、任意 TypeScript / JavaScript、第三方库、自写合成器与 DSP、AudioWorklet、
外部音频工具。没有指定的流派、和声体系、曲式或调律。

但**写得出**不等于**框架能直接渲染**。内置离线渲染走的是 Pattern → 事件 →
superdough/Sample，因此：

| 想要的声音 | 能否 `npm run render` 直接导出 |
| --- | --- |
| Strudel 编曲、内置合成器音色 | 能 |
| `assets` 声明的采样 | 能 |
| 自己写的 Web Audio 合成器 / AudioWorklet | **不能**，需先预渲染成采样再声明 |

这条边界要主动告诉用户，而不是写完才发现导不出声音。

## 作品在哪

```
works/<work-id>/index.ts    入口，导出 defineProject 或单个 Composition
works/<work-id>/...         内部结构由你决定
shared/                     跨作品复用的乐器、效果、模式与采样
```

**新增作品 = 新建目录**，不需要改任何全局注册表；删除作品 = 删除目录。
完整标识是 `<work-id>/<composition-id>`。

## 核心循环

```
改代码 → check → inspect → render → analyze
```

**没有跑完这个循环，就不能说做完了。**

```bash
npm run check
npm run inspect -- <work>/<id>
npm run render -- <work>/<id> --stems
npm run analyze -- out/<work>/<id>.wav
```

前两步抓「静默失败」，后两步抓「音频问题」。完整流程见
[workflow.md](references/workflow.md)。

## 三条铁律

1. **音乐源码是唯一事实来源。** 不编辑 `out/`、`.musickit/cache/`。
2. **一个 Strudel cycle = 一个小节。** 代码与 CLI 里从 0 开始，只有 Studio 显示
   从 1 开始。区间左闭右开 `[from, to)`。
3. **每个作品必须声明 `bars`。** 没有开放式时长。

## 五个会静默骗过你的陷阱

共同点是**不报错，只是结果不对**，所以必须靠命令验证，不能靠读代码：

`withSeed` 传数字、`arrange` 里的休止符、`gainDb` 与 `.gain()` 相乘、
三音和弦 +9.5 dB、臆造音色名。

全部细节与排查顺序见 [pitfalls.md](references/pitfalls.md)。

## 不要猜，要查

```bash
npm run instruments    # 有哪些音色可用
npm run samples        # 有哪些本地采样（空是正常的）
```

臆造音色名不会报错，只会没有声音。

## 表达能力的边界

框架把 Pattern 转成离散事件，因此**元数据层面**有限制，音频本身不受限：参数调制
（`lpf(sine)`）听感正常但事件数据不体现、曲中变速与拍号变化不支持、独立
`signal()` 作音源会被丢弃、MIDI 导出有损。详见
[expressiveness.md](../../docs/music/expressiveness.md)。

## 参考

| 文档 | 内容 |
| --- | --- |
| [workflow.md](references/workflow.md) | 验证循环、新建与修改流程 |
| [composition-api.md](references/composition-api.md) | 全部字段、校验、诊断码、Render Plan |
| [strudel-patterns.md](references/strudel-patterns.md) | mini-notation、音色、随机、分层 |
| [arrangement.md](references/arrangement.md) | 段落、`arrange`、`mask` |
| [mixing.md](references/mixing.md) | 电平目标、和弦补偿、分轨 |
| [pitfalls.md](references/pitfalls.md) | 全部陷阱与排查顺序 |
| [cli.md](references/cli.md) | 命令、JSON 结构、错误类型 |
