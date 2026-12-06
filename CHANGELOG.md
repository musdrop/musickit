# 变更日志

本项目所有重要变更都记录在此文件。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 变更

- **交付形式：仓库即模板。** 框架实现与音乐工程合并到同一个仓库，克隆后
  `npm install` + `npm run dev` 即可创作。不再需要生成独立用户项目。
- **包管理迁移到 npm workspaces。** 移除 pnpm workspace 与 `workspace:*`
  协议，内部依赖使用 `"*"`。
- **移除构建步骤。** 各包 `exports` 直接指向 `src/index.ts`，Node 22+ 原生
  执行 TypeScript。删除 `dist/`、per-package tsconfig、`scripts/build.mjs`、
  `tsconfig.base.json`、`tsconfig.typecheck.json`、`vitest.shared.ts` 的别名。
- **新增 `works/` 作品目录与自动发现。** 一个目录一个作品，入口
  `works/<work-id>/index.ts`；新增或删除目录即完成注册与注销，不需要维护
  全局注册表。作品完整标识为 `<work-id>/<composition-id>`。
- **新增 `shared/`** 存放跨作品复用的乐器、效果、模式与采样。
- **移除 `create-musickit` 脚手架与 `templates/`。** 仓库本身就是模板。
- **移除 npm 发布链路。** 删除 `scripts/` 下的 build / pack / publish /
  version / release-check / scaffold-check，各包标记 `private`，改为 Git 标签交付。
- **`@musickit/strudel` 整包重导出 `@strudel/core`。** 实测 910 个导出全部
  可达，仅 `withSeed` 被覆盖。此前只重导出 17 个函数，会让人误以为框架只支持
  这些，从而限制音乐表达。
- **`Pattern` 类型开放链式方法。** `types/strudel.d.ts` 不再把可用方法写成
  清单，未声明的 Strudel 方法不再报类型错误。
- **`works/` 下作品从 3 个示例与 4 个模板合并为 7 个作品目录、8 首作品**，
  全部实测渲染无削波。
- 版权署名改为 musdrop。
- `docs/` 拆分为 `docs/music/` 与 `docs/development/`。
- 渲染输出改为按作品隔离：`out/<work-id>/<composition-id>.wav`。

### 新增

- 根目录 npm scripts 作为统一入口，覆盖 Studio、检查、渲染、分析与导出。
- `npm run clean` 清理 `out/` 与 `.musickit/cache/`。
- `scripts/typecheck.mjs`：单份 tsconfig 的全仓库类型检查。
- `CLAUDE.md` 作为只读取 `AGENTS.md` 的兼容入口。
- 三层 Agent 指令：根 `AGENTS.md`（任务路由）、`works/AGENTS.md`（创作规范）、
  `packages/AGENTS.md`（框架开发规范）。
- 作品 `procedural-sfx/ui-clicks`：同一目录下注册两个 Composition 的示例。

## [0.2.0] - 2026-12-06

Web Studio 完成。

### 新增

**Music Studio（`@musickit/studio`）**
- 中文 Web 界面，四个区域：播放控制、项目浏览器、多轨时间轴、检查器
- 时间轴与钢琴卷帘用 Canvas 2D 绘制，展示的是真实音乐事件而非虚构 Clip
- 播放指针读自 `<audio>` 时钟，不用 `setInterval` 累加（避免视听漂移）
- M/S 试听开关，只影响监听不修改源码
- SSE 推送文件变化；编译失败时保留上一次有效版本
- 音频在 Node 侧渲染、浏览器只播放，保证试听与导出同源

**CLI 新增命令**
- `musickit studio` 启动 Web 界面
- `musickit instruments` 列出可用合成器音色
- `musickit samples` 列出本地采样文件
- `musickit inspect --symbolic` 符号分析（事件密度、静音小节）

### 修复

- **热更新失效**：给入口 URL 加时间戳无法绕过 ESM 缓存，因为子模块 URL
  未变。改为子进程加载（全新模块图）。此前表现为「改了代码界面不更新、
  写坏了也不报错」
- **Studio UI 静默 404**：构建脚本硬编码调用 `tsc`，而 studio 需要
  `vite build`。改为执行各包自己的 `build` 脚本

## [0.1.0] - 2026-12-06

首个可用版本。

### 新增

**核心**
- `@musickit/core`：Composition / Track / Section 类型与 Zod 校验，
  以小节为单位的精确时间换算，MIDI 与分贝工具函数
- `@musickit/strudel`：Strudel Pattern 查询适配器，Render Plan 编译器，
  可复现随机种子封装
- `@musickit/audio`：无头 Web Audio 引导（globalThis 注入 + 最小 DOM 兼容层），
  采样解码与注册，峰值/RMS/静音分析原语
- `@musickit/renderer`：`OfflineAudioContext` 离线渲染，24-bit PCM WAV 编码，
  分轨隔离渲染（每轨独立 worker）
- `@musickit/analyzer`：纯 WAV 解码器，符号分析（音域、密度、事件分布），
  音频分析（峰值、RMS、削波、静音、DC 偏移、立体声平衡）
- `@musickit/cli`：`check` / `list` / `inspect` / `events` / `render` /
  `export` / `analyze` / `doctor`，全部支持 `--json`

### 技术发现（影响使用方式）

- 离线渲染可在 Node 中原生完成，不需要无头 Chromium 或 Playwright
- superdough 每进程只能绑定一个 `AudioContext`，因此每次渲染需独立进程
- Strudel `withSeed(n, pat)` 需传入函数；传数字会静默产生空 pattern
- `arrange()` 中出现休止符片段会使整个 pattern 返回零事件，改用 `.mask()`
- `gainDb` 与 pattern 的 `.gain()` 相乘；三音和弦峰值约高 9.5 dB
- WAV 渲染不逐字节可复现（混响 IR 随机生成），Render Plan 则完全确定

### 已知限制

- 无捆绑鼓组采样，示例中的鼓由合成器生成
- 仅支持固定 BPM 与单一拍号
- `integratedLufs` 为未加权 RMS 近似值，非 BS.1770 认证测量

[未发布]: https://github.com/musdrop/musickit/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/musdrop/musickit/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/musdrop/musickit/releases/tag/v0.1.0
