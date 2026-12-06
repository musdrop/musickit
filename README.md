# MusicKit

**用代码写音乐。** 一个让 Coding Agent 也能创作、试听和渲染音乐的环境。

[![CI](https://github.com/musdrop/musickit/actions/workflows/ci.yml/badge.svg)](https://github.com/musdrop/musickit/actions/workflows/ci.yml)
[![许可证: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](https://nodejs.org)

音乐是 TypeScript 源码，编译成 Render Plan，再渲染成 WAV / MIDI。
它不自带 AI：目标是让 Claude Code、Codex、Cursor 这类通用 Agent 通过读写
文件来创作音乐。类似 Remotion 之于程序化视频。

仓库同时是框架实现和一份可用的音乐工程，克隆下来就能创作。

```
TypeScript → Render Plan（事件）→ WAV → 分析报告
                   ↓                ↓
               时间轴 / 钢琴卷帘   MIDI 导出
```

## 开始

```bash
git clone https://github.com/musdrop/musickit.git my-music
cd my-music
npm install
npm run dev        # 启动 Studio
```

需要 Node.js 22+。没有构建步骤——Node 原生执行 TypeScript。

Linux 还需要音频运行时库（`node-web-audio-api` 的原生依赖）：

```bash
sudo apt-get install -y libasound2t64 libpipewire-0.3-0 libjack-jackd2-0
```

## 命令

```bash
npm run dev            # Studio
npm run check          # 校验全部作品
npm run list           # 列出作品
npm run inspect -- <work>/<id>
npm run events -- <work>/<id> --track <id> --from-bar 0 --to-bar 4
npm run render -- <work>/<id> --stems
npm run analyze -- out/<work>/<id>.wav
npm run export -- <work>/<id>       # MIDI
npm run instruments    # 可用音色
npm run samples        # 本地采样
npm run doctor         # 环境检查
npm run clean          # 清理产物
```

传参要加 `--`。所有命令支持 `--json`：stdout 只有结构化结果，日志走 stderr，
失败返回非零退出码和稳定的 `error.type`。契约见
[cli.md](skills/musickit/references/cli.md)。

## 结构

```
packages/          框架实现
  core             Composition SDK、时间单位、校验
  strudel          Strudel 适配、Render Plan 编译
  audio            无头 Web Audio、采样、分析原语
  renderer         离线渲染、WAV、分轨
  analyzer         WAV 解码、符号与音频分析
  studio           Web 界面
  cli              命令行
works/             音乐作品，一个目录一个作品
shared/            跨作品复用的乐器、效果、模式
skills/musickit/   Agent 创作方法与 API 参考
docs/              设计说明
```

## 写作品

在 `works/my-song/` 下建两个文件：

```ts
// compositions/main.ts
import { defineComposition, defineTrack } from '@musickit/core';
import { note, strudelPattern } from '@musickit/strudel';

export default defineComposition({
  id: 'main',
  title: 'My Song',
  bpm: 96,
  bars: 16,
  tracks: [
    defineTrack({
      id: 'bass',
      name: '贝斯',
      type: 'instrument',
      gainDb: -5,
      pattern: strudelPattern(note('c2 ~ g2 ~').s('triangle').lpf(520)),
    }),
  ],
});
```

```ts
// index.ts
import { defineProject } from '@musickit/core';
import main from './compositions/main.ts';

export default defineProject({ compositions: [main] });
```

新建目录即注册，删除目录即注销，没有全局注册表。作品标识是
`<work-id>/<composition-id>`，不同作品可以有同名 Composition，一个目录也能
注册多首。

音符、节奏、和声由 [Strudel](https://strudel.cc) 负责；MusicKit 负责注册、
轨道身份、时长、曲式和渲染。

**一个 Strudel cycle = 一个小节。** 代码与 CLI 里小节从 0 开始，Studio 显示
从 1 开始。

## 创作不受限

`defineTrack` 是让作品能被加载和渲染的注册手段，不是创作上限。

- `@musickit/strudel` 整包重导出 `@strudel/core`，没有函数白名单
- 可以用任意 TypeScript、第三方库、自定义合成器、DSP、AudioWorklet、外部工具
- 作品内部结构自定：一文件，或拆 `tracks/` `sections/` `patterns/` `instruments/` `assets/`

框架规定**如何加载与渲染**，不规定音乐**必须怎么写**。

## Agent 支持

分层指令，同一个 Agent 既能做音乐也能改框架：

| 文件 | 回答的问题 |
| --- | --- |
| [AGENTS.md](AGENTS.md) | 该做音乐还是该改框架 |
| [works/AGENTS.md](works/AGENTS.md) | 音乐工程怎么组织 |
| [packages/AGENTS.md](packages/AGENTS.md) | 怎么改框架 |
| [skills/musickit/SKILL.md](skills/musickit/SKILL.md) | 怎么用 MusicKit 做音乐 |

作品目录可以有自己的 `AGENTS.md` 规定风格与和声体系。Skill 就在仓库里，
不需要装到全局。

## 开发

```bash
npm install
npm run verify      # typecheck → 测试 → 文档 → 冒烟渲染
```

提交前必须通过。CI 在同一脚本上跑 ubuntu/windows × Node 22/24。

| 文档 | 内容 |
| --- | --- |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 提交规范、跨包导入、文档标准 |
| [docs/development/local-development.md](docs/development/local-development.md) | 本地开发与逐作品渲染 |
| [docs/development/releasing.md](docs/development/releasing.md) | 版本与 Git 标签 |
| [docs/development/studio.md](docs/development/studio.md) | Studio 架构、热更新 |
| [docs/development/licensing.md](docs/development/licensing.md) | 许可证义务 |
| [docs/music/mixing.md](docs/music/mixing.md) | 增益链与分轨 |
| [docs/music/reproducibility.md](docs/music/reproducibility.md) | 确定性边界 |
| [docs/music/expressiveness.md](docs/music/expressiveness.md) | 表达边界 |

## 获取方式

`git clone`（可同步上游）、Fork（保留上游关系）、GitHub Template（独立仓库，
不保留上游历史）、Git Release（稳定版本）。各包是私有 workspace 包，不发布
到 npm。

## 许可证

**AGPL-3.0-or-later** · Copyright (C) 2026 **musdrop**

MusicKit 集成同为 AGPL 的 Strudel 与 superdough，因此采用相同许可证。
作为网络服务提供会触发 §13 的源码提供义务，见
[许可说明](docs/development/licensing.md)。**你创作的音乐版权归你。**

## 致谢

[Strudel](https://strudel.cc) · [superdough](https://codeberg.org/uzu/strudel) ·
[node-web-audio-api](https://github.com/ircam-ismm/node-web-audio-api)
