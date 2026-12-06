---
name: musickit
description: 在 MusicKit 仓库里创作、修改、验证并渲染音乐（TypeScript + Strudel）。当用户要求写歌、做循环、配乐、做音效、做声音设计，或在包含 works/ 目录的仓库里做任何音乐改动时使用；也适用于提到 MusicKit、Strudel 模式、或从代码渲染 WAV/MIDI 的场合。
---

# MusicKit

音乐是**会编译成 Render Plan、再变成音频的 TypeScript 源码**。你修改代码，
然后用命令验证。没有图形界面要操作。

这个 Skill 讲**方法**：怎么写、怎么验、哪些坑会静默地骗过你。
API 的完整字段在 `references/`，不在这里。

## 创作是开放的

**MusicKit 的 API 是便利工具，不是创作上限。** 你的表达方式包括：

- 原生 Strudel 的全部函数（`@musickit/strudel` 整包重导出，没有白名单）
- 任意 TypeScript / JavaScript，包括第三方库
- 自己写的乐器、合成器、DSP、生成式算法
- AudioWorklet、WASM、外部音频工具与预生成素材

没有指定的流派、和声体系、曲式、调律或合成方法。`defineTrack` 这种写法是
让作品**能被加载、播放、检查和导出**的注册手段，不是让你只用它。

## 核心循环

```
写/改代码 → check（能解析吗）→ inspect（事件对吗）→ render（有声音吗）→ analyze（削波吗）
```

**没有跑完这个循环，就不能说做完了。**

```bash
npm run check
npm run inspect -- <work>/<id>
npm run render -- <work>/<id> --stems
npm run analyze -- out/<work>/<id>.wav
```

前两步抓「静默失败」，后两步抓「音频问题」。详见 [workflow.md](references/workflow.md)。

## 作品在哪里

```
works/<work-id>/index.ts    作品入口，导出 defineProject 或单个 Composition
works/<work-id>/...         内部结构由你决定
shared/                     跨作品复用的乐器、效果、模式与采样
```

**新增作品 = 新建目录。** 不需要改任何全局注册表，Studio 和 CLI 自动发现。
删除作品 = 删除目录。

完整作品标识是 `<work-id>/<composition-id>`，所以不同目录可以有同名 Composition。

## 三条铁律

1. **音乐源码是唯一事实来源。** 不编辑 `out/`、`.musickit/cache/`。
2. **一个 Strudel cycle = 一个小节。** 代码与 CLI 里小节从 0 开始，
   只有 Studio 显示从 1 开始。区间左闭右开 `[from, to)`。
3. **每个作品必须声明 `bars`。** 没有开放式时长。

## 会静默骗过你的四件事

这四条的共同点是：**不报错，只是结果不对**。所以必须靠命令验证，不能靠读代码。

| 陷阱 | 症状 | 正确做法 |
| --- | --- | --- |
| 裸 `withSeed(42, pat)` | 整条轨 0 事件 | 用 `@musickit/strudel` 的版本（接受数字），或 `.seed(42)` |
| `arrange` 里有 `s('~')` | 整条轨全静音 | 用 `.mask('<0 0 1 1>')` 开关段落 |
| `gainDb` 与 `.gain()` 相乘 | 电平不是预期的 | 渲染分轨后 `analyze` 测量 |
| 三音和弦 ≈ +9.5 dB | 混音削波 | 和弦轨的 `gainDb` 要低得多 |

细节：[references/pitfalls.md](references/pitfalls.md)

## 不要猜，要查

```bash
npm run instruments    # 有哪些音色可用
npm run samples        # 有哪些本地采样（空是正常的）
```

**不要臆造音色名或采样名**——它们不会报错，只会没有声音。

## 表达能力的边界

框架会把 Pattern 转换成一串离散事件，因此**元数据层面**有限制，音频本身不受限：

| 限制 | 影响 |
| --- | --- |
| 参数调制（`lpf(sine)`） | 听感正常，但事件数据不体现 |
| 曲中变速、拍号变化 | 不支持，编译期固定 |
| 独立 `signal()` 作音源 | 被丢弃 |
| MIDI 导出 | 有损，只含音高事件 |

可视化受限**不影响**音频可播放。详见 `docs/music/expressiveness.md`。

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
