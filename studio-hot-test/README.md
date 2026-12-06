# 项目说明

这是一个用 [MusicKit](https://github.com/musickit-dev/musickit) 创建的音乐项目。

音乐用 TypeScript 编写，编译成 Render Plan，再渲染成音频。没有图形编曲界面，
你通过编辑代码来创作音乐。

## 快速开始

```bash
npm run check      # 校验项目是否有效
npm run list       # 列出所有作品
npm run inspect    # 查看作品结构
npm run render     # 渲染 WAV（含分轨）
npm run midi       # 导出 MIDI
npm run verify     # 一条命令跑完上面全部
```

## 给 Coding Agent 的话

如果你是用 Claude Code / Codex / Cursor 等工具打开这个项目的 agent，请先读
[AGENTS.md](AGENTS.md)，那里有完整的工作流和已知陷阱。

## 修改音乐

主要编辑 `src/compositions/` 下的文件：

- `bpm` 和 `bars` 决定时长
- `sections` 只是元数据，用于标记曲式，**不会**改变音符
- 每条 `track` 有独立的 `pattern`（Strudel 表达式）
- `gainDb` 是该轨的音量，会与 pattern 里的 `.gain()` **相乘**

改完之后一定要验证：

```bash
npm run verify
```

## 目录结构

```
src/index.ts              项目入口，注册所有作品
src/compositions/*.ts     作品定义
public/samples/           本地音频素材（可选）
out/                      渲染产物（自动生成，不要手工编辑）
```

## 音色说明

内置合成器音色：`sine`、`triangle`、`sawtooth`、`square`，以及噪声
`white`、`pink`、`brown`。

**项目没有捆绑鼓组采样**，示例里的鼓是用合成器做的。需要真实音色时，把 wav
文件放进 `public/samples/`，再用采样注册接口接入。

## 许可

项目模板代码为 AGPL-3.0-or-later。你自己创作的音乐作品版权归你所有。
