# MusicKit

**用代码写音乐。** 一个让 Coding Agent 也能创作、试听和渲染音乐的环境。

[![CI](https://github.com/musdrop/musickit/actions/workflows/ci.yml/badge.svg)](https://github.com/musdrop/musickit/actions/workflows/ci.yml)
[![许可证: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](https://nodejs.org)

MusicKit 用 TypeScript 描述一首完整的音乐作品——轨道、曲式、音色、效果——
然后校验、试听并渲染成 WAV / MIDI。

它**不自带 AI**。设计目标恰恰相反：让 Claude Code、Codex、Cursor 这类通用
Coding Agent 通过读写项目文件来创作音乐。类似 Remotion 之于程序化视频。

这个仓库本身就是一份可用的音乐工程：框架实现和音乐作品放在同一个仓库里，
克隆下来就能开始创作，也能就地修改框架。

```
音乐源码 (TypeScript)  →  Render Plan (事件)  →  音频 (WAV)  →  分析报告
                              ↓                      ↓
                         时间轴 / 钢琴卷帘        MIDI 导出
```

---

## 快速开始

```bash
git clone https://github.com/musdrop/musickit.git my-music
cd my-music
npm install
npm run dev        # 启动 Studio，打开浏览器试听
```

需要 Node.js **22 或更高**（依赖原生 TypeScript 支持，**没有构建步骤**）。

想直接渲染整首曲子：

```bash
npm run check                          # 校验全部作品
npm run list                           # 列出可用作品
npm run render -- midnight-drive/main --stems
npm run analyze -- out/midnight-drive/main.wav
```

Linux 还需要音频运行时库（`node-web-audio-api` 的原生模块依赖）：

```bash
sudo apt-get install -y libasound2t64 libpipewire-0.3-0 libjack-jackd2-0
```

缺少这些库时，加载原生模块会抛 `libpipewire-0.3.so.0: cannot open shared object file`。
macOS 与 Windows 无需额外安装。

---

## 仓库结构

```
packages/          框架实现
  core/            作品类型、Composition SDK、时间单位、校验
  strudel/         Strudel 适配层、事件转换、Render Plan 编译
  audio/           无头 Web Audio 引导、采样加载、分析原语
  renderer/        离线渲染、WAV 编码、分轨导出
  analyzer/        WAV 解码、符号分析与音频分析
  studio/          Web Studio（时间轴、钢琴卷帘、播放器）
  cli/             命令行界面

works/             音乐作品，一个目录一个作品
shared/            跨作品复用的乐器、效果、模式与采样
skills/musickit/   Agent 创作方法与 API 参考
docs/music/        音乐创作方向的设计说明
docs/development/  框架架构、开发与发布说明
```

**新增作品 = 在 `works/` 下新建一个带 `index.ts` 的目录。** 不需要改任何全局
注册表：CLI 和 Studio 都扫描这个目录。删除作品就是删除目录。

作品的完整标识是 `<work-id>/<composition-id>`，所以不同目录可以有同名
Composition 而不冲突。一个目录也能注册多个 Composition（主版本、纯伴奏、
替代编曲等）。

---

## 写一首歌

```ts
// works/my-song/compositions/main.ts
import { defineComposition, defineSection, defineTrack } from '@musickit/core';
import { note, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'main',
  title: 'Midnight Drive',
  bpm: 96,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: 16,                    // 必填，必须有明确时长
  seed: 42,                    // 可选，让随机可复现

  sections: [
    defineSection({ id: 'intro', name: '前奏', startBar: 0, bars: 4 }),
    defineSection({ id: 'verse', name: '主歌', startBar: 4, bars: 12 }),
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

```ts
// works/my-song/index.ts
import { defineProject } from '@musickit/core';
import main from './compositions/main.ts';

export default defineProject({ compositions: [main] });
```

音符、节奏、和声、参数、采样都由 [Strudel](https://strudel.cc) 负责；
MusicKit 负责作品注册、轨道身份、时长、曲式元数据和渲染。

**约定：一个 Strudel cycle = 一个小节。** 代码和 CLI 里小节索引从 0 开始，
Studio 显示从 1 开始；区间左闭右开 `[from, to)`。

---

## 创作是开放的

`defineTrack` 这类 API 是让作品**能被加载、播放、检查和导出**的注册手段，
不是创作上限。

- `@musickit/strudel` **整包重导出** `@strudel/core`，没有函数白名单。
  唯一覆盖的是 `withSeed`（裸版本只接受函数，传数字会静默产出空 pattern）。
- 可以用任意 TypeScript / JavaScript、第三方库、自定义合成器、DSP、
  AudioWorklet、WASM 和外部音频工具。
- 作品内部结构自定：简单的一文件，复杂的可以拆 `tracks/`、`sections/`、
  `patterns/`、`instruments/`、`effects/`、`algorithms/`、`assets/`。

框架规定的只是**如何加载与渲染**，不是**音乐必须怎么写**。
完整的边界说明见 [表达能力边界](docs/music/expressiveness.md)。

---

## 命令行

所有命令都从根目录的 npm scripts 进入：

```
npm run dev           启动 Studio
npm run check         校验全部作品
npm run list          列出作品
npm run inspect       查看结构与事件统计（-- --symbolic 加符号分析）
npm run events        查询指定小节的音符
npm run render        渲染 WAV（-- --stems 带分轨）
npm run export        导出 MIDI
npm run analyze       分析 WAV 峰值 / RMS / 削波 / 静音
npm run instruments   列出可用合成器音色
npm run samples       列出本地采样
npm run doctor        检查运行环境
npm run clean         清理可重新生成的产物
```

传参需要 `--`：`npm run render -- midnight-drive/main --stems`。

**所有命令都支持 `--json`。** JSON 模式下 stdout 只有结构化结果，日志走 stderr，
失败时返回非零退出码和稳定的 `error.type`。这是让 agent 可靠解析输出的前提。

## Music Studio

```bash
npm run dev
```

浏览器里查看多轨时间轴、钢琴卷帘、试听播放。**不是编辑器**——所有修改仍然
通过改代码完成。修改 `works/` 下的文件后界面自动更新；编译失败时保留上一次
有效版本，不会崩。

音频在 Node 侧渲染、浏览器只负责播放，保证「试听听到的」和「导出得到的」
是同一个东西。详见 [docs/development/studio.md](docs/development/studio.md)。

---

## Agent 支持

仓库里有分层的指令，同一个 Agent 因此既能做音乐也能改框架：

| 文件 | 回答的问题 |
| --- | --- |
| [AGENTS.md](AGENTS.md) | 现在该做音乐还是该改框架 |
| [works/AGENTS.md](works/AGENTS.md) | 音乐工程怎么组织 |
| [packages/AGENTS.md](packages/AGENTS.md) | 怎么维护和开发框架 |
| [skills/musickit/SKILL.md](skills/musickit/SKILL.md) | 怎么用 MusicKit 做音乐 |

作品目录还可以有自己的 `AGENTS.md`，规定该作品的风格或和声体系。

Skill 与参考文档是仓库的一部分，不需要装到全局 Agent 环境里；根指令要求
音乐创作任务主动读取它。

---

## 开发

框架开发和音乐创作使用完全相同的一套命令：

```bash
npm install
npm run verify      # typecheck → 测试 → 文档检查 → 冒烟渲染
```

`npm run verify` 是唯一的健康检查命令，CI 跑的也是它。**提交前必须通过。**

| 文档 | 内容 |
| --- | --- |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 提交流程、跨包导入规则、文档标准 |
| [docs/development/local-development.md](docs/development/local-development.md) | 本地开发与验证方式 |
| [docs/development/releasing.md](docs/development/releasing.md) | 版本策略与 Git 标签发布 |
| [docs/development/studio.md](docs/development/studio.md) | Studio 架构、热更新实现 |
| [docs/development/licensing.md](docs/development/licensing.md) | 许可证义务、依赖许可状况 |
| [docs/music/mixing.md](docs/music/mixing.md) | 增益链实现、总线处理的取舍 |
| [docs/music/reproducibility.md](docs/music/reproducibility.md) | 确定性边界 |
| [docs/music/expressiveness.md](docs/music/expressiveness.md) | 表达能力边界与绕过方式 |

因为包直接分发源码、没有构建步骤，所以不存在单独的构建命令。

## 获取方式

| 方式 | 适用场景 |
| --- | --- |
| `git clone` | 直接使用，并能持续同步上游更新 |
| Fork | 长期维护自己的音乐仓库，同时保留上游关系 |
| GitHub Template | 创建独立音乐仓库（不保留上游提交历史，后续同步较麻烦） |
| Git Release | 使用经过验证的稳定版本 |

框架各包是 workspace 内的私有包，不发布到 npm。需要时也可以从仓库里取源码
自行复用。

---

## 许可证

**AGPL-3.0-or-later**

Copyright (C) 2026 **musdrop**

MusicKit 直接集成 Strudel 和 superdough（同为 AGPL），因此采用相同许可证。
这不是形式条款：**把它作为网络服务提供会触发 §13 的源码提供义务。**
详见 [许可说明](docs/development/licensing.md)。

你创作的**音乐作品**版权归你，许可证只约束框架代码。

---

## 致谢

- [Strudel](https://strudel.cc) — 音乐模式引擎
- [superdough](https://codeberg.org/uzu/strudel) — 音频合成与效果
- [node-web-audio-api](https://github.com/ircam-ismm/node-web-audio-api) — 无头 Web Audio 实现
