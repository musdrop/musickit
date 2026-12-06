# MusicKit Agent Instructions

这个仓库同时是**音乐创作环境**和 **MusicKit 框架的实现源码**。

它支持两类工作：用现有框架做音乐，以及开发框架本身。**先判断当前请求属于哪一类**，
不要默认每个任务都是框架开发。

## 音乐创作

请求涉及作曲、编曲、混音、声音设计、音频编辑，或修改已有作品时：

1. 读 [`works/AGENTS.md`](works/AGENTS.md)。
2. 读 [`skills/musickit/SKILL.md`](skills/musickit/SKILL.md)。
3. 先看已有作品与 `shared/` 里可复用的资源。
4. 在 `works/<work-id>/` 下新建或修改作品。
5. 用文档里的命令验证，再报告完成。

**MusicKit 的 API 是便利工具，不是表达上限。** 可以自由使用原生 Strudel API、
任意 TypeScript/JavaScript、第三方库、自定义算法、合成器、DSP 和外部音频工具。

作品专属的实现留在作品目录里。普通音乐任务**不要**改框架内部实现；确有框架层面的
缺口时，单独说明或提议扩展，不要混进一次音乐改动里。

## 框架开发

请求明确涉及框架、Studio、音频引擎、渲染器、SDK、分析器或命令行时：

1. 读 [`packages/AGENTS.md`](packages/AGENTS.md)。
2. 修改对应模块，保持现有作品仍能加载、播放与导出。
3. 跑 `npm run verify`。

**不要**在没有必要时重写已有作品。

## 混合任务

两边规范都要遵守，并把**作品侧的创作代码**与**框架侧的实现改动**分开落地。
需要框架扩展时取最小必要改动。

## 通用原则

- 保留与本次请求无关的改动。
- 优先保证创作自由，不要引入没必要的音乐限制。
- 验证真实功能，不要只验证「能编译」。
- 不要臆造不存在的 API 或音色名。
- 没有实际听觉能力时，不要声称听过音频或评价过音乐审美。
- 生成物（`out/`、`.musickit/cache/`、`node_modules/`）不是源码。

## 仓库导览

```
packages/          框架实现（core strudel audio renderer analyzer studio cli）
works/             音乐作品，一个目录一个作品
shared/            跨作品复用的乐器、效果、模式与采样
skills/musickit/   Agent 创作方法与 API 参考
docs/              设计说明（music/ 与 development/）
types/             Strudel / superdough 的类型声明
scripts/           验证与文档检查
```

`npm install` → `npm run dev`（Studio）/ `npm run verify`（全量验证）。

## 指令分层

| 文件 | 回答的问题 |
| --- | --- |
| 本文件 | 现在该做音乐还是该改框架 |
| [`works/AGENTS.md`](works/AGENTS.md) | 音乐工程怎么组织 |
| [`packages/AGENTS.md`](packages/AGENTS.md) | 怎么改框架 |
| [`skills/musickit/SKILL.md`](skills/musickit/SKILL.md) | 怎么用 MusicKit 做音乐 |

作品目录可以有自己的 `AGENTS.md`，规定该作品的风格、和声体系或声音设计方向。
那属于该作品的创作上下文，不要推广到其他作品。
