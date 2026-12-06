# MusicKit

**用代码写音乐。** 一个让 Coding Agent 也能创作、试听和渲染音乐的框架。

[![CI](https://github.com/musdrop/musickit/actions/workflows/ci.yml/badge.svg)](https://github.com/musdrop/musickit/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@musickit/cli.svg)](https://www.npmjs.com/package/@musickit/cli)
[![许可证: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](https://nodejs.org)

MusicKit 让你用 TypeScript 描述一首完整的音乐作品——轨道、曲式、音色、效果——
然后校验、试听并渲染成 WAV / MIDI。

它**不自带 AI**。设计目标恰恰相反：让 Claude Code、Codex、Cursor 这类通用
Coding Agent 能通过读写项目文件来创作音乐。类似 Remotion 之于程序化视频。

```
音乐源码 (TypeScript)  →  Render Plan (事件)  →  音频 (WAV)  →  分析报告
                              ↓                      ↓
                         时间轴 / 钢琴卷帘        MIDI 导出
```

---

## 快速开始

```bash
npx create-musickit my-music
cd my-music
npm run check      # 校验项目
npm run render     # 渲染音频（含分轨）
npm run studio     # 打开 Web Studio 试听
```

生成的 `out/` 目录里会有：

```
out/
├── first-light.wav
├── first-light.mid
├── first-light.analysis.json
└── stems/
    ├── kick.wav
    ├── bass.wav
    └── ...
```

需要 Node.js **22 或更高**（依赖原生 TypeScript 支持，无需构建步骤）。

Linux 还需要音频运行时库（`node-web-audio-api` 的原生模块依赖）：

```bash
sudo apt-get install -y libasound2t64 libpipewire-0.3-0 libjack-jackd2-0
```

缺少这些库时，加载原生模块会抛 `libpipewire-0.3.so.0: cannot open shared object file`。
macOS 与 Windows 无需额外安装。

### 四种模板

```bash
npx create-musickit my-song --template lofi          # Lo-fi：慢速、混响、随机掉拍
npx create-musickit my-song --template electronic    # 电子：四踩底鼓、Euclid 节奏
npx create-musickit my-song --template sound-design  # 声音设计：程序化音效
```

---

## 它解决什么问题

传统音乐软件是给人点的。但让 AI 帮忙做音乐时，图形界面反而是障碍——agent
看不见、点不到、也没法 diff。

MusicKit 把音乐变成**普通代码库**：

- 音乐是 `.ts` 文件，可以 git 管理、code review、回滚
- 改动可以 diff，改坏了 `git checkout` 就回来
- agent 用读文件、改文件、跑命令的方式工作，不需要特殊接口
- 每次改完能自动验证（事件对不对、音频会不会静音/削波）

---

## 写一首歌

```ts
import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, s, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'midnight-drive',        // 输出文件名由它决定
  title: 'Midnight Drive',
  bpm: 96,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 16,                    // 必填，必须有明确时长
  seed: 42,                    // 可选，让随机可复现

  sections: [
    defineSection({ id: 'intro', name: '前奏', startBar: 0, bars: 4 }),
    defineSection({ id: 'verse', name: '主歌', startBar: 4, bars: 8 }),
  ],

  tracks: [
    defineTrack({
      id: 'bass',
      name: '贝斯',
      type: 'instrument',
      color: '#0D9488',
      gainDb: -5,
      pattern: strudelPattern(note('c2 ~ g2 ~').s('triangle').lpf(520)),
    }),
  ],
});
```

音符、节奏、和声、参数、采样都由 [Strudel](https://strudel.cc) 负责；
MusicKit 负责作品注册、轨道身份、时长、曲式元数据和渲染。

---

## 命令行

```
musickit studio             打开 Web Studio 试听
musickit check              校验项目
musickit list               列出作品
musickit inspect <id>       查看结构与事件统计（--symbolic 加符号分析）
musickit events <id>        查询指定小节的音符
musickit render <id>        渲染 WAV（--stems 带分轨）
musickit export <id>        导出 MIDI
musickit analyze <wav>      分析峰值 / RMS / 削波 / 静音
musickit instruments        列出可用合成器音色
musickit samples            列出本地采样
musickit doctor             检查运行环境
```

**所有命令都支持 `--json`。** JSON 模式下 stdout 只有结构化结果，
日志走 stderr，失败时返回非零退出码和稳定的 `error.type`。
这是让 agent 可靠解析输出的前提。

## Music Studio

```bash
npx musickit studio
```

浏览器里查看多轨时间轴、钢琴卷帘、试听播放。**不是编辑器**——所有修改仍然
通过改代码完成。修改 `src/` 下的文件后界面自动更新；编译失败时保留上一次
有效版本，不会崩。

音频在 Node 侧渲染、浏览器只负责播放，保证「试听听到的」和「导出得到的」
是同一个东西。详见 [docs/studio.md](docs/studio.md)。

---

## 包结构

| 包 | 职责 |
| --- | --- |
| `@musickit/core` | 作品类型、Composition SDK、时间单位、校验 |
| `@musickit/strudel` | Strudel 适配层、事件转换、Render Plan 编译 |
| `@musickit/audio` | 无头 Web Audio 引导、采样加载、分析原语 |
| `@musickit/renderer` | 离线渲染、WAV 编码、分轨导出 |
| `@musickit/analyzer` | 符号分析与音频分析 |
| `@musickit/studio` | Web Studio（时间轴、钢琴卷帘、播放器） |
| `@musickit/cli` | 命令行界面 |
| `create-musickit` | 项目脚手架 |

---

## 设计上几个反直觉的点

这些来自实测，不是猜的。**每条都会静默地骗过你**，完整说明在链接里。

| 反直觉 | 后果 |
| --- | --- |
| 渲染直接在 Node 跑，不需要浏览器 | 这是好事：更快、更确定、无 Playwright 依赖 |
| **一个进程只能渲染一次** | superdough 按 AudioContext 缓存节点，分轨必须每次开新进程 |
| **`withSeed(n, pat)` 要传函数** | 传数字会静默产生空 pattern |
| **`arrange` 里不能有休止符** | 一段 `s('~')` 让整个 pattern 返回零事件 |
| **`gainDb` 与 `.gain()` 相乘** | 三音和弦比单音峰值高约 9.5 dB |
| **WAV 不逐字节可复现** | 混响 IR 用 `Math.random()`；但 Render Plan 完全确定 |

展开说明：[陷阱清单](skills/musickit/references/pitfalls.md) ·
[混音](skills/musickit/references/mixing.md) ·
[可复现性](docs/reproducibility.md) ·
[陷阱清单](skills/musickit/references/pitfalls.md)

---

## 开发

```bash
git clone https://github.com/musdrop/musickit.git
cd musickit
pnpm install
pnpm verify      # typecheck → 测试 → 文档检查 → 构建 → 渲染冒烟 → 脚手架端到端
```

| 文档 | 内容 |
| --- | --- |
| [AGENTS.md](AGENTS.md) | 仓库结构、开发约定、六条实测陷阱 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 提交流程、跨包导入规则 |
| [docs/local-development.md](docs/local-development.md) | 本地开发、三种验证脚手架产物的方式 |
| [docs/releasing.md](docs/releasing.md) | 版本管理、打包、发布、异常处理 |
| [docs/studio.md](docs/studio.md) | Studio 架构、热更新实现 |
| [docs/mixing.md](docs/mixing.md) | 增益链实现、总线处理的取舍 |
| [docs/reproducibility.md](docs/reproducibility.md) | 确定性边界 |
| [docs/expressiveness.md](docs/expressiveness.md) | 表达能力边界：哪些 Strudel 用法受限及绕过方式 |
| [docs/licensing.md](docs/licensing.md) | 许可证义务、依赖许可状况 |

创作类文档位于 `skills/musickit/`，随 Skill 分发给用户项目。

---

## 项目状态

**Phase 0–4 已完成。**

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| 0 | 核心技术验证（Strudel、离线渲染） | ✅ |
| 1 | Composition SDK + Strudel 适配 + Render Plan | ✅ |
| 2 | Music Studio（时间轴、钢琴卷帘、播放器） | ✅ |
| 3 | 渲染、WAV、MIDI、分轨、分析 | ✅ |
| 4 | Agent 工具链（AGENTS.md、Skill、文档） | ✅ |

8 个包、120 个测试、4 个模板、3 个示例，全部实测可渲染。

**还没做的**：Studio 的波形显示（数据层已实现）、种子化混响（WAV 逐字节可复现）、
内容寻址缓存、Studio 前端交互测试。

## 路线图

- **Studio 波形视图** — `waveformFor()` 已就绪，只差界面接入
- **种子化混响** — 让 WAV 渲染也逐字节可复现
- **内容寻址缓存** — 按 revision 复用渲染结果
- **采样资源清单** — `public/samples/` 的加载已实现，尚未接入项目清单
- **动态 BPM 与拍号变化** — 当前每个作品使用固定值

---

## 许可证

**AGPL-3.0-or-later**

Copyright (C) 2026 **hujinhui**

MusicKit 直接集成 Strudel 和 superdough（同为 AGPL），因此采用相同许可证。
这不是形式条款：**把它作为网络服务提供会触发 §13 的源码提供义务。**
详见 [许可说明](docs/licensing.md)。

你创作的**音乐作品**版权归你，许可证只约束框架代码。

---

## 致谢

- [Strudel](https://strudel.cc) — 音乐模式引擎
- [superdough](https://codeberg.org/uzu/strudel) — 音频合成与效果
- [node-web-audio-api](https://github.com/ircam-ismm/node-web-audio-api) — 无头 Web Audio 实现

