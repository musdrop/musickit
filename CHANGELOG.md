# 变更日志

本项目所有重要变更都记录在此文件。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 计划中
- 采样资源清单与注册接口接入项目
- 种子化混响脉冲响应，使 WAV 渲染可逐字节复现
- 内容寻址缓存 `.musickit/cache/`
- Studio 波形显示（`waveformFor()` 已实现，界面未接）
- Studio 前端交互测试（需要 jsdom 或 Playwright）

## [0.2.0] - 2026-12-06

Phase 2（Web Studio）完成。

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

**模板从 1 个增至 4 个**
- `lofi`、`electronic`、`sound-design`，均实测渲染通过

**示例从 1 个增至 3 个**
- `cinematic-score`（32 小节影视配乐）、`procedural-sfx`（程序化音效）

### 修复

- **热更新失效**：给入口 URL 加时间戳无法绕过 ESM 缓存，因为子模块 URL
  未变。改为子进程加载（全新模块图）。此前表现为「改了代码界面不更新、
  写坏了也不报错」
- **Studio UI 静默 404**：`build.mjs` 硬编码调用 `tsc`，而 studio 需要
  `vite build` + `tsc`。改为执行各包自己的 `build` 脚本
- **构建产物校验**改为读取 `package.json` 的 `main`，不再假设 `dist/index.js`
- **vite 的 `emptyOutDir`** 只清 `dist/client`，避免删掉 tsc 的 `dist/server`
- 脚手架依赖清单与打包顺序补上 `@musickit/studio`

### 变更

- 版权署名确定为 hujinhui，写入 LICENSE、各 `package.json` 的 `author`
  与 README

## [0.1.0] - 2026-12-06

首个可用版本。Phase 0–4。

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
- `create-musickit`：项目脚手架，支持 registry / 本地链接 / tarball 三种依赖来源

**文档与工具链**
- `AGENTS.md` 与 `skills/musickit/`：面向 Coding Agent 的说明与 Skill
- `docs/phase-0-validation.md`：核心技术验证报告
- `docs/mixing.md`、`docs/reproducibility.md`：实测得出的行为说明
- `docs/local-development.md`：本地开发与脚手架产物测试方法
- `scripts/verify.mjs`：一条命令完成 typecheck → 测试 → 构建 → 渲染冒烟
- `scripts/scaffold-check.mjs`：脚手架端到端验证（打包 → 创建 → 运行 → 断言音频）
- `scripts/release-check.mjs`：发布前审计（打包装到干净项目并导入验证）

### 技术发现（影响使用方式）

- 离线渲染可在 Node 中原生完成，不需要无头 Chromium 或 Playwright
- superdough 每进程只能绑定一个 `AudioContext`，因此每次渲染需独立进程
- Strudel `withSeed(n, pat)` 需传入函数；传数字会静默产生空 pattern
- `arrange()` 中出现休止符片段会使整个 pattern 返回零事件，改用 `.mask()`
- `gainDb` 与 pattern 的 `.gain()` 相乘；三音和弦峰值约高 9.5 dB
- WAV 渲染不逐字节可复现（混响 IR 随机生成），Render Plan 则完全确定

### 已知限制

- 无图形界面（Web Studio 未实现）
- 无捆绑鼓组采样，示例中的鼓由合成器生成
- 仅支持固定 BPM 与单一拍号
- `integratedLufs` 为未加权 RMS 近似值，非 BS.1770 认证测量

[未发布]: https://github.com/musickit-dev/musickit/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/musickit-dev/musickit/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/musickit-dev/musickit/releases/tag/v0.1.0
