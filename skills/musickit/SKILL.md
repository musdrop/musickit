---
name: musickit
description: 在 MusicKit 项目里创作、修改、验证并渲染音乐（TypeScript + Strudel）。当用户要求写歌、做循环、配乐、做音效，或在包含 music.config.ts 的项目里做任何音乐改动时使用；也适用于提到 MusicKit、Strudel 模式、或从代码渲染 WAV/MIDI 的场合。
---

# MusicKit

音乐是**会编译成 Render Plan、再变成音频的 TypeScript 源码**。
你修改代码，然后用命令验证。没有图形界面要操作。

这个 Skill 讲**方法**：怎么写、怎么验、哪些坑会静默地骗过你。
API 的完整字段在 `references/`，不在这里。

## 核心循环

```
写/改代码 → check（能解析吗）→ inspect（事件对吗）→ render（有声音吗）→ analyze（削波吗）
```

**没有跑完这个循环，就不能说做完了。**

```bash
npx musickit check
npx musickit inspect <id>
npx musickit render <id> --stems
npx musickit analyze out/<id>.wav
```

前两步抓「静默失败」，后两步抓「音频问题」。详见 [workflow.md](references/workflow.md)。

## 三条铁律

1. **音乐源码是唯一事实来源。** 不编辑 `out/`、`.musickit/cache/`。
2. **一个 Strudel cycle = 一个小节。** 代码与 CLI 里小节从 0 开始，
   只有 Studio 显示从 1 开始。区间左闭右开 `[from, to)`。
3. **每个作品必须声明 `bars`。** 没有开放式时长。

## 会静默骗过你的四件事

这四条的共同点是：**不报错，只是结果不对**。所以必须靠命令验证，不能靠读代码。

| 陷阱 | 症状 | 正确做法 |
| --- | --- | --- |
| `withSeed(42, pat)` | 整条轨 0 事件 | 用我们的封装，或 `.seed(42)` |
| `arrange` 里有 `s('~')` | 整条轨全静音 | 用 `.mask('<0 0 1 1>')` 开关段落 |
| `gainDb` 与 `.gain()` 相乘 | 电平不是预期的 | 渲染分轨后 `analyze` 测量 |
| 三音和弦 ≈ +9.5 dB | 混音削波 | 和弦轨的 `gainDb` 要低得多 |

细节：[references/pitfalls.md](references/pitfalls.md)

## 不要猜，要查

```bash
npx musickit instruments    # 有哪些音色可用
npx musickit samples        # 有哪些本地采样（空是正常的）
```

**不要臆造音色名或采样名**——它们不会报错，只会没有声音。

## 表达能力的边界

`@musickit/strudel` 只重导出 17 个函数，但 Strudel 的完整 API 都能用，
从 `@strudel/core` 直接导入即可。受限的是**元数据**而非音频：

| 限制 | 影响 |
| --- | --- |
| 参数调制（`lpf(sine)`） | 听感正常，但事件数据不体现 |
| 曲中变速、拍号变化 | 不支持，编译期固定 |
| 独立 `signal()` 作音源 | 被丢弃 |
| MIDI 导出 | 有损，只含音高事件 |

详见项目的 `docs/expressiveness.md`。

## 参考

| 文档 | 内容 |
| --- | --- |
| [references/workflow.md](references/workflow.md) | 验证循环、新增与修改的完整流程 |
| [references/composition-api.md](references/composition-api.md) | 全部字段、校验规则、诊断码 |
| [references/strudel-patterns.md](references/strudel-patterns.md) | mini-notation、音色、随机 |
| [references/arrangement.md](references/arrangement.md) | 段落、`arrange`、`mask` |
| [references/mixing.md](references/mixing.md) | 电平、和弦补偿、目标峰值 |
| [references/pitfalls.md](references/pitfalls.md) | 全部已知陷阱与排查顺序 |
| [references/cli.md](references/cli.md) | 命令、JSON 结构、错误类型 |
