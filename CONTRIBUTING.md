# 为 MusicKit 做贡献

感谢帮忙。这个项目有一个不寻常的性质：**构建产物是音频**，
所以「能编译」不等于「能工作」。

## 环境准备

```bash
pnpm install     # 需要 Node 22+（依赖原生 TypeScript 执行）
pnpm verify      # typecheck → 测试 → 构建 → 渲染冒烟
```

`pnpm verify` 是证明项目健康的唯一命令。提交 PR 前必须跑。
CI 在 Linux 和 Windows、Node 22 和 24 上跑同一个脚本。

## 值得先知道的三个规则

**1. 断言行为，不要断言字节。** 作品一旦用了混响或延迟，渲染出的 WAV
**不是**逐字节可复现的——superdough 用 `Math.random()` 生成脉冲响应。
断言事件列表，或断言音频属性（峰值/RMS/时长/是否削波），绝不要断言哈希。
见 [reproducibility.md](docs/reproducibility.md)。

**2. 每次渲染需要独立进程。** superdough 每进程只能绑定一个
`AudioContext`。同进程内第二次渲染会抛异常。分轨走 worker 就是因此，
不要「优化」掉。

**3. 踩到的坑要写下来。** 这套技术栈有好几个静默失败模式
（`withSeed(42, p)`、`arrange` 里的休止符、`gainDb` 与 `.gain()` 相乘）。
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

新增依赖需要理由。技术栈刻意保持精简。

## 跨包导入（值得读）

包的 `exports` 指向 `dist/`，因为那是要发布的东西。两个后果：

- **类型检查**用 `tsconfig.typecheck.json`，把 `@musickit/*` 映射到源码，
  这样刚 clone 下来、还没构建时也能检查。
- **测试**用 `vitest.shared.ts` 的 alias，原因相同。没有它，测试会悄悄跑
  过期的 `dist/`，形成「改了源码测试还绿」的假象。

不要把 paths 加到 `tsconfig.base.json`：build 配置会继承它，映射到兄弟包的
`src` 会让文件落在 `rootDir` 之外。

## 文档

文档描述**系统当前的状态**，不记录开发过程。

- 不用时间性表述。避免「目前」「已经改为」「此前是」，直接写现在如何工作
- 不写对话内容。不出现面向读者的指示句，用陈述句说明事实
- 不重复。同一概念只有一个权威位置，其他位置用链接引用
- 结论附证据。涉及具体数值时注明来源（实测、代码位置）

`pnpm check:docs` 强制检查：链接有效性、命令真实性、过期表述、
对话式措辞、docs 文档可达性、skill references 与 SKILL.md 双向对应。

## 提交

```
<范围>: <改了什么>

<为什么改，以及你怎么验证的>
```

把 `pnpm verify` 的输出当作证据。没有验证就不要声称修好了。
新发现的陷阱要同时更新 `AGENTS.md` 与对应测试。

## 发布

仅维护者。见 [releasing.md](docs/releasing.md)。简而言之：

```bash
node scripts/version.mjs 0.2.0
node scripts/release-check.mjs   # 打包装到干净项目
node scripts/publish.mjs --dry-run
node scripts/publish.mjs
```

发布**必须**走 `pnpm publish`；`npm publish` 会在 tarball 里留下
`workspace:*`，产出装不上的包。

## 许可证

MusicKit 采用 AGPL-3.0-or-later，因为它集成了同样为 AGPL 的 Strudel 与
superdough。贡献按同一许可证接受。提议改动依赖结构前请先读
[licensing.md](docs/licensing.md)。

不要添加来源或再分发条款说不清的音频素材。
