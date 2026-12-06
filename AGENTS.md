# MusicKit Agent Instructions

这个仓库同时是**音乐创作环境**和 **MusicKit 框架的实现源码**。

它支持两类工作：用现有框架做音乐，以及开发框架本身。**先判断当前请求属于
哪一类，不要默认每个任务都是框架开发。**

---

## 音乐创作

当请求涉及作曲、编曲、混音、声音设计、音频编辑，或修改已有作品时：

1. 读 [`works/AGENTS.md`](works/AGENTS.md)。
2. 读 [`skills/musickit/SKILL.md`](skills/musickit/SKILL.md) 及相关参考。
3. 先看已有作品与 `shared/` 里可复用的资源。
4. 在 `works/<work-id>/` 下新建或修改作品。
5. 用文档里的命令验证，再报告完成。

**MusicKit 的 API 是便利工具，不是表达上限。** 可以自由使用原生 Strudel API、
任意 TypeScript/JavaScript、第三方库、自定义算法、自定义合成器、DSP 和外部
音频工具。

作品专属的实现尽量留在作品目录里。普通音乐任务**不要**改框架内部实现。

如果所需能力在框架层面确实缺失，说明这个缺口或单独提议扩展，不要把它混进
一次音乐改动里。

---

## 框架开发

当请求明确涉及框架、Studio、音频引擎、渲染器、SDK、分析器或命令行时：

1. 读 [`packages/AGENTS.md`](packages/AGENTS.md)。
2. 查相关开发文档。
3. 修改对应的框架模块。
4. 保持现有音乐作品仍能正常加载、播放与导出。
5. 跑测试与验证命令。

**不要**在没有必要时重写已有作品。

## 混合任务

同时涉及两边时，两边各自的规范都要遵守，并且把**作品侧的创作代码**与
**框架侧的实现改动**分开落地。

需要框架扩展时，取最小的必要改动。

---

## 通用原则

- 保留与本次请求无关的改动。
- 优先保证创作自由，不要引入没必要的音乐限制。
- 验证真实功能，不要只验证「能编译」。
- 不要臆造不存在的 API 或音色名。
- 没有实际听觉能力时，不要声称听过音频或评价过音乐审美。
- 生成物（`out/`、`.musickit/cache/`、`node_modules/`）不是源码。

## 默认行为

以音乐或艺术结果为目标的请求，默认按**音乐创作**处理。

框架开发应当因为用户明确要求而做，而不是因为你能看到框架源码就顺手改。

---

## 仓库导览

```
packages/          框架实现（core strudel audio renderer analyzer studio cli）
works/             音乐作品，一个目录一个作品
shared/            跨作品复用的乐器、效果、模式与采样
skills/musickit/   Agent 创作方法与 API 参考
docs/music/        音乐创作方向的设计说明
docs/development/  框架架构、开发与发布说明
types/             Strudel / superdough 的类型声明（它们不自带）
scripts/           验证与文档检查脚本
```

常用命令：`npm install` → `npm run dev`（Studio）/ `npm run check` /
`npm run verify`（全量验证）。

## 指令分层

| 文件 | 回答的问题 |
| --- | --- |
| 本文件 | 现在该做音乐还是该改框架 |
| [`works/AGENTS.md`](works/AGENTS.md) | 这个仓库的音乐工程怎么组织 |
| [`packages/AGENTS.md`](packages/AGENTS.md) | 怎么维护和开发框架 |
| [`skills/musickit/SKILL.md`](skills/musickit/SKILL.md) | 怎么用 MusicKit 做音乐 |

作品目录可以再有自己的 `AGENTS.md`，规定该作品的风格、和声体系或声音设计
方向。那属于该作品的创作上下文，不要推广到其他作品。
