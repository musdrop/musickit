# 为 MusicKit 做贡献

感谢帮忙。这个项目有一个不寻常的性质：**构建产物是音频**，
所以「能编译」不等于「能工作」。

## 环境准备

```bash
npm install      # 需要 Node 22+（依赖原生 TypeScript 执行）
npm run verify   # typecheck → 测试 → 文档检查 → 冒烟渲染
```

`npm run verify` 是证明项目健康的唯一命令。提交 PR 前必须跑。
CI 在 Linux 和 Windows、Node 22 和 24 上跑同一个脚本。

## 值得先知道的四条规则

**1. 断言行为，不要断言字节。** 作品一旦用了混响或延迟，渲染出的 WAV
**不是**逐字节可复现的——superdough 用 `Math.random()` 生成脉冲响应。
断言事件列表，或断言音频属性（峰值/RMS/时长/是否削波），绝不要断言哈希。
见 [reproducibility.md](docs/music/reproducibility.md)。

**2. 每次渲染需要独立进程。** superdough 每进程只能绑定一个
`AudioContext`。同进程内第二次渲染会抛异常。分轨走 worker 就是因此，
不要「优化」掉。

**3. 包的 `exports` 指向源码，没有构建步骤。** Node 22+ 直接执行 TypeScript，
npm workspaces 把 `@musickit/*` 链接到各自目录。不要重新引入 `dist/`、
`paths` 映射或 vitest alias——那会让「改了源码、测试还绿」重新出现。

**4. 踩到的坑要写下来。** 这套技术栈有好几个静默失败模式
（裸 `withSeed(42, p)`、`arrange` 里的休止符、`gainDb` 与 `.gain()` 相乘）。
每个都同时有回归测试和说明。发现新坑时，**两样都要加**。

## 改哪里

| 区域 | 包 | 注意 |
| --- | --- | --- |
| 作品 API、校验、时间 | `@musickit/core` | 保持引擎无关 |
| Strudel 集成 | `@musickit/strudel` | 唯一允许知道 `Pattern`/`Hap` 的地方 |
| Web Audio 引导、采样 | `@musickit/audio` | 无头兼容层在 `src/headless/` |
| WAV、分轨、worker | `@musickit/renderer` | 分轨必须进程隔离 |
| 分析 | `@musickit/analyzer` | 纯函数，不依赖音频上下文 |
| 命令 | `@musickit/cli` | 每个命令都要支持 `--json` |
| Web 界面 | `@musickit/studio` | 界面文案用中文 |

音乐作品不是框架的一部分，放在 `works/` 下。框架代码不要反向依赖具体作品。

新增依赖需要理由。技术栈刻意保持精简。

## 跨包导入

包的 `exports` 直接指向 `src/index.ts`，所以：

- 类型检查、测试、运行时**使用的都是同一份源码**，不存在产物漂移。
- 整个仓库一份 `tsconfig.json` 和一份 `vitest.config.ts`。
- 新增包后跑一次 `npm install` 重建 workspace 链接。

## 文档

文档描述**系统当前的状态**，不记录开发过程。

- 不用时间性表述。避免「目前」「已经改为」「此前是」，直接写现在如何工作
- 不写对话内容。不出现面向读者的指示句，用陈述句说明事实
- 不重复。同一概念只有一个权威位置，其他位置用链接引用
- 结论附证据。涉及具体数值时注明来源（实测、代码位置）

面向创作与操作指南的文档（`works/`、`skills/`、`AGENTS.md`）可以使用第二人称，
它们本身就是写给执行者的。

`npm run check:docs` 强制检查：链接有效性、命令真实性、过期表述、对话式措辞、
docs 文档可达性、skill references 与 SKILL.md 双向对应。

## 提交

```
<范围>: <改了什么>

<为什么改，以及你怎么验证的>
```

把 `npm run verify` 的输出当作证据。没有验证就不要声称修好了。
新发现的陷阱要同时更新 `packages/AGENTS.md` 与对应测试。

## 许可证

MusicKit 采用 AGPL-3.0-or-later，因为它集成了同样为 AGPL 的 Strudel 与
superdough。贡献按同一许可证接受。提议改动依赖结构前请先读
[licensing.md](docs/development/licensing.md)。

不要添加来源或再分发条款说不清的音频素材。公开仓库只提交具有适当许可的
示例作品——私人创作建议通过分支、Fork 或忽略规则管理。
